import { describe, expect, it } from "vitest";
import { countDraftSlots, type DraftAction } from "./draft-slots";

/** 標準職業賽 BP：禁 6 → 選 6 → 禁 4 → 選 4。 */
function game(id: string, champs: string[]): DraftAction[] {
  const types: Array<"ban" | "pick"> = [
    ...Array(6).fill("ban"),
    ...Array(6).fill("pick"),
    ...Array(4).fill("ban"),
    ...Array(4).fill("pick"),
  ];
  return champs.map((c, i) => ({ gameId: id, seq: i + 1, type: types[i], championId: c }));
}

describe("countDraftSlots", () => {
  const champs = Array.from({ length: 20 }, (_, i) => `c${i + 1}`);

  it("依 BP 流程分欄：第一輪禁用、第 1–6 手、第二輪禁用、第 7–10 手", () => {
    const heat = countDraftSlots(game("g1", champs), 50);
    const slotOf = (id: string) => heat.rows.find((r) => r.championId === id)!.counts.indexOf(1);
    expect(slotOf("c1")).toBe(0); // 第一輪禁用
    expect(slotOf("c6")).toBe(0);
    expect(slotOf("c7")).toBe(1); // 第 1 手
    expect(slotOf("c8")).toBe(2); // 第 2–3 手
    expect(slotOf("c9")).toBe(2);
    expect(slotOf("c10")).toBe(3); // 第 4–5 手
    expect(slotOf("c12")).toBe(4); // 第 6 手
    expect(slotOf("c13")).toBe(5); // 第二輪禁用
    expect(slotOf("c17")).toBe(6); // 第 7 手
    expect(slotOf("c19")).toBe(7); // 第 8–9 手
    expect(slotOf("c20")).toBe(8); // 第 10 手
    expect(heat.games).toBe(1);
  });

  it("依總次數排序並限制筆數；動作順序打亂也照 seq 算", () => {
    const g2 = game("g2", champs).reverse();
    const heat = countDraftSlots([...game("g1", champs), ...g2], 3);
    expect(heat.games).toBe(2);
    expect(heat.rows).toHaveLength(3);
    expect(heat.rows[0].total).toBe(2);
    expect(heat.rows[0].counts[0]).toBe(2);
  });
});
