import { describe, expect, it } from "vitest";
import {
  analyzeLive,
  displayState,
  damagePerGold,
  goldAt,
  laneRadars,
  RADAR_AXES,
  objectiveEvents,
  skillOrder,
  teamConversion,
  type LivePlayerState,
  type LiveTeamCounts,
  type LiveTeamState,
  championDamageRows,
  damageTakenRows,
  damageTakenShare,
  ROLE_ORDER,
  type LivePostGameExtra,
} from "./live-game";

const team = (
  side: "blue" | "red",
  code: string,
  o: Partial<LiveTeamState> = {},
): LiveTeamState => ({
  side,
  code,
  name: code,
  gold: 30_000,
  kills: 5,
  towers: 2,
  inhibitors: 0,
  barons: 0,
  dragons: [],
  ...o,
});
const player = (side: "blue" | "red", role: string, name: string, gold: number) =>
  ({ side, role, name, gold }) as LivePlayerState;

describe("goldAt", () => {
  it("returns the last value at or before the time", () => {
    const pts = [
      { gameTimeMs: 0, diff: 0 },
      { gameTimeMs: 60_000, diff: 500 },
    ];
    expect(goldAt(pts, 30_000)).toBe(0);
    expect(goldAt(pts, 90_000)).toBe(500);
    expect(goldAt([], 1)).toBeNull();
  });
});

describe("analyzeLive", () => {
  it("calls an even game when the gold gap is under 1k", () => {
    const notes = analyzeLive({
      blue: team("blue", "T1"),
      red: team("red", "GEN", { gold: 29_500 }),
      players: [],
      gold: [],
    });
    expect(notes).toEqual([
      { favors: null, kind: "gold", value: "±0.5k", text: "經濟接近（差 0.5k）" },
    ]);
  });

  it("reports the leader, the 5-minute swing, towers, dragon soul point, baron and the widest lane", () => {
    const notes = analyzeLive({
      blue: team("blue", "T1", {
        gold: 50_000,
        towers: 6,
        barons: 1,
        dragons: ["ocean", "ocean", "ocean"],
      }),
      red: team("red", "GEN", { gold: 44_000, towers: 3 }),
      players: [
        player("blue", "mid", "Faker", 12_000),
        player("red", "mid", "Chovy", 9_000),
        player("blue", "top", "Doran", 10_000),
        player("red", "top", "Kiin", 10_500),
      ],
      gold: [
        { gameTimeMs: 20 * 60_000, diff: 1_000 },
        { gameTimeMs: 25 * 60_000, diff: 6_000 },
      ],
    });
    expect(notes.map((n) => n.text)).toEqual([
      "T1 經濟領先 6.0k",
      "近 5 分鐘經濟差往 T1 移動 5.0k",
      "T1 多推 3 座塔",
      "T1 再一條龍拿水龍魂",
      "T1 巴龍 1 次",
      "中路對位 Faker 領先 3.0k",
    ]);
    expect(notes.every((n) => n.favors === "blue")).toBe(true);
    // 每句的重點片段都出現在句中（UI 以暗黃色標示）。
    expect(notes.map((n) => n.emphasis)).toEqual([
      ["6.0k"],
      ["5.0k"],
      ["3 座塔"],
      ["水龍魂"],
      ["1 次"],
      ["Faker", "3.0k"],
    ]);
    for (const n of notes) for (const e of n.emphasis ?? []) expect(n.text).toContain(e);
  });

  it("returns nothing without team data", () => {
    expect(analyzeLive({ blue: null, red: null, players: [], gold: [] })).toEqual([]);
  });
});

describe("objectiveEvents", () => {
  const team = (o: Partial<LiveTeamCounts> = {}): LiveTeamCounts => ({
    gold: 0,
    kills: 0,
    towers: 0,
    inhibitors: 0,
    barons: 0,
    dragons: [],
    ...o,
  });

  it("derives dragons, barons, towers and inhibitors from consecutive snapshots in time order", () => {
    const events = objectiveEvents([
      { gameTimeMs: 120_000, blue: team({ dragons: ["ocean"], towers: 1 }), red: team() },
      { gameTimeMs: 0, blue: team(), red: team() },
      {
        gameTimeMs: 125_000,
        blue: team({ dragons: ["ocean"], towers: 1 }),
        red: team({ barons: 1, inhibitors: 1 }),
      },
    ]);
    expect(events).toEqual([
      { gameTimeMs: 120_000, sinceMs: 0, side: "blue", kind: "dragon", dragon: "ocean" },
      { gameTimeMs: 120_000, sinceMs: 0, side: "blue", kind: "tower" },
      { gameTimeMs: 125_000, sinceMs: 120_000, side: "red", kind: "baron" },
      { gameTimeMs: 125_000, sinceMs: 120_000, side: "red", kind: "inhibitor" },
    ]);
  });
});

describe("skillOrder", () => {
  it("orders basic abilities by level, breaking ties by who reached it first", () => {
    const r = skillOrder(["Q", "W", "E", "Q", "Q", "R", "W", "W", "E"]);
    expect(r.levels).toEqual({ Q: 3, W: 3, E: 2, R: 1 });
    expect(r.order).toEqual(["Q", "W", "E"]);
    expect(skillOrder([]).order).toEqual([]);
  });
});

describe("damage conversion", () => {
  const p = (side: "blue" | "red", gold: number, damageShare: number | null) => ({
    side,
    gold,
    damageShare,
  });

  it("compares damage share with gold share inside the same team", () => {
    const team = [p("blue", 4_000, 0.4), p("blue", 6_000, 0.6), p("red", 50_000, 1)];
    // 40% 傷害、40% 經濟 → 1.0；紅方經濟不算進藍方。
    expect(teamConversion(team[0], team)).toBeCloseTo(1);
    expect(teamConversion(p("blue", 2_000, 0.3), [...team, p("blue", 2_000, 0.3)])).toBeCloseTo(
      1.8,
    );
    expect(teamConversion(p("blue", 4_000, null), team)).toBeNull();
  });

  it("divides damage by gold for the standard rate", () => {
    expect(damagePerGold(28_100, 14_200)).toBeCloseTo(1.979, 3);
    expect(damagePerGold(null, 14_200)).toBeNull();
    expect(damagePerGold(1_000, 0)).toBeNull();
  });
});

describe("laneRadars", () => {
  const p = (side: "blue" | "red", role: string, o: Partial<LivePlayerState>) =>
    ({
      side,
      role,
      name: `${side}-${role}`,
      gold: 5_000,
      cs: 100,
      kills: 1,
      deaths: 1,
      assists: 1,
      killParticipation: 0.5,
      damageShare: 0.2,
      ...o,
    }) as LivePlayerState;

  it("pairs each lane and normalises every axis by the best of all ten players", () => {
    const players = [
      p("blue", "mid", { cs: 200, kills: 4, deaths: 0, assists: 4, damageShare: 0.4 }),
      p("red", "mid", { cs: 100, kills: 1, deaths: 4, assists: 3, damageShare: 0.2 }),
      p("blue", "top", { cs: 150 }),
    ];
    const radars = laneRadars(players);
    expect(radars.map((r) => r.role)).toEqual(["top", "jungle", "mid", "bottom", "support"]);
    const mid = radars[2];
    const at = (key: string) => RADAR_AXES.findIndex((a) => a.key === key);
    expect(mid.values.blue!.norm[at("cs")]).toBe(1);
    expect(mid.values.red!.norm[at("cs")]).toBe(0.5);
    // KDA＝(擊殺＋助攻)÷死亡，零死亡除以 1，越高越好；死亡不再是雷達軸。
    expect(at("deaths")).toBe(-1);
    expect(mid.values.blue!.raw[at("kda")]).toBe(8);
    expect(mid.values.blue!.norm[at("kda")]).toBe(1);
    expect(mid.values.red!.raw[at("kda")]).toBe(1);
    expect(mid.values.red!.norm[at("kda")]).toBe(0.125);
    // 沒有對手的路線只有一邊。
    expect(radars[0].values.red).toBeNull();
    expect(radars[1].values.blue).toBeNull();
    for (const v of mid.values.blue!.norm) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe("championDamageRows", () => {
  const player = (
    side: "blue" | "red",
    role: (typeof ROLE_ORDER)[number],
    champion: string,
    damageShare: number | null,
  ) => ({ side, role, champion, damageShare }) as unknown as LivePlayerState;
  const players = [
    player("blue", "top", "Ornn", 0.2),
    player("blue", "mid", "Mel", 0.8),
    player("red", "top", "Rumble", 0.6),
    player("red", "mid", "Syndra", 0.4),
  ];
  const side = (damageByChampion: Record<string, number>) =>
    ({ damageByChampion }) as unknown as LivePostGameExtra["blue"];

  it("進行中只有隊內佔比", () => {
    const r = championDamageRows(players, null)!;
    expect(r.mode).toBe("share");
    const top = r.rows.find((x) => x.role === "top")!;
    expect(top.blue?.label).toBe("20%");
    expect(top.red?.top).toBe(true);
    expect(r.rows.find((x) => x.role === "mid")!.blue?.ratio).toBe(1);
  });

  it("賽後有絕對傷害時顯示 K，比例條相對全場最高", () => {
    const extra = {
      blue: side({ Ornn: 14400, Mel: 39000 }),
      red: side({ Rumble: 22800, Syndra: 17600 }),
    } as LivePostGameExtra;
    const r = championDamageRows(players, extra)!;
    expect(r.mode).toBe("absolute");
    const top = r.rows.find((x) => x.role === "top")!;
    expect(top.blue?.label).toBe("14.4K");
    expect(top.red?.ratio).toBeCloseTo(22800 / 39000);
    expect(r.rows.find((x) => x.role === "mid")!.blue?.top).toBe(true);
  });

  it("有人缺絕對傷害時整張退回佔比，不混用單位", () => {
    const extra = { blue: side({ Ornn: 14400 }), red: side({}) } as LivePostGameExtra;
    expect(championDamageRows(players, extra)?.mode).toBe("share");
  });

  it("都沒有資料回傳 null，該局沒有的位置留空", () => {
    expect(championDamageRows([player("blue", "top", "Ornn", null)], null)).toBeNull();
    expect(
      championDamageRows(players, null)!.rows.find((x) => x.role === "support")!.blue,
    ).toBeNull();
  });
});

describe("displayState", () => {
  const now = Date.parse("2026-11-07T21:55:00Z");
  const event = (over: Partial<Parameters<typeof displayState>[0]> = {}) => ({
    state: "inProgress" as const,
    startTime: "2026-11-07T22:00:00Z",
    games: [{ state: "unstarted" }, { state: "unstarted" }],
    teams: [{ gameWins: 0 }, { gameWins: 0 }],
    ...over,
  });

  it("轉播開始但還沒到開賽時間：仍是未開始", () => {
    expect(displayState(event(), now)).toBe("unstarted");
  });

  it("過了開賽時間就算進行中", () => {
    expect(displayState(event(), Date.parse("2026-11-07T22:00:01Z"))).toBe("inProgress");
  });

  it("第一局進入 BP（來源標成進行中）仍等倒數走完", () => {
    expect(displayState(event({ games: [{ state: "inProgress" }] }), now)).toBe("unstarted");
  });

  it("開賽前 15 分鐘以上就標進行中，是真的提前開打", () => {
    expect(
      displayState(event({ games: [{ state: "inProgress" }] }), Date.parse("2026-11-07T21:40:00Z")),
    ).toBe("inProgress");
  });

  it("已有打完的局不改", () => {
    expect(displayState(event({ games: [{ state: "completed" }] }), now)).toBe("inProgress");
  });

  it("已有勝場不改", () => {
    expect(displayState(event({ teams: [{ gameWins: 1 }, { gameWins: 0 }] }), now)).toBe(
      "inProgress",
    );
  });

  it("未開始與已結束照原樣", () => {
    expect(displayState(event({ state: "unstarted" }), now)).toBe("unstarted");
    expect(displayState(event({ state: "completed" }), now)).toBe("completed");
  });
});

describe("damageTakenRows / damageTakenShare", () => {
  const player = (side: "blue" | "red", role: (typeof ROLE_ORDER)[number], champion: string) =>
    ({ side, role, champion }) as unknown as LivePlayerState;
  const players = [
    player("blue", "top", "Ornn"),
    player("blue", "mid", "Mel"),
    player("red", "top", "Rumble"),
    player("red", "mid", "Syndra"),
  ];
  const side = (dtpmByChampion: Record<string, number>) =>
    ({ dtpmByChampion }) as unknown as LivePostGameExtra["blue"];
  const extra = {
    blue: side({ Ornn: 900, Mel: 300 }),
    red: side({ Rumble: 600, Syndra: 600 }),
  } as LivePostGameExtra;

  it("每分鐘承傷 × 局內時間＝總量，比例條相對全場最高", () => {
    const rows = damageTakenRows(players, extra, 30)!;
    const top = rows.find((x) => x.role === "top")!;
    expect(top.blue?.label).toBe("27.0K");
    expect(top.blue?.top).toBe(true);
    expect(top.red?.ratio).toBeCloseTo(600 / 900);
    expect(rows.find((x) => x.role === "support")!.blue).toBeNull();
  });

  it("有人缺資料或沒有局內時間時整塊不顯示", () => {
    const partial = { blue: side({ Ornn: 900 }), red: side({}) } as LivePostGameExtra;
    expect(damageTakenRows(players, partial, 30)).toBeNull();
    expect(damageTakenRows(players, null, 30)).toBeNull();
    expect(damageTakenRows(players, extra, 0)).toBeNull();
  });

  it("承傷率是佔全隊的比例，缺隊友資料時為 null", () => {
    expect(damageTakenShare(players[0], players, extra)).toBeCloseTo(0.75);
    expect(damageTakenShare(players[3], players, extra)).toBeCloseTo(0.5);
    const partial = { blue: side({ Ornn: 900 }), red: side({}) } as LivePostGameExtra;
    expect(damageTakenShare(players[0], players, partial)).toBeNull();
  });
});
