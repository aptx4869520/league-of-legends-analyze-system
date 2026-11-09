import { describe, expect, it } from "vitest";
import { FEATURES } from "@/lib/draft/choice-model";
import { DraftPredictor } from "./draft-predictor";

const DAY = 86_400_000;
const NOW = Date.parse("2026-11-01T00:00:00Z");

/** 一局一隊的選用：英雄依序放不同位置。 */
function game(id: string, teamId: string, champions: string[], daysAgo: number, won = true) {
  const roles = ["top", "jungle", "mid", "bot", "support"] as const;
  return champions.map((championId, i) => ({
    gameId: id,
    playerId: `${teamId}-${roles[i]}`,
    handle: `${teamId}-${roles[i]}`,
    teamId,
    role: roles[i],
    championId,
    won,
    at: NOW - daysAgo * DAY,
  }));
}

const xOf = (rows: ReturnType<DraftPredictor["features"]>, id: string, feature: string) =>
  rows.find((r) => r.championId === id)!.x[FEATURES.indexOf(feature as (typeof FEATURES)[number])];

const context = (actingPicks: string[], actingTeam = "aaa") => ({
  phase: "pick" as const,
  acting: [],
  opposing: [],
  actingPicks,
  opposingPicks: [],
  unavailable: new Set(actingPicks),
  actingTeam,
  opposingTeam: null,
  before: NOW,
});

describe("DraftPredictor 搭配因素", () => {
  // aaa 隊選 Rell 時固定配 Rumble；bbb 隊選 Rell 時配別人。
  const picks = [
    ...game("g1", "aaa", ["Rumble", "Vi", "Ahri", "Jinx", "Rell"], 10),
    ...game("g2", "aaa", ["Rumble", "Sejuani", "Azir", "Kaisa", "Rell"], 8),
    ...game("g3", "aaa", ["Rumble", "Vi", "Orianna", "Xayah", "Rell"], 6),
    ...game("g4", "aaa", ["Gnar", "Vi", "Ahri", "Jinx", "Nautilus"], 5),
    ...game("g5", "bbb", ["Gnar", "Sejuani", "Azir", "Kaisa", "Rell"], 9),
    ...game("g6", "bbb", ["Aatrox", "Maokai", "Orianna", "Xayah", "Rell"], 7),
    ...game("g7", "bbb", ["Rumble", "Maokai", "Ahri", "Sivir", "Braum"], 4),
  ];
  const predictor = new DraftPredictor(picks, []);

  it("隊伍固定組合只看這支隊：同樣選了 Rell，aaa 配 Rumble 的分數比 bbb 高", () => {
    const own = xOf(predictor.features(context(["Rell"], "aaa")), "Rumble", "teamCombo");
    const other = xOf(predictor.features(context(["Rell"], "bbb")), "Rumble", "teamCombo");
    expect(own).toBeGreaterThan(other);
  });

  it("還沒選英雄時固定組合對所有候選同值，不影響機率", () => {
    const rows = predictor.features(context([]));
    expect(new Set(rows.map((r) => r.x[FEATURES.indexOf("teamCombo")])).size).toBe(1);
    expect(new Set(rows.map((r) => r.x[FEATURES.indexOf("comboBest")])).size).toBe(1);
  });

  it("最強搭配取最強的一組，不會被其他已選英雄沖淡", () => {
    const rows = predictor.features(context(["Rell", "Braum"]));
    const best = xOf(rows, "Rumble", "comboBest");
    const mean = xOf(rows, "Rumble", "synergy");
    expect(best).toBeGreaterThanOrEqual(mean);
  });

  it("當天之後的比賽不算，回測不會偷看結果", () => {
    const future = new DraftPredictor(
      game("g9", "aaa", ["Rumble", "Vi", "Ahri", "Jinx", "Rell"], -1),
      [],
    );
    const row = future.features(context(["Rell"]));
    expect(row.every((r) => r.x[FEATURES.indexOf("teamCombo")] === Math.log(0.02))).toBe(true);
  });
});

describe("DraftPredictor.pools 招牌與常用", () => {
  it("常用要 8 局以上，勝率不低於 50% 也不低於他的平均", () => {
    // 整體 65%：Gnar 50% 雖然過 50%，但低於他的平均，不算常用。
    const rows = [
      ...Array.from({ length: 12 }, (_, i) => game(`a${i}`, "aaa", ["Rumble"], 5 + i, i < 10)),
      ...Array.from({ length: 8 }, (_, i) => game(`b${i}`, "aaa", ["Gnar"], 20 + i, i < 4)),
      ...Array.from({ length: 8 }, (_, i) => game(`c${i}`, "aaa", ["Ornn"], 40 + i, i < 7)),
    ].flat();
    const [p] = new DraftPredictor(rows, []).pools(
      [{ playerId: "aaa-top", handle: "Top", role: "top" }],
      NOW,
    );
    const tag = (id: string) => p.champions.find((c) => c.championId === id)?.mastery;
    expect(tag("Gnar")).toBeNull();
    expect(tag("Ornn")).toBe("Main");
  });

  it("和即時對位同一套標準：用最多局且 60% 以上是招牌，其他 8 局 50% 以上是常用", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => game(`a${i}`, "aaa", ["Rumble"], 5 + i, i < 7)),
      ...Array.from({ length: 8 }, (_, i) => game(`b${i}`, "aaa", ["Gnar"], 20 + i, i < 5)),
      ...Array.from({ length: 8 }, (_, i) => game(`c${i}`, "aaa", ["Ornn"], 40 + i, i < 3)),
      ...game("d", "aaa", ["Aatrox"], 3),
    ].flat();
    const [p] = new DraftPredictor(rows, []).pools(
      [{ playerId: "aaa-top", handle: "Top", role: "top" }],
      NOW,
    );
    const tag = (id: string) => p.champions.find((c) => c.championId === id)?.mastery;
    expect(tag("Rumble")).toBe("Signature");
    expect(tag("Gnar")).toBe("Main");
    expect(tag("Ornn")).toBeNull();
    expect(tag("Aatrox")).toBeNull();
  });
});

describe("DraftPredictor 版本熱門（選用階段用 Fearless 可選局比例）", () => {
  const inSeries = (rows: ReturnType<typeof game>, seriesId: string, ordinal: number) =>
    rows.map((r) => ({ ...r, seriesId, ordinal }));
  const meta = (p: DraftPredictor, id: string) => xOf(p.features(context([])), id, "meta");

  it("被同系列前面的局鎖定的那局，從這隻英雄的分母扣掉", () => {
    const p = new DraftPredictor(
      [
        ...inSeries(game("g1", "aaa", ["Rumble", "Vi", "Ahri", "Jinx", "Rell"], 3), "s1", 1),
        ...inSeries(game("g2", "aaa", ["Gnar", "Sejuani", "Azir", "Kaisa", "Braum"], 3), "s1", 2),
      ],
      [],
    );
    // Rumble 第 1 局被選、第 2 局被鎖定：可選 1 局、出場 1 局＝100%。Gnar 2 局可選、出場 1 局＝50%。
    expect(meta(p, "Rumble")).toBeCloseTo(Math.log(1 + 0.01));
    expect(meta(p, "Gnar")).toBeCloseTo(Math.log(0.5 + 0.01));
  });

  it("系列有重複選用就不是 Fearless，不算鎖定", () => {
    const p = new DraftPredictor(
      [
        ...inSeries(game("g1", "aaa", ["Rumble", "Vi", "Ahri", "Jinx", "Rell"], 3), "s1", 1),
        ...inSeries(game("g2", "aaa", ["Gnar", "Vi", "Azir", "Kaisa", "Braum"], 3), "s1", 2),
      ],
      [],
    );
    expect(meta(p, "Rumble")).toBeCloseTo(Math.log(0.5 + 0.01));
  });
});

describe("DraftPredictor 單排練習（ADR-285）", () => {
  const sq = (champion: string, role: "mid" | "jungle", daysAgo: number) => ({
    playerId: "faker",
    championId: champion,
    role,
    at: NOW - daysAgo * DAY,
  });
  const predictor = new DraftPredictor(
    [],
    [],
    [
      sq("Ryze", "mid", 2),
      sq("Ryze", "mid", 3),
      sq("Azir", "mid", 5),
      // 補位打野：不算中路的練習，也不進分母。
      sq("Rengar", "jungle", 1),
      sq("Rengar", "jungle", 2),
      sq("Rengar", "jungle", 3),
      // 超過 14 天：不算。
      sq("Zed", "mid", 20),
    ],
  );

  it("只算本位置、近 14 天，分母也只用本位置場次", () => {
    const m = predictor.soloqPractice("faker", "mid", NOW);
    expect(m.get("Ryze")).toBeCloseTo(2 / 3);
    expect(m.get("Azir")).toBeCloseTo(1 / 3);
    expect(m.has("Rengar")).toBe(false);
    expect(m.has("Zed")).toBe(false);
  });

  it("單排本位置練過的英雄會進候選並加分，補位的英雄不會", () => {
    const rows = predictor.features({
      ...context([]),
      acting: [{ playerId: "faker", handle: "Faker", role: "mid", champions: new Map() }],
    });
    expect(xOf(rows, "Ryze", "soloq")).toBeGreaterThan(0);
    expect(rows.some((r) => r.championId === "Rengar")).toBe(false);
  });
});

describe("DraftPredictor 奇招提示（ADR-286）", () => {
  const sq = (champion: string, role: "mid" | "jungle", daysAgo: number) => ({
    playerId: "faker",
    championId: champion,
    role,
    at: NOW - daysAgo * DAY,
  });
  // 別隊 5 天前在職業賽選過 Galio（Faker 沒用過）。
  const predictor = new DraftPredictor(
    [
      ...game("g1", "zzz", ["Ornn", "Vi", "Galio", "Jinx", "Rell"], 5),
      // 讓版本資料知道 Syndra 打中路（推算已選位置用）。
      ...game("g2", "yyy", ["Ksante", "Sejuani", "Syndra", "Ezreal", "Nautilus"], 6),
    ],
    [],
    [sq("Galio", "mid", 1), sq("Galio", "mid", 2), sq("Azir", "mid", 3), sq("Rengar", "jungle", 1)],
  );
  const faker = {
    playerId: "faker",
    handle: "Faker",
    role: "mid" as const,
    champions: new Map([["Azir", 3]]),
  };

  it("只列近 3 年職業賽幾乎沒用過、本位置練過的；沒有賽事資料時不標跟著學", () => {
    const hints = predictor.practiceHints({ ...context([]), acting: [faker] });
    expect(hints.map((h) => h.championId)).toEqual(["Galio"]);
    expect(hints[0]).toMatchObject({ games: 2, handle: "Faker", follow: null });
  });

  it("中路已經選了就不提示中路選手", () => {
    const hints = predictor.practiceHints({ ...context(["Syndra"]), acting: [faker] });
    expect(hints).toEqual([]);
  });
});

describe("DraftPredictor 賽事獨有（ADR-287）", () => {
  const pick = (
    gameId: string,
    teamId: string,
    playerId: string,
    championId: string,
    daysAgo: number,
    competitionId = "c1",
  ) => ({
    gameId,
    playerId,
    handle: playerId,
    teamId,
    role: "mid" as const,
    championId,
    won: true,
    at: NOW - daysAgo * DAY,
    competitionId,
  });
  const predictor = new DraftPredictor(
    [
      pick("g1", "t1", "faker", "Ahri", 3),
      pick("g2", "t1", "faker", "Orianna", 2),
      pick("g3", "blg", "knight", "Orianna", 2),
      // 別的賽事用過 Ahri 不影響本賽事。
      pick("g0", "geng", "chovy", "Ahri", 40, "c0"),
    ],
    [],
  );

  it("目前賽事只有本隊這位選手用過的候選標出選手", () => {
    const r = predictor.predict({
      state: {
        blue: { bans: ["Aatrox", "Rumble", "Vi"], picks: [] },
        red: { bans: ["Jinx", "Rell", "Ornn"], picks: [] },
        first: "blue",
      },
      players: { blue: [{ playerId: "faker", role: "mid" }], red: [] },
      teams: { blue: "t1", red: "blg" },
      before: NOW,
      limit: 20,
    })!;
    const of = (id: string) => r.candidates.find((c) => c.championId === id);
    expect(of("Ahri")?.exclusive).toBe("faker");
    expect(of("Orianna")?.exclusive ?? null).toBeNull();
  });
});

describe("DraftPredictor 本賽事沒人用過（ADR-291）", () => {
  const pick = (gameId: string, teamId: string, playerId: string, championId: string) => ({
    gameId,
    playerId,
    handle: playerId,
    teamId,
    role: "mid" as const,
    championId,
    won: true,
    at: NOW - 2 * DAY,
    competitionId: "worlds|2026",
  });
  const soloq = (championId: string, daysAgo: number) => ({
    playerId: "faker",
    championId,
    role: "mid" as const,
    at: NOW - daysAgo * DAY,
  });
  const predictor = new DraftPredictor(
    [pick("g1", "t1", "faker", "Ahri"), pick("g2", "blg", "knight", "Orianna")],
    [],
    [soloq("Galio", 1), soloq("Galio", 2), soloq("Orianna", 1), soloq("Orianna", 3)],
  );
  const faker = {
    playerId: "faker",
    handle: "Faker",
    role: "mid" as const,
    champions: new Map([["Ahri", 1]]),
  };

  it("本賽事沒人用過的才標金框；別人用過的不標", () => {
    const hints = predictor.practiceHints({ ...context([], "t1"), acting: [faker] });
    const of = (id: string) => hints.find((h) => h.championId === id);
    expect(of("Galio")?.unseen).toBe(true);
    expect(of("Orianna")?.unseen).toBe(false);
  });

  it("隊伍對不到賽事時不標，避免每隻都是金框", () => {
    const hints = predictor.practiceHints({ ...context([], "nobody"), acting: [faker] });
    expect(hints.every((h) => h.unseen === false)).toBe(true);
  });
});

describe("DraftPredictor 跟著學與不在版本的絕活（ADR-294）", () => {
  const pick = (
    gameId: string,
    teamId: string,
    playerId: string,
    championId: string,
    daysAgo: number,
    won = true,
    role: "mid" | "top" = "mid",
  ) => ({
    gameId,
    playerId,
    handle: playerId,
    teamId,
    role,
    championId,
    won,
    at: NOW - daysAgo * DAY,
    competitionId: daysAgo <= 30 ? "worlds|2026" : "lck|2026",
  });
  // Faker 生涯 Azir 10 場 9 勝（都在本屆之前）；本屆中路主流是 Ahri。Knight 3 天前在本屆中路拿冷門的 Galio 打贏。
  const career = Array.from({ length: 10 }, (_, i) =>
    pick(`az${i}`, "t1", "faker", "Azir", 60 + i * 5, i !== 0),
  );
  const predictor = new DraftPredictor(
    [
      ...career,
      pick("w1", "t1", "faker", "Ahri", 10),
      pick("w2", "blg", "knight", "Ahri", 9),
      pick("w3", "geng", "chovy", "Ahri", 8),
      pick("w4", "blg", "knight", "Galio", 3, true),
    ],
    [],
    [
      { playerId: "faker", championId: "Galio", role: "mid", at: NOW - 1 * DAY },
      { playerId: "faker", championId: "Galio", role: "mid", at: NOW - 2 * DAY },
    ],
  );
  const faker = { playerId: "faker", handle: "Faker", role: "mid" as const, champions: new Map() };

  it("本屆別人才剛拿冷門英雄打贏、他在單排練：標跟著學", () => {
    const hints = predictor.practiceHints({ ...context([], "t1"), acting: [faker] });
    expect(hints[0]).toMatchObject({
      championId: "Galio",
      follow: { handle: "knight", won: true },
    });
  });

  it("生涯拿手、本屆沒人選、近期用過且勝率好：列為絕活；本屆主流的不列", () => {
    const sig = predictor.signatureHints({ ...context([], "t1"), acting: [faker] });
    expect(sig.map((h) => h.championId)).toEqual(["Azir"]);
    expect(sig[0]).toMatchObject({ games: 10, wins: 9, othersInEvent: 0 });
  });
});
