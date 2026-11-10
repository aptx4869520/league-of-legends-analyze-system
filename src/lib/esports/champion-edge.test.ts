import { describe, expect, it } from "vitest";
import { championEdges } from "./champion-edge";

const c = (championId: string, games: number, wins: number) => ({ championId, games, wins });

describe("championEdges", () => {
  it("列出自己常用且勝率夠、對面很少選或表現差的英雄", () => {
    const edges = championEdges(
      [c("ahri", 20, 14), c("azir", 10, 7), c("syndra", 8, 5), c("orianna", 12, 5)],
      [c("ahri", 1, 1), c("azir", 9, 3), c("syndra", 10, 6)],
    );
    expect(edges.map((e) => [e.championId, e.reason])).toEqual([
      ["ahri", "rare"],
      ["azir", "poor"],
    ]);
  });

  it("對面完全沒用過也算很少選", () => {
    const [e] = championEdges([c("zoe", 6, 4)], []);
    expect(e).toMatchObject({ championId: "zoe", theirGames: 0, reason: "rare" });
  });

  it("局數太少或勝率太低的不列", () => {
    expect(championEdges([c("zoe", 4, 4), c("lux", 10, 4)], [])).toEqual([]);
  });
});
