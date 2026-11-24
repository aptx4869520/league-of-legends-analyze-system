import { describe, expect, it } from "vitest";
import type { Role } from "@/lib/domain/esports";
import { compKey, type CompRoles } from "@/lib/draft/comp-forecast";
import { compTrainingSet, forecastTeam, type CompInput } from "./comp-forecast";
import { DraftPredictor } from "./draft-predictor";

const ROLE_LIST: Role[] = ["top", "jungle", "mid", "bot", "support"];
const DAY = 86_400_000;
const NOW = Date.parse("2026-06-01T00:00:00Z");

/** 每條路線 4 隻英雄，輪流出場：選手各打一條路。 */
function predictor() {
  const picks = [];
  for (let g = 0; g < 40; g++)
    for (const [r, role] of ROLE_LIST.entries())
      picks.push({
        gameId: `g${g}`,
        playerId: `p${r}`,
        handle: `P${r}`,
        teamId: "t1",
        role,
        championId: `${role}${g % 4}`,
        won: g % 2 === 0,
        at: NOW - (g + 1) * DAY,
      });
  return new DraftPredictor(picks, []);
}

const input = (over: Partial<CompInput> = {}): CompInput => ({
  teamId: "t1",
  lineup: ROLE_LIST.map((role, r) => ({ playerId: `p${r}`, role })),
  locked: ["mid0"],
  opposingPicks: [],
  unavailable: new Set(),
  before: NOW,
  ...over,
});

describe("forecastTeam", () => {
  it("每組都含已選英雄、五路不重複，最多三組", () => {
    const { comps } = forecastTeam(predictor(), input());
    expect(comps).toHaveLength(3);
    for (const c of comps) {
      expect(c.roles.mid).toBe("mid0");
      expect(new Set(Object.values(c.roles)).size).toBe(5);
    }
  });

  it("含新選英雄的留在原位，不含的抽掉，再補回三組", () => {
    const p = predictor();
    const { comps } = forecastTeam(p, input());
    const pick = comps[1].roles.top;
    const next = forecastTeam(
      p,
      input({ locked: ["mid0", pick] }),
      comps.map((c) => c.roles),
    ).comps;
    expect(next).toHaveLength(3);
    const survivors = comps.filter((c) => Object.values(c.roles).includes(pick));
    expect(next.slice(0, survivors.length).map((c) => c.key)).toEqual(survivors.map((c) => c.key));
    for (const c of next) expect(Object.values(c.roles)).toContain(pick);
  });

  it("陣容裡有英雄被禁就抽掉", () => {
    const p = predictor();
    const { comps } = forecastTeam(p, input());
    const banned = comps[0].roles.top;
    const next = forecastTeam(
      p,
      input({ unavailable: new Set([banned]) }),
      comps.map((c) => c.roles),
    ).comps;
    for (const c of next) expect(Object.values(c.roles)).not.toContain(banned);
  });

  it("五隻都選完只剩實際陣容", () => {
    const locked = ["top0", "jungle0", "mid0", "bot0", "support0"];
    const { comps } = forecastTeam(predictor(), input({ locked }));
    expect(comps.map((c) => c.key)).toEqual([compKey(locked)]);
  });

  it("沒有隊伍與名單時仍能排出陣容", () => {
    const { comps } = forecastTeam(predictor(), input({ teamId: null, lineup: [] }));
    expect(comps.length).toBeGreaterThan(0);
  });
});

describe("compTrainingSet", () => {
  const truth: CompRoles = {
    top: "top1",
    jungle: "jungle1",
    mid: "mid0",
    bot: "bot1",
    support: "support1",
  };

  it("答案排第一列，其餘是不重複的對照陣容", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const set = compTrainingSet(predictor(), input(), truth, random, 50);
    expect(set?.chosen).toBe(0);
    expect(set?.x.length).toBeGreaterThan(20);
    expect(set?.x[0]).toHaveLength(7);
  });

  it("答案裡有不可選的英雄就略過", () => {
    const set = compTrainingSet(predictor(), input(), { ...truth, top: "沒有這隻" }, Math.random);
    expect(set).toBeNull();
  });
});
