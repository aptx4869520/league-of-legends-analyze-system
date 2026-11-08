import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import { DraftPredictionRepository } from "@/server/repositories/draft-prediction-repository";
import { replayHits } from "./draft-analysis";
import { settleDraftPredictions, summarizeDraftPredictions } from "./draft-prediction-settle";
import { DraftStatStore, modelInput, type StoreRow } from "./draft-win";

const DAY = 86_400_000;
const T0 = Date.parse("2026-01-10T00:00:00Z");

const game = (id: string, day: number, blueWins: boolean, picks: string[][]): StoreRow[] => {
  const roles = ["top", "jungle", "mid", "bot", "support"] as const;
  return picks.flatMap((list, t) =>
    list.map((championId, i) => ({
      gameId: id,
      playerId: `${t === 0 ? "a" : "b"}${i}`,
      teamId: t === 0 ? "A" : "B",
      role: roles[i],
      championId,
      goldDiff15: t === 0 ? 300 : -300,
      won: t === 0 ? blueWins : !blueWins,
      at: T0 + day * DAY,
    })),
  );
};
const A = ["1", "2", "3", "4", "5"];
const B = ["6", "7", "8", "9", "10"];
const lineup = (t: string) =>
  (["top", "jungle", "mid", "bot", "support"] as const).map((role, i) => ({
    playerId: `${t}${i}`,
    role,
  }));

describe("DraftStatStore", () => {
  const rows = [
    ...game("g1", 0, true, [A, B]),
    ...game("g2", 1, true, [A, B]),
    ...game("g3", 5, false, [A, B]),
  ];
  const store = new DraftStatStore(rows);
  const side = (picks: string[], t: string, bans: string[] = []) => ({
    picks,
    bans,
    roles: ["top", "jungle", "mid", "bot", "support"].slice(0, picks.length) as never,
    lineup: lineup(t),
  });

  it("只看比賽當天之前：當天與之後的比賽不算", () => {
    const f = store.features(side(A, "a"), side(B, "b"), T0 + 5 * DAY + 3600_000);
    const top = f.blue.slots[0];
    expect(top).toMatchObject({ games: 2, wins: 2, laneWins: 2, laneGames: 2 });
    expect(f.matchups[0]).toMatchObject({ games: 2, blueWins: 2, goldDiff15: 300 });
  });

  it("對位雙方相反；已選英雄的場數取該選手的紀錄", () => {
    const f = store.features(side(A, "a"), side(B, "b"), T0 + 10 * DAY);
    expect(f.blue.values.lane).toBeCloseTo(-f.red.values.lane, 10);
    expect(f.blue.values.lane).toBeGreaterThan(0);
    expect(f.blue.slots[0].games).toBe(3);
  });

  it("沒選的位置沒有對位，因素為 0", () => {
    const f = store.features(side(["1"], "a"), side([], "b"), T0 + 10 * DAY);
    expect(f.matchups).toEqual([]);
    expect(f.red.values.profGames).toBe(0);
    expect(f.blue.values.profGames).toBeGreaterThan(0);
  });

  it("禁用打到對手的主力英雄，因素變大；打到沒用過的不算", () => {
    const hit = store.features(side(A, "a", ["6"]), side(B, "b"), T0 + 10 * DAY);
    const miss = store.features(side(A, "a", ["999"]), side(B, "b"), T0 + 10 * DAY);
    expect(hit.blue.values.bans).toBe(1);
    expect(miss.blue.values.bans).toBe(0);
  });

  it("沒給位置時依版本比例推測", () => {
    const roles = store.rolesOf({ picks: ["3", "1"] }, T0 + 10 * DAY);
    expect(roles).toEqual(["mid", "top"]);
  });

  it("modelInput 順序同 WIN_FEATURES：藍減紅、先手 ±1", () => {
    const v = { champWR: 1, champGD: 2, prof: 3, profGames: 4, lane: 5, synergy: 6, bans: 7 };
    const z = { champWR: 0, champGD: 0, prof: 0, profGames: 0, lane: 0, synergy: 0, bans: 0 };
    expect(modelInput(0.5, false, v, z)).toEqual([0.5, 1, -1, 1, 2, 3, 4, 5, 6, 7]);
  });
});

describe("replayHits", () => {
  const players = { blue: [], red: [] };
  const order = {
    blue: { bans: ["b1", "b2", "b3", "b4", "b5"], picks: ["p1", "p2"] },
    red: { bans: ["r1", "r2", "r3", "r4", "r5"], picks: ["q1"] },
  };
  const options = {
    first: "blue" as const,
    teams: { blue: "A", red: "B" },
    players,
    before: T0,
  };

  it("依順序重播，資料用完就停；禁用和選用分開算", () => {
    const seen: number[] = [];
    const hits = replayHits(
      {
        predict: ({ state, teams, actual }) => {
          // 每一手呼叫兩次：模型（有隊伍）與基準（不給隊伍，ADR-238）；只記模型那次。
          if (teams.blue) seen.push(state.blue.picks.length + state.red.picks.length);
          return {
            candidates: [{ championId: "p1" }, { championId: "q1" }],
            actual: { rank: 3, probability: teams.blue ? 0.2 : 0.1 },
            next: { side: "blue" },
            _actual: actual,
          } as never;
        },
      },
      order,
      options,
    );
    // 前 6 手禁用都沒中；第 7 手 B（p1 中）、第 8 手 R（q1 中）；第 9 手輪到紅方但沒有資料，停止。
    expect(seen).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(hits).toMatchObject({
      blue: { pick: { hit: 1, total: 1 }, ban: { hit: 0, total: 3 } },
      red: { pick: { hit: 1, total: 1 }, ban: { hit: 0, total: 3 } },
    });
    // 每一手記下實際英雄的名次、模型與基準的機率。
    expect(hits?.blue.steps?.at(-1)).toEqual({
      type: "pick",
      championId: "p1",
      rank: 3,
      probability: 0.2,
      meta: 0.1,
    });
    expect(hits?.blue.steps).toHaveLength(4);
  });

  it("漏讀一格禁用時跳過，後面的選用照算", () => {
    const hits = replayHits(
      { predict: () => ({ candidates: [{ championId: "p1" }] }) as never },
      { ...order, red: { bans: ["r1", "r2"], picks: ["q1"] } },
      options,
    );
    // 紅方第 3 禁沒讀到：跳過，後面的選用還是算到。
    expect(hits?.red.ban.total).toBe(2);
    expect(hits?.blue.pick).toEqual({ hit: 1, total: 1 });
    expect(hits?.red.pick.total).toBe(1);
  });

  it("還沒有選用時回傳 null", () => {
    expect(
      replayHits(
        { predict: () => null },
        { blue: { bans: [], picks: [] }, red: { bans: [], picks: [] } },
        options,
      ),
    ).toBeNull();
  });
});

describe("賽後結算（demo 對局）", () => {
  it("隊伍、時間、陣容都對上才結算，勝負依預測時的藍方", () => {
    const db = openDatabase(":memory:");
    db.pragma("foreign_keys = OFF");
    const insertGame = db.prepare(
      `INSERT INTO game (id, series_id, ordinal, status, blue_team_id, red_team_id, winner_team_id, started_at, data_mode)
       VALUES (?, 's', ?, 'completed', 'A', 'B', 'B', ?, 'historical')`,
    );
    const insertPart = db.prepare(
      `INSERT INTO game_participant (game_id, player_id, team_id, role, champion_id) VALUES (?, ?, ?, ?, ?)`,
    );
    db.prepare(
      `INSERT INTO series (id, competition_id, team1_id, team2_id, best_of, scheduled_at, status, data_mode)
       VALUES ('s', 'c', 'A', 'B', 3, '2026-01-01T10:00:00Z', 'completed', 'historical')`,
    ).run();
    insertGame.run("g1", 1, "2026-01-01T10:00:00Z");
    insertGame.run("g2", 2, "2026-01-01T11:00:00Z");
    const roles = ["top", "jungle", "mid", "bot", "support"];
    for (const [g, offset] of [
      ["g1", 0],
      ["g2", 100],
    ] as const)
      for (const t of ["A", "B"])
        roles.forEach((role, i) => insertPart.run(g, `${t}${i}`, t, role, `${t}${i + offset}`));
    const repo = new DraftPredictionRepository(db);
    const save = (game: number, off: number, predictedAt: string) =>
      repo.save(
        {
          eventId: "evt",
          gameNumber: game,
          blueTeamId: "A",
          redTeamId: "B",
          bluePicks: roles.map((_, i) => `A${i + off}`),
          redPicks: roles.map((_, i) => `B${i + off}`),
          blueWinProbability: 0.7,
          eloProbability: 0.6,
          modelVersion: "v",
        },
        predictedAt,
      );
    save(1, 0, "2026-01-01T09:55:00Z"); // 對到 g1
    save(2, 100, "2026-01-05T09:55:00Z"); // 陣容對到 g2，但時間差超過 24 小時
    save(3, 500, "2026-01-01T10:55:00Z"); // 時間對，陣容對不上
    const r = settleDraftPredictions(db);
    expect(r.settled).toBe(1);
    expect(r.pending).toBe(2);
    expect(repo.settled()[0]).toMatchObject({ id: "evt:1", gameId: "g1", blueWon: false });
    expect(r.summary).toMatchObject({ n: 1, accuracy: 0, eloAccuracy: 0 });
    db.close();
  });
});

describe("預測紀錄與賽後比對", () => {
  const summary = (over: { p: number; e: number; won: boolean }[]) =>
    summarizeDraftPredictions(
      over.map((o, i) => ({
        id: String(i),
        eventId: "e",
        gameNumber: i,
        blueTeamId: "A",
        redTeamId: "B",
        bluePicks: [],
        redPicks: [],
        predictedAt: "",
        blueWinProbability: o.p,
        eloProbability: o.e,
        modelVersion: "v",
        gameId: "g",
        blueWon: o.won,
      })),
    );

  it("線上表現分開算模型與 Elo", () => {
    const s = summary([
      { p: 0.8, e: 0.4, won: true },
      { p: 0.2, e: 0.6, won: false },
    ]);
    expect(s.n).toBe(2);
    expect(s.accuracy).toBe(1);
    expect(s.eloAccuracy).toBe(0);
    expect(s.logLoss).toBeLessThan(s.eloLogLoss);
  });

  it("沒有已結算資料時全為 0", () => {
    expect(summarizeDraftPredictions([]).n).toBe(0);
  });

  it("同一局存兩次只留一筆，未結算時可更正陣容；對不到對局就不結算", () => {
    const db = openDatabase(":memory:");
    // 只測紀錄本身，不建隊伍列。
    db.pragma("foreign_keys = OFF");
    const repo = new DraftPredictionRepository(db);
    const base = {
      eventId: "evt",
      gameNumber: 1,
      blueTeamId: "A",
      redTeamId: "B",
      bluePicks: ["1"],
      redPicks: ["2"],
      blueWinProbability: 0.6,
      eloProbability: 0.55,
      modelVersion: "v",
    };
    repo.save(base, "2026-01-01T00:00:00Z");
    repo.save({ ...base, bluePicks: ["9"] }, "2026-01-01T00:05:00Z");
    const list = repo.unsettled();
    expect(list).toHaveLength(1);
    expect(list[0].bluePicks).toEqual(["9"]);
    expect(list[0].predictedAt).toBe("2026-01-01T00:00:00Z");
    expect(settleDraftPredictions(db).settled).toBe(0);
    expect(repo.pendingCount()).toBe(1);
    db.close();
  });
});
