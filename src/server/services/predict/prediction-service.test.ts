import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import { OTHER_REGION, PredictionService, teamRegions } from "./prediction-service";

function seed() {
  const db = openDatabase(":memory:");
  db.exec(`
    INSERT INTO competition VALUES ('lck', 'LCK', 'LCK', 'league', 'KR', NULL);
    INSERT INTO team (id, name, code) VALUES ('a', 'Alpha', 'ALP'), ('b', 'Bravo', 'BRV'), ('c', 'Charlie', 'CHA');
  `);
  const series = db.prepare(
    "INSERT INTO series VALUES (?, 'lck', NULL, ?, 3, ?, ?, NULL, NULL, ?, 'historical')",
  );
  const game = db.prepare(
    "INSERT INTO game (id, series_id, ordinal, status, blue_team_id, red_team_id, winner_team_id, started_at, data_mode) VALUES (?, ?, 1, 'completed', ?, ?, ?, ?, 'historical')",
  );
  // A 連勝 B 6 次。
  for (let i = 1; i <= 6; i++) {
    const at = `2026-01-${String(i).padStart(2, "0")}T10:00:00Z`;
    series.run(`s${i}`, at, "a", "b", "completed");
    game.run(`g${i}`, `s${i}`, i % 2 ? "a" : "b", i % 2 ? "b" : "a", "a", at);
  }
  series.run("future", "2026-02-01T10:00:00Z", "a", "b", "scheduled");
  series.run("newbie", "2026-02-01T10:00:00Z", "a", "c", "scheduled");
  return db;
}

describe("PredictionService", () => {
  it("describes the matchup with pre-series data only", () => {
    const c = new PredictionService(seed()).context("future")!;
    expect(c.team1.recent).toEqual({ wins: 6, games: 6 });
    expect(c.team2.recent).toEqual({ wins: 0, games: 6 });
    expect(c.headToHead).toEqual({ team1Wins: 6, team2Wins: 0 });
    expect(c.team1.blue.games + c.team1.red.games).toBe(6);
    expect(new PredictionService(seed()).context("missing")).toBeNull();
  });

  it("scores the backtest overall and hides groups smaller than the minimum", () => {
    const r = new PredictionService(seed()).segments();
    // 兩隊各需 5 局歷史：只有第 6 局納入；系列賽沒有比分，不納入。
    expect(r.game.overall.n).toBe(1);
    expect(r.game.overall.accuracy).toBe(1);
    expect(r.game.byCompetition).toEqual([]);
    expect(r.series.overall.n).toBe(0);
  });

  it("favours the stronger team and returns a full score distribution", () => {
    const p = new PredictionService(seed()).predictSeries("future")!;
    expect(p.sufficient).toBe(true);
    if (!p.sufficient) return;
    expect(p.team1GameProbability).toBeGreaterThan(0.6);
    expect(p.team1SeriesProbability).toBeGreaterThan(p.team1GameProbability);
    expect(p.distribution.reduce((s, o) => s + o.probability, 0)).toBeCloseTo(1, 10);
    expect(p.gamesBefore).toEqual({ team1: 6, team2: 6 });
  });

  it("refuses to estimate with too few games", () => {
    const p = new PredictionService(seed()).predictSeries("newbie")!;
    expect(p).toMatchObject({
      sufficient: false,
      gamesBefore: { team1: 6, team2: 0 },
      required: 5,
    });
  });

  it("only uses games before the series start", () => {
    const db = seed();
    const before = new PredictionService(db).predictSeries("s3")!;
    expect(before).toMatchObject({ sufficient: false, gamesBefore: { team1: 2, team2: 2 } });
  });

  it("builds a model card with backtest metrics", () => {
    const card = new PredictionService(seed()).modelCard();
    expect(card).toMatchObject({ modelVersion: "elo-k32-r16-v3", games: 6, teams: 2 });
    expect(card.trainedRange.from).toBe("2026-01-01T10:00:00Z");
    expect(card.backtest.n).toBe(1);
  });
});

describe("teamRegions", () => {
  it("uses the latest domestic league before the game, else the first after, else OTHER", () => {
    const regionOf = teamRegions([
      { team: "t", at: "2025-03-01", region: "NA" },
      { team: "t", at: "2026-03-01", region: "EMEA" },
    ]);
    expect(regionOf("t", "2025-01-01")).toBe("NA");
    expect(regionOf("t", "2025-10-01")).toBe("NA");
    expect(regionOf("t", "2026-10-01")).toBe("EMEA");
    expect(regionOf("u", "2026-10-01")).toBe(OTHER_REGION);
  });
});
