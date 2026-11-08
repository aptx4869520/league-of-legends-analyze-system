import { describe, expect, it } from "vitest";
import { backtestRecords, DEFAULT_ELO, eloRunner, ratingsAsOf, type EloGame } from "./elo";

const g = (
  id: string,
  at: string,
  blue: [string, string],
  red: [string, string],
  winner: string,
): EloGame => ({
  id,
  at,
  blueTeamId: blue[0],
  blueRegion: blue[1],
  redTeamId: red[0],
  redRegion: red[1],
  winnerTeamId: winner,
});

describe("region adjustment", () => {
  it("moves region ratings only in cross-region games", () => {
    const elo = eloRunner({ ...DEFAULT_ELO, regionK: 16 });
    elo.play(g("1", "2026-01-01", ["A", "KR"], ["B", "KR"], "A"));
    expect(elo.regions.size).toBe(0);
    elo.play(g("2", "2026-05-01", ["A", "KR"], ["X", "NA"], "A"));
    expect(elo.regions.get("KR")).toBeGreaterThan(0);
    expect(elo.regions.get("NA")).toBeCloseTo(-elo.regions.get("KR")!, 10);
  });

  it("lets a strong region's domestic teams carry the edge into international games", () => {
    const games: EloGame[] = [];
    // KR 隊伍在國際賽屢勝 NA 隊伍；之後一支沒打過國際賽的 KR 隊伍對上 NA 隊伍。
    for (let i = 0; i < 20; i++)
      games.push(
        g(`i${i}`, `2026-0${1 + (i % 5)}-1${i % 9}T00:00:00Z`, ["K1", "KR"], ["N1", "NA"], "K1"),
      );
    for (let i = 0; i < 6; i++) {
      games.push(
        g(`k${i}`, `2026-07-0${i + 1}T00:00:00Z`, ["K2", "KR"], ["K3", "KR"], i % 2 ? "K2" : "K3"),
      );
      games.push(
        g(`n${i}`, `2026-07-0${i + 1}T00:00:00Z`, ["N2", "NA"], ["N3", "NA"], i % 2 ? "N2" : "N3"),
      );
    }
    const withRegion = ratingsAsOf(games, "2026-08-01T00:00:00Z", { ...DEFAULT_ELO, regionK: 16 });
    const without = ratingsAsOf(games, "2026-08-01T00:00:00Z", { ...DEFAULT_ELO, regionK: 0 });
    // 沒有賽區調整時兩隊國內隊伍評分相同；加入後 KR 隊伍較高。
    expect(without.ratings.get("K2")).toBeCloseTo(without.ratings.get("N2")!, 6);
    expect(withRegion.ratings.get("K2")!).toBeGreaterThan(withRegion.ratings.get("N2")! + 20);
  });

  it("behaves exactly like the old model when regionK is 0 or regions are missing", () => {
    const games = [
      g("1", "2026-01-01", ["A", "KR"], ["X", "NA"], "A"),
      g("2", "2026-01-02", ["X", "NA"], ["A", "KR"], "X"),
    ];
    const plain = games.map((x) => ({
      id: x.id,
      at: x.at,
      blueTeamId: x.blueTeamId,
      redTeamId: x.redTeamId,
      winnerTeamId: x.winnerTeamId,
    }));
    expect(backtestRecords(games, 0, { ...DEFAULT_ELO, regionK: 0 })).toEqual(
      backtestRecords(plain, 0, DEFAULT_ELO),
    );
  });
});
