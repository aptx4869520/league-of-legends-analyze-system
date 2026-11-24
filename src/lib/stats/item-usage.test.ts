import { describe, expect, it } from "vitest";
import { itemUsage, type ItemUseRow } from "./item-usage";

const completed = new Set(["LUDEN", "TORCH", "SHOES", "DCAP"]);
const isCompleted = (id: string) => completed.has(id);
const row = (
  championId: string,
  win: boolean,
  items: string[],
  purchases: Array<[string, number]> | null = null,
): ItemUseRow => ({ championId, role: "mid", win, items, purchases });

describe("itemUsage", () => {
  it("measures buyers against each champion's own win rate", () => {
    const rows = [
      row("ahri", true, ["LUDEN", "SHOES"]),
      row("ahri", true, ["LUDEN", "DCAP"]),
      row("ahri", false, ["TORCH"]),
      row("ahri", false, ["TORCH"]),
      row("lux", false, ["LUDEN"]),
      row("lux", true, ["TORCH"]),
    ];
    const u = itemUsage("LUDEN", rows, isCompleted);
    expect(u).toMatchObject({ total: 6, games: 3, wins: 2 });
    // 阿璃整體 50%、持有 100% → +50；拉克絲整體 50%、持有 0% → −50。
    expect(u.buyers).toEqual([
      { championId: "ahri", role: "mid", games: 2, wins: 2, buyRate: 0.5, delta: 50 },
      { championId: "lux", role: "mid", games: 1, wins: 0, buyRate: 0.5, delta: -50 },
    ]);
    // 期望勝場 0.5×3＝1.5，實際 2 → (2−1.5)/3＝+16.7 百分點。
    expect(u.impact).toBeCloseTo(16.67, 1);
    expect(u.together).toEqual([
      { itemId: "DCAP", games: 1, wins: 1, share: 1 / 3 },
      { itemId: "SHOES", games: 1, wins: 1, share: 1 / 3 },
    ]);
    expect(u.slots).toBeNull();
    expect(u.roles).toEqual([{ role: "mid", games: 3, share: 1 }]);
    expect(u.byDuration.map((d) => d.games)).toEqual([0, 0, 0, 0]);
  });

  it("splits holders by game length", () => {
    const rows = [
      { ...row("ahri", true, ["LUDEN"]), durationS: 20 * 60 },
      { ...row("ahri", false, ["LUDEN"]), durationS: 32 * 60 },
      { ...row("ahri", true, ["LUDEN"]), durationS: 40 * 60 },
    ];
    expect(itemUsage("LUDEN", rows, isCompleted).byDuration).toEqual([
      { label: "<25", games: 1, wins: 1 },
      { label: "25–30", games: 0, wins: 0 },
      { label: "30–35", games: 1, wins: 0 },
      { label: "35+", games: 1, wins: 1 },
    ]);
  });

  it("derives purchase slot, completion time and slot alternatives from timelines", () => {
    const rows = [
      row(
        "ahri",
        true,
        ["LUDEN"],
        [
          ["LUDEN", 600],
          ["SHOES", 800],
        ],
      ),
      row(
        "ahri",
        true,
        ["LUDEN"],
        [
          ["LUDEN", 720],
          ["SHOES", 900],
        ],
      ),
      row("ahri", false, ["TORCH"], [["TORCH", 650]]),
      row(
        "ahri",
        false,
        ["LUDEN"],
        [
          ["SHOES", 500],
          ["LUDEN", 1000],
        ],
      ),
    ];
    const s = itemUsage("LUDEN", rows, isCompleted).slots!;
    expect(s.typicalSlot).toBe(1);
    expect(s.distribution).toEqual([
      { slot: 1, share: 2 / 3 },
      { slot: 2, share: 1 / 3 },
    ]);
    expect(s.medianSec).toBe(720);
    // 第 1 件：4 人次、平均勝率 50%；LUDEN 2 人次 2 勝 → 選擇率 50%、+50。
    expect(s.slotPickRate).toBe(0.5);
    expect(s.slotDelta).toBeCloseTo(50);
    expect(s.alternatives.map((a) => a.itemId)).toEqual(["TORCH", "SHOES"]);
  });
});
