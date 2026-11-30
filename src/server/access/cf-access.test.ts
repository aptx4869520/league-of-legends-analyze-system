import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetCfAccessKeyCache, verifyCfAccessJwt, type CfAccessConfig } from "./cf-access";

const cfg: CfAccessConfig = { teamDomain: "https://team.cloudflareaccess.com", aud: "aud-123" };
const NOW = 1_800_000_000_000;

let privateKey: CryptoKey;
let publicJwk: JsonWebKey & { kid: string };
let otherPrivateKey: CryptoKey;

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

async function sign(payload: Record<string, unknown>, key = privateKey, kid = "k1") {
  const head = enc({ alg: "RS256", kid, typ: "JWT" });
  const body = enc(payload);
  const sig = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${head}.${body}`)),
  );
  return `${head}.${body}.${b64url(sig)}`;
}

const good = () => ({
  iss: cfg.teamDomain,
  aud: [cfg.aud],
  email: "Friend@Example.com",
  exp: NOW / 1000 + 600,
  nbf: NOW / 1000 - 10,
});

let fetchCount = 0;
const deps = {
  now: () => NOW,
  fetch: (async () => {
    fetchCount++;
    return new Response(JSON.stringify({ keys: [publicJwk] }));
  }) as typeof fetch,
};

beforeAll(async () => {
  const algo = {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  };
  const pair = await crypto.subtle.generateKey(algo, true, ["sign", "verify"]);
  privateKey = pair.privateKey;
  publicJwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid: "k1" };
  otherPrivateKey = (await crypto.subtle.generateKey(algo, true, ["sign", "verify"])).privateKey;
});

beforeEach(() => {
  resetCfAccessKeyCache();
  fetchCount = 0;
});

describe("verifyCfAccessJwt", () => {
  it("簽章、發行者、受眾、時間都正確時通過，email 轉小寫", async () => {
    const r = await verifyCfAccessJwt(await sign(good()), cfg, deps);
    expect(r).toEqual({ ok: true, email: "friend@example.com" });
  });

  it("沒有憑證或格式不對時拒絕", async () => {
    expect((await verifyCfAccessJwt(null, cfg, deps)).ok).toBe(false);
    expect((await verifyCfAccessJwt("abc", cfg, deps)).ok).toBe(false);
  });

  it("用別把金鑰簽的（偽造）拒絕", async () => {
    const r = await verifyCfAccessJwt(await sign(good(), otherPrivateKey), cfg, deps);
    expect(r.reason).toBe("簽章不符");
  });

  it("竄改內容（換 email）後簽章不符", async () => {
    const [h, , s] = (await sign(good())).split(".");
    const forged = `${h}.${enc({ ...good(), email: "owner@example.com" })}.${s}`;
    expect((await verifyCfAccessJwt(forged, cfg, deps)).reason).toBe("簽章不符");
  });

  it("過期、受眾不符、發行者不符都拒絕", async () => {
    expect(
      (await verifyCfAccessJwt(await sign({ ...good(), exp: NOW / 1000 - 120 }), cfg, deps)).reason,
    ).toBe("憑證已過期");
    expect(
      (await verifyCfAccessJwt(await sign({ ...good(), aud: ["other"] }), cfg, deps)).reason,
    ).toBe("受眾不符");
    expect(
      (
        await verifyCfAccessJwt(
          await sign({ ...good(), iss: "https://evil.cloudflareaccess.com" }),
          cfg,
          deps,
        )
      ).reason,
    ).toBe("發行者不符");
  });

  it("不認得的 kid 會重抓公鑰一次，仍找不到就拒絕", async () => {
    const r = await verifyCfAccessJwt(await sign(good(), privateKey, "unknown"), cfg, deps);
    expect(r.reason).toBe("找不到對應的公鑰");
    expect(fetchCount).toBe(2);
  });

  it("公鑰會快取，連續驗證只抓一次", async () => {
    await verifyCfAccessJwt(await sign(good()), cfg, deps);
    await verifyCfAccessJwt(await sign(good()), cfg, deps);
    expect(fetchCount).toBe(1);
  });
});
