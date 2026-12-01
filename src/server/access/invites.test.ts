import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { resolveIdentity, parseAccess } from "./access";
import {
  INVITE_HEADER,
  INVITE_TTL_MS,
  createInvite,
  inviteBaseUrl,
  inviteHeaderValue,
  readInvites,
  redeemInvite,
  revokeInvite,
  sessionCookie,
  verifySession,
} from "./invites";

const key = Buffer.alloc(32, 7);
let file: string;
const T0 = Date.parse("2026-12-01T10:00:00Z");
beforeEach(() => {
  file = path.join(mkdtempSync(path.join(tmpdir(), "invites-")), "invites.json");
});

function make(label = "Acme") {
  const r = createInvite(label, T0, file);
  if (!r.ok) throw new Error(r.error);
  return r.invite;
}

describe("邀請連結", () => {
  it("只在雲端模式且設了 https 網址時啟用", () => {
    const env = {
      ACCESS_MODE: "cloudflare",
      INVITE_BASE_URL: "https://demo.wardlight.dev/",
    } as unknown as NodeJS.ProcessEnv;
    expect(inviteBaseUrl(env)).toBe("https://demo.wardlight.dev");
    expect(inviteBaseUrl({ ...env, ACCESS_MODE: undefined })).toBeNull();
    expect(inviteBaseUrl({ ...env, INVITE_BASE_URL: "http://demo.wardlight.dev" })).toBeNull();
  });

  it("產生的連結 24 小時有效；沒有名稱不產生", () => {
    const inv = make();
    expect(Date.parse(inv.expiresAt) - T0).toBe(INVITE_TTL_MS);
    expect(createInvite("  ", T0, file).ok).toBe(false);
  });

  it("開連結會記使用次數；錯的、過期的、撤銷的都不行", () => {
    const inv = make();
    expect(redeemInvite(inv.token, T0 + 1000, file)?.uses).toBe(1);
    expect(readInvites(file)[0].uses).toBe(1);
    expect(redeemInvite("x".repeat(32), T0, file)).toBeNull();
    expect(redeemInvite(inv.token, T0 + INVITE_TTL_MS + 1, file)).toBeNull();
    revokeInvite(inv.id, file);
    expect(redeemInvite(inv.token, T0 + 1000, file)).toBeNull();
  });

  it("cookie 要簽章正確、未過期、未撤銷才算數", () => {
    const inv = make();
    const c = sessionCookie(inv, key);
    expect(verifySession(c, T0 + 1000, { key, file })?.id).toBe(inv.id);
    expect(verifySession(c, T0 + 1000, { key: Buffer.alloc(32, 8), file })).toBeNull();
    const [id, exp] = c.split(".");
    expect(
      verifySession(`${id}.${Number(exp) + 999_999}.${c.split(".")[2]}`, T0, { key, file }),
    ).toBeNull();
    expect(verifySession(c, T0 + INVITE_TTL_MS + 1, { key, file })).toBeNull();
    revokeInvite(inv.id, file);
    expect(verifySession(c, T0 + 1000, { key, file })).toBeNull();
    expect(verifySession(undefined, T0, { key, file })).toBeNull();
  });

  it("身分：雲端模式帶邀請標頭是訪客；有登入 email 時以 email 為準", () => {
    const inv = make("面試 A 公司");
    const config = parseAccess({ owners: ["me@example.com"] });
    const h = new Headers({ [INVITE_HEADER]: inviteHeaderValue(inv) });
    expect(resolveIdentity(h, config, "cloudflare", false)).toMatchObject({
      role: "guest",
      login: `invite:${inv.id}`,
      name: "面試 A 公司",
      via: "invite",
    });
    h.set("x-lolas-verified-email", "me@example.com");
    expect(resolveIdentity(h, config, "cloudflare", false).role).toBe("owner");
    expect(
      resolveIdentity(new Headers({ [INVITE_HEADER]: "garbage" }), config, "cloudflare").role,
    ).toBe("denied");
  });
});
