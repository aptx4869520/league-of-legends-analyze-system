import { describe, expect, it } from "vitest";
import { findSecrets, isForbiddenFile } from "./secret-scan.mjs";

// 以字串拼接產生測試用假 key，避免本檔自己觸發掃描。
const fakeRiot = "RGAPI-" + "00000000-0000-0000-0000-000000000000";
const fakeAnthropic = "sk-" + "ant-" + "x".repeat(30);

describe("secret scan", () => {
  it("detects Riot and Anthropic keys with line numbers", () => {
    const findings = findSecrets(`const a = 1;\nconst k = "${fakeRiot}";\n${fakeAnthropic}`);
    expect(findings).toEqual([
      { name: "Riot API key", line: 2 },
      { name: "Anthropic API key", line: 3 },
    ]);
  });

  it("detects assigned keys in env-style files but allows empty placeholders", () => {
    expect(findSecrets("RIOT_API_KEY=abc123")).toHaveLength(1);
    expect(findSecrets("RIOT_API_KEY=\nLLM_PROVIDER=anthropic")).toHaveLength(0);
  });

  it("ignores ordinary code", () => {
    expect(findSecrets('const label = "sk-ant";\nconst riot = "RGAPI-";')).toHaveLength(0);
  });

  it("forbids env files, private keys and databases except .env.example", () => {
    expect(isForbiddenFile(".env")).toBe(true);
    expect(isForbiddenFile("apps/.env.local")).toBe(true);
    expect(isForbiddenFile("data/app.sqlite")).toBe(true);
    expect(isForbiddenFile("key.pem")).toBe(true);
    expect(isForbiddenFile(".env.example")).toBe(false);
    expect(isForbiddenFile("src/env.ts")).toBe(false);
  });
});
