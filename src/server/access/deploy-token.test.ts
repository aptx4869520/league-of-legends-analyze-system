import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ensureDeployToken, isDeployRequest, readDeployToken } from "./deploy-token";

const file = () => path.join(mkdtempSync(path.join(tmpdir(), "deploy-token-")), "local-token");

describe("部署通行證", () => {
  it("沒有就產生 64 字元金鑰、權限 600，之後沿用同一組", () => {
    const f = file();
    expect(readDeployToken(f)).toBeNull();
    const t = ensureDeployToken(f);
    expect(t).toMatch(/^[0-9a-f]{64}$/);
    expect(statSync(f).mode & 0o777).toBe(0o600);
    expect(ensureDeployToken(f)).toBe(t);
  });

  it("只有正確金鑰的 GET／HEAD 放行；寫入、錯的、沒帶、主機沒有金鑰都不放行", () => {
    const t = ensureDeployToken(file());
    expect(isDeployRequest(t, "GET", t)).toBe(true);
    expect(isDeployRequest(t, "HEAD", t)).toBe(true);
    expect(isDeployRequest(t, "POST", t)).toBe(false);
    const wrong = t.slice(0, -1) + (t.endsWith("0") ? "1" : "0");
    expect(isDeployRequest(wrong, "GET", t)).toBe(false);
    expect(isDeployRequest(null, "GET", t)).toBe(false);
    expect(isDeployRequest(t, "GET", null)).toBe(false);
    expect(isDeployRequest("short", "GET", t)).toBe(false);
  });
});
