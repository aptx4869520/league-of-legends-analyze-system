import { describe, expect, it } from "vitest";
import { decideAccess, pageOf, parseAccess, resolveIdentity, type AccessConfig } from "./access";

const config: AccessConfig = parseAccess({
  owners: ["Me@Example.com"],
  friends: [{ login: "friend@example.com", name: "阿明" }, "other@example.com"],
});
const h = (o: Record<string, string>) => new Headers(o);
/** 直接在本機開：Next 自動補 x-forwarded-for ::1（實測）。 */
const local = { host: "localhost:3200", "x-forwarded-for": "::1" };
/** 經由 tailscale serve：Host 是 ts.net 名稱、x-forwarded-for 是 tailnet 位址。 */
const viaTs = (login?: string) => ({
  host: "mac.tail1234.ts.net",
  "x-forwarded-for": "100.64.0.7",
  ...(login ? { "tailscale-user-login": login } : {}),
});

describe("resolveIdentity（ADR-267）", () => {
  it("本機直接開是擁有者", () => {
    expect(resolveIdentity(h(local), config)).toMatchObject({ role: "owner", via: "local" });
  });

  it("名單內的 Tailscale 身分：擁有者、朋友（大小寫不拘）；名單外拒絕", () => {
    expect(resolveIdentity(h(viaTs("me@example.com")), config).role).toBe("owner");
    expect(resolveIdentity(h(viaTs("Friend@Example.com")), config)).toMatchObject({
      role: "friend",
      name: "阿明",
    });
    expect(resolveIdentity(h(viaTs("other@example.com")), config).role).toBe("friend");
    expect(resolveIdentity(h(viaTs("stranger@example.com")), config).role).toBe("denied");
  });

  it("經過代理卻沒有身分（tagged 裝置、Funnel）一律拒絕，就算 Host 寫 localhost", () => {
    expect(resolveIdentity(h(viaTs()), config).role).toBe("denied");
    expect(
      resolveIdentity(h({ host: "localhost:3200", "x-forwarded-for": "100.64.0.7" }), config).role,
    ).toBe("denied");
    expect(
      resolveIdentity(h({ host: "localhost:3200", "x-forwarded-for": "100.64.0.7, ::1" }), config)
        .role,
    ).toBe("denied");
  });

  it("沒有名單檔時，遠端身分都進不來，本機仍可用", () => {
    const empty = parseAccess(null);
    expect(resolveIdentity(h(viaTs("me@example.com")), empty).role).toBe("denied");
    expect(resolveIdentity(h(local), empty).role).toBe("owner");
  });
});

describe("decideAccess（朋友唯讀）", () => {
  const friend = viaTs("friend@example.com");
  const ask = (path: string, method = "GET", extra: Record<string, string> = {}) =>
    decideAccess({ path, method, headers: h({ ...friend, ...extra }) }, config).allowed;

  it("朋友可以看分析分頁與唯讀計算 API", () => {
    expect(ask("/live")).toBe(true);
    expect(ask("/bp")).toBe(true);
    expect(ask("/tier")).toBe(true);
    expect(ask("/api/v1/draft/comps", "POST")).toBe(true);
    expect(ask("/api/v1/draft/captures", "GET")).toBe(true);
  });

  it("朋友不能進設定與管理頁、不能做任何 Server Action、不能存畫面", () => {
    expect(ask("/settings/api-keys")).toBe(false);
    expect(ask("/admin/access")).toBe(false);
    expect(ask("/settings/access")).toBe(false);
    expect(ask("/tier", "POST", { "next-action": "abc123" })).toBe(false);
    expect(ask("/api/v1/draft/captures", "POST")).toBe(false);
  });

  it("擁有者都可以", () => {
    const owner = (path: string, method = "GET", extra: Record<string, string> = {}) =>
      decideAccess({ path, method, headers: h({ ...local, ...extra }) }, config).allowed;
    expect(owner("/settings/access")).toBe(true);
    expect(owner("/tier", "POST", { "next-action": "abc123" })).toBe(true);
    expect(owner("/api/v1/draft/captures", "POST")).toBe(true);
  });

  it("名單外的人什麼都不能看", () => {
    expect(
      decideAccess({ path: "/live", method: "GET", headers: h(viaTs("x@y.z")) }, config).allowed,
    ).toBe(false);
  });
});

describe("pageOf", () => {
  it("只把分頁算成「看了哪一頁」", () => {
    expect(pageOf("/live")).toBe("/live");
    expect(pageOf("/api/v1/live/1")).toBeNull();
    expect(pageOf("/ddragon/cdn/img/x.jpg")).toBeNull();
    expect(pageOf("/robots.txt")).toBeNull();
  });
});
