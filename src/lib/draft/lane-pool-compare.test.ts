import { describe, expect, it } from "vitest";
import { splitLanePools } from "./lane-pool-compare";

const c = (championId: string, games: number, wins = 0) => ({ championId, games, wins });

describe("splitLanePools", () => {
  it("分成只有左邊、兩邊都會、只有右邊，各自依場數排序", () => {
    const r = splitLanePools(
      [c("Ahri", 2), c("Azir", 8), c("Orianna", 4)],
      [c("Orianna", 6), c("Syndra", 1), c("Taliyah", 5), c("Azir", 1)],
    );
    expect(r.leftOnly.map((x) => x.championId)).toEqual(["Ahri"]);
    expect(r.shared.map((x) => x.championId)).toEqual(["Orianna", "Azir"]);
    expect(r.shared[0]).toMatchObject({ left: { games: 4 }, right: { games: 6 } });
    expect(r.rightOnly.map((x) => x.championId)).toEqual(["Taliyah", "Syndra"]);
  });

  it("其中一方沒有資料時全部歸到另一方", () => {
    const r = splitLanePools([c("Ahri", 1)], []);
    expect(r).toEqual({ leftOnly: [c("Ahri", 1)], shared: [], rightOnly: [] });
  });
});
