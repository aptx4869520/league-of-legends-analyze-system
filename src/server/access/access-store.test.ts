import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { syncAccessPolicy } from "@/server/providers/cloudflare/access-policy";
import {
  allowedLogins,
  readSyncStatus,
  removeMember,
  syncCurrentAccess,
  upsertMember,
  writeAccess,
} from "./access-store";
import type { AccessConfig } from "./access";

const base: AccessConfig = {
  owners: ["me@example.com"],
  friends: [{ login: "a@example.com", name: "A" }],
};
const cfEnv = {
  CF_API_TOKEN: "tok",
  CF_ACCOUNT_ID: "acc",
  CF_ACCESS_POLICY_ID: "pol",
} as unknown as NodeJS.ProcessEnv;

describe("upsertMember / removeMember", () => {
  it("新增朋友、email 轉小寫、名稱去空白", () => {
    const r = upsertMember(
      base,
      { login: " B@Example.com ", name: " Bob ", role: "friend" },
      "cloudflare",
    );
    expect(r.ok && r.config.friends).toEqual([
      { login: "a@example.com", name: "A" },
      { login: "b@example.com", name: "Bob" },
    ]);
  });

  it("同一帳號再存一次是改角色，不會重複", () => {
    const r = upsertMember(base, { login: "a@example.com", role: "owner" }, "cloudflare");
    expect(r.ok && r.config).toEqual({ owners: ["me@example.com", "a@example.com"], friends: [] });
  });

  it("不是 email 拒絕", () => {
    expect(upsertMember(base, { login: "not an email", role: "friend" }).ok).toBe(false);
  });

  it("雲端模式不能移除或降級最後一位擁有者；本機模式可以（本機開就是擁有者）", () => {
    expect(removeMember(base, "me@example.com", "cloudflare").ok).toBe(false);
    expect(upsertMember(base, { login: "me@example.com", role: "friend" }, "cloudflare").ok).toBe(
      false,
    );
    expect(removeMember(base, "me@example.com", "tailscale").ok).toBe(true);
  });

  it("移除不存在的帳號回報錯誤", () => {
    expect(removeMember(base, "nobody@example.com", "cloudflare")).toEqual({
      ok: false,
      error: "名單裡沒有這個帳號",
    });
  });

  it("allowedLogins 合併擁有者與朋友", () => {
    expect(allowedLogins(base)).toEqual(["me@example.com", "a@example.com"]);
  });
});

describe("writeAccess", () => {
  it("寫成 parseAccess 能讀的格式，權限 600", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "acc-")), "access.json");
    writeAccess({ owners: ["me@example.com"], friends: [{ login: "a@example.com" }] }, file);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
      owners: ["me@example.com"],
      friends: [{ login: "a@example.com" }],
    });
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });
});

describe("syncAccessPolicy", () => {
  it("PUT 整條政策，include 只放去重排序後的 email，帶 Bearer token", async () => {
    let call: { url: string; init: RequestInit } | null = null;
    const fetchFake = (async (url: string, init: RequestInit) => {
      call = { url, init };
      return new Response(JSON.stringify({ success: true }));
    }) as unknown as typeof fetch;
    const r = await syncAccessPolicy(
      ["B@x.com", "a@x.com", "a@x.com"],
      { apiToken: "tok", accountId: "acc", policyId: "pol", policyName: "n" },
      { fetch: fetchFake },
    );
    expect(r).toEqual({ ok: true, count: 2 });
    expect(call!.url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/access/policies/pol");
    expect(call!.init.method).toBe("PUT");
    expect((call!.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(call!.init.body as string)).toEqual({
      name: "n",
      decision: "allow",
      include: [{ email: { email: "a@x.com" } }, { email: { email: "b@x.com" } }],
      exclude: [],
      require: [],
    });
  });

  it("名單空的不送出", async () => {
    let called = false;
    const r = await syncAccessPolicy(
      [],
      { apiToken: "t", accountId: "a", policyId: "p", policyName: "n" },
      {
        fetch: (async () => {
          called = true;
          return new Response("{}");
        }) as unknown as typeof fetch,
      },
    );
    expect(r.ok).toBe(false);
    expect(called).toBe(false);
  });

  it("Cloudflare 回錯誤時帶出狀態碼與訊息，不含 token", async () => {
    const r = await syncAccessPolicy(
      ["a@x.com"],
      { apiToken: "secret-tok", accountId: "a", policyId: "p", policyName: "n" },
      {
        fetch: (async () =>
          new Response(
            JSON.stringify({ success: false, errors: [{ message: "Authentication error" }] }),
            {
              status: 403,
            },
          )) as unknown as typeof fetch,
      },
    );
    expect(r).toEqual({ ok: false, error: "Cloudflare 回應 403：Authentication error" });
    expect(JSON.stringify(r)).not.toContain("secret-tok");
  });
});

describe("syncCurrentAccess", () => {
  it("沒有 CF 設定時回傳 null（本機模式）", async () => {
    expect(await syncCurrentAccess({ env: {} as NodeJS.ProcessEnv })).toBeNull();
  });

  it("讀名單檔、同步並記錄結果", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "acc-"));
    const file = path.join(dir, "access.json");
    const statusFile = path.join(dir, "sync.json");
    writeAccess(base, file);
    let sent: string[] = [];
    const r = await syncCurrentAccess({
      env: cfEnv,
      file,
      statusFile,
      now: () => new Date("2026-11-30T00:00:00Z"),
      fetch: (async (_u: string, init: RequestInit) => {
        sent = JSON.parse(init.body as string).include.map(
          (x: { email: { email: string } }) => x.email.email,
        );
        return new Response(JSON.stringify({ success: true }));
      }) as unknown as typeof fetch,
    });
    expect(r).toEqual({ ok: true, count: 2 });
    expect(sent).toEqual(["a@example.com", "me@example.com"]);
    expect(readSyncStatus(statusFile)).toEqual({
      at: "2026-11-30T00:00:00.000Z",
      ok: true,
      count: 2,
    });
  });
});
