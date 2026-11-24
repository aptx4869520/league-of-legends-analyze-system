import { describe, expect, it } from "vitest";
import { assignRoles, nextAction, openRoles, type MetaStat } from "./next-pick";

const meta = new Map<string, MetaStat>([
  ["Azir", { presence: 0.9, roles: { mid: 1 } }],
  ["Rumble", { presence: 0.6, roles: { top: 0.7, jungle: 0.3 } }],
  ["Vi", { presence: 0.5, roles: { jungle: 1 } }],
  ["Gragas", { presence: 0.4, roles: { top: 0.5, jungle: 0.5 } }],
]);

describe("draft state helpers", () => {
  it("assignRoles 依位置比例分配，位置被佔走時退到下一個", () => {
    const roles = assignRoles(["Rumble", "Gragas", "Vi"], meta);
    expect(roles.get("Vi")).toBe("jungle");
    expect(roles.get("Rumble")).toBe("top");
    // Gragas 能打上路與打野，兩個都被佔走後分到剩下的第一個位置。
    expect(roles.get("Gragas")).toBe("mid");
  });

  it("openRoles 回傳還沒選英雄的位置", () => {
    expect(openRoles(["Rumble", "Vi"], meta)).toEqual(["mid", "bot", "support"]);
    expect(openRoles([], meta)).toHaveLength(5);
  });

  it("nextAction 依職業賽 20 步順序", () => {
    const empty = { bans: [], picks: [] };
    expect(nextAction({ blue: empty, red: empty })).toEqual({ side: "blue", type: "ban", seq: 1 });
    const threeBans = { bans: ["a", "b", "c"], picks: [] };
    expect(nextAction({ blue: threeBans, red: threeBans })).toEqual({
      side: "blue",
      type: "pick",
      seq: 7,
    });
    expect(nextAction({ blue: { bans: threeBans.bans, picks: ["x"] }, red: threeBans })).toEqual({
      side: "red",
      type: "pick",
      seq: 8,
    });
  });

  it("紅方先手時 20 步順序整個換邊", () => {
    const empty = { bans: [], picks: [] };
    expect(nextAction({ blue: empty, red: empty, first: "red" })).toEqual({
      side: "red",
      type: "ban",
      seq: 1,
    });
    const threeBans = { bans: ["a", "b", "c"], picks: [] };
    expect(nextAction({ blue: threeBans, red: threeBans, first: "red" })?.side).toBe("red");
  });
});
