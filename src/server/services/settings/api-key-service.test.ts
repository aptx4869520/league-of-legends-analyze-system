import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { describeStatus } from "@/server/providers/riot/client";
import { maskSecret, SecretStore } from "@/server/secrets/secret-store";
import { ApiKeyService, isLocalHost } from "./api-key-service";

// 測試用假金鑰：全為 0 的明顯假值，執行時才組字串，避免與真實金鑰樣式混淆（秘密掃描仍對真實樣式有效）。
const FAKE_RIOT = ["RGAPI", "00000000", "0000", "4000", "8000", "000000000abc"].join("-");

let file: string;
const make = (env: Record<string, string | undefined> = {}) => {
  const store = new SecretStore(file, env);
  return { store, service: new ApiKeyService(store) };
};

beforeEach(() => {
  file = path.join(mkdtempSync(path.join(tmpdir(), "lol-secrets-")), "local-secrets.json");
});

describe("SecretStore", () => {
  it("masks values and never exposes them in status", () => {
    const { store } = make();
    store.set("RIOT_API_KEY", FAKE_RIOT);
    const s = store.status("RIOT_API_KEY");
    expect(s).toMatchObject({ source: "file", masked: "••••0abc" });
    expect(JSON.stringify(s)).not.toContain(FAKE_RIOT);
    expect(maskSecret("short")).toBe("••••");
  });

  it("writes the file with owner-only permissions", () => {
    const { store } = make();
    store.set("RIOT_API_KEY", FAKE_RIOT);
    if (process.platform !== "win32") expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, "utf8")).secrets.RIOT_API_KEY).toBe(FAKE_RIOT);
  });

  it("prefers environment variables over the file", () => {
    const { store } = make({ RIOT_API_KEY: "RGAPI-from-env-value-1234" });
    store.set("RIOT_API_KEY", FAKE_RIOT);
    expect(store.get("RIOT_API_KEY")).toBe("RGAPI-from-env-value-1234");
    expect(store.status("RIOT_API_KEY").source).toBe("env");
  });
});

describe("ApiKeyService", () => {
  it("validates format before saving", () => {
    const { service, store } = make();
    expect(service.save("RIOT_API_KEY", "  ")).toEqual({ ok: false, error: "請輸入金鑰" });
    expect(service.save("RIOT_API_KEY", "not-a-key")).toMatchObject({ ok: false });
    expect(store.get("RIOT_API_KEY")).toBeNull();
    expect(service.save("RIOT_API_KEY", ` ${FAKE_RIOT} `)).toEqual({ ok: true });
    expect(store.get("RIOT_API_KEY")).toBe(FAKE_RIOT);
  });

  it("refuses to overwrite or remove keys set in .env", () => {
    const { service } = make({ RIOT_API_KEY: "RGAPI-from-env-value-1234" });
    expect(service.save("RIOT_API_KEY", FAKE_RIOT)).toMatchObject({ ok: false });
    expect(service.remove("RIOT_API_KEY")).toMatchObject({ ok: false });
  });

  it("tests the Riot key with the header and records the result without the key", async () => {
    const { service, store } = make();
    service.save("RIOT_API_KEY", FAKE_RIOT);
    let seen: { url: string; token: string | null } | null = null;
    const fetchImpl = async (url: string, init: RequestInit) => {
      seen = { url, token: new Headers(init.headers).get("X-Riot-Token") };
      return new Response("{}", { status: 403 });
    };
    const r = await service.testRiot("tw2", fetchImpl);
    expect(seen).toEqual({
      url: "https://tw2.api.riotgames.com/lol/status/v4/platform-data",
      token: FAKE_RIOT,
    });
    expect(r).toMatchObject({ ok: false });
    const check = store.status("RIOT_API_KEY").lastCheck!;
    expect(check.ok).toBe(false);
    expect(check.message).toMatch(/TW2.*403/);
    expect(readFileSync(file, "utf8").match(new RegExp(FAKE_RIOT, "g"))).toHaveLength(1);
  });

  it("reports network failures without throwing", async () => {
    const { service } = make();
    service.save("RIOT_API_KEY", FAKE_RIOT);
    const r = await service.testRiot("kr", async () => {
      throw new TypeError("fetch failed");
    });
    expect(r).toEqual({ ok: false, error: "無法連線到 Riot API，請確認網路或防火牆" });
  });

  it("removes stored keys", () => {
    const { service, store } = make();
    service.save("RIOT_API_KEY", FAKE_RIOT);
    expect(service.remove("RIOT_API_KEY")).toEqual({ ok: true });
    expect(store.status("RIOT_API_KEY").source).toBe("none");
  });
});

describe("helpers", () => {
  it("accepts only local hosts", () => {
    expect(isLocalHost("localhost:3000")).toBe(true);
    expect(isLocalHost("127.0.0.1:3100")).toBe(true);
    expect(isLocalHost("[::1]:3000")).toBe(true);
    expect(isLocalHost("example.com")).toBe(false);
    expect(isLocalHost("localhost.evil.com")).toBe(false);
    expect(isLocalHost(null)).toBe(false);
  });

  it("describes Riot status codes", () => {
    expect(describeStatus(200)).toBe("金鑰有效");
    expect(describeStatus(403)).toMatch(/過期/);
    expect(describeStatus(429, new Headers({ "retry-after": "5" }))).toMatch(/5 秒/);
    expect(describeStatus(503)).toMatch(/503/);
  });
});
