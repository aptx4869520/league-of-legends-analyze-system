import { describe, expect, it } from "vitest";
import { accountScope, rankScore, tierLabel } from "./pro-soloq";

describe("accountScope", () => {
  it("選手所屬賽區的伺服器算本地，其他算賽事當地", () => {
    expect(accountScope("lck", "kr")).toBe("home");
    expect(accountScope("lck", "na1")).toBe("event");
    // 國服不在 Riot API 範圍內，LPL 以韓服為本地。
    expect(accountScope("lpl", "kr")).toBe("home");
    expect(accountScope("lpl", "euw1")).toBe("event");
    expect(accountScope("lcp", "vn2")).toBe("home");
    expect(accountScope("cblol-brazil", "br1")).toBe("home");
  });
  it("對不到賽區時一律算賽事當地", () => {
    expect(accountScope(null, "kr")).toBe("event");
  });
});

describe("rankScore", () => {
  it("段位優先，再比分級與 LP；沒有牌位最低", () => {
    const ch = rankScore({ tier: "CHALLENGER", division: null, lp: 900 });
    const gm = rankScore({ tier: "GRANDMASTER", division: null, lp: 1800 });
    const d1 = rankScore({ tier: "DIAMOND", division: "I", lp: 75 });
    const d2 = rankScore({ tier: "DIAMOND", division: "II", lp: 99 });
    expect(ch).toBeGreaterThan(gm);
    expect(gm).toBeGreaterThan(d1);
    expect(d1).toBeGreaterThan(d2);
    expect(rankScore({ tier: null, division: null, lp: null })).toBeLessThan(d2);
  });
});

describe("tierLabel", () => {
  it("大師以上不帶分級", () => {
    expect(tierLabel("GRANDMASTER", null)).toBe("Grandmaster");
    expect(tierLabel("DIAMOND", "II")).toBe("Diamond II");
  });
});
