import { describe, expect, it } from "vitest";
import { buildSwiss, layoutFlow, layoutSwiss, type StageMatch } from "./stage-graph";

let seq = 0;
const m = (
  stage: string,
  a: string,
  b: string,
  sa: number | null,
  sb: number | null,
): StageMatch => {
  seq += 1;
  return {
    id: `m${String(seq).padStart(3, "0")}`,
    stage,
    scheduledAt: new Date(Date.UTC(2026, 9, 1, seq)).toISOString(),
    status: sa === null ? "scheduled" : "completed",
    team1Id: a,
    team2Id: b,
    team1Score: sa,
    team2Score: sb,
  };
};

describe("buildSwiss", () => {
  it("同一場兩隊戰績不同就不是瑞士輪", () => {
    const cols = buildSwiss([
      m("Main · Round 1", "a", "b", 1, 0),
      m("Main · Round 1", "c", "d", 1, 0),
      m("Main · Round 2", "a", "c", 1, 0),
      m("Main · Round 2", "b", "d", 1, 0),
      m("Main · Round 3", "a", "x", 1, 0),
      m("Main · Round 3", "c", "b", 1, 0),
      m("Main · Round 3", "d", "y", 1, 0),
    ]);
    // x、y 第一次出現就與 2-0、0-2 對戰，戰績不符：不是合法的瑞士輪。
    expect(cols).toBeNull();
  });

  it("產生 0-0 → 1-0／0-1 → … 的欄位與出口", () => {
    const cols = buildSwiss([
      m("Round 1", "a", "b", 1, 0),
      m("Round 1", "c", "d", 1, 0),
      m("Round 2", "a", "c", 1, 0),
      m("Round 2", "b", "d", 1, 0),
    ]);
    expect(cols!.map((c) => c.map((n) => `${n.kind}:${n.key}`))).toEqual([
      ["pool:0-0"],
      ["pool:1-0", "pool:0-1"],
    ]);
  });

  it("3 勝晉級、3 敗淘汰都會出現在下一欄", () => {
    const cols = buildSwiss([
      m("Round 1", "a", "b", 1, 0),
      m("Round 1", "c", "d", 1, 0),
      m("Round 1", "e", "f", 1, 0),
      m("Round 1", "g", "h", 1, 0),
      m("Round 2", "a", "c", 1, 0),
      m("Round 2", "e", "g", 1, 0),
      m("Round 2", "b", "d", 1, 0),
      m("Round 2", "f", "h", 1, 0),
      m("Round 3", "a", "e", 1, 0),
      m("Round 3", "d", "h", 1, 0),
    ])!;
    const last = cols.at(-1)!;
    expect(last.map((n) => `${n.kind}:${n.key}`)).toEqual(["advance:3-0", "eliminate:0-3"]);
    expect(last[0].kind === "advance" && last[0].teamIds).toEqual(["a"]);
    expect(last[1].kind === "eliminate" && last[1].teamIds).toEqual(["h"]);
  });

  it("沒有輪次編號就不是瑞士輪", () => {
    expect(
      buildSwiss([m("Group Stage", "a", "b", 1, 0), m("Group Stage", "c", "d", 1, 0)]),
    ).toBeNull();
  });
});

describe("layoutSwiss", () => {
  it("每組連到下一欄贏一場與輸一場的組別", () => {
    const cols = buildSwiss([
      m("Round 1", "a", "b", 1, 0),
      m("Round 1", "c", "d", 1, 0),
      m("Round 2", "a", "c", 1, 0),
      m("Round 2", "b", "d", 1, 0),
    ])!;
    expect(layoutSwiss(cols).edges).toHaveLength(2);
  });
});

describe("layoutFlow", () => {
  const metrics = { width: 100, gapX: 20, gapY: 10 };
  it("依兩隊的上一場推算欄位，來源標籤不準也排得對（2026 世界賽入圍賽）", () => {
    const ms = [
      m("Round 1", "c9", "kc", 2, 3),
      m("Round 1", "fur", "mvk", 0, 3),
      m("Round 2", "mvk", "kc", 0, 3),
      m("Round 1", "fur", "c9", 3, 1),
      m("Round 2", "mvk", "fur", 3, 1),
      m("Round 3", "kc", "mvk", 3, 0),
    ];
    const { boxes, edges } = layoutFlow(ms, metrics);
    // FUR 與 MVK 打過兩場，所以用比賽本身找，不用隊名。
    const col = (i: number) => boxes.find((x) => x.node === ms[i])!.x / 120;
    expect(ms.map((_, i) => col(i))).toEqual([0, 0, 1, 1, 2, 3]);
    expect(edges).toHaveLength(8);
    // 每場兩條線：勝隊實線、敗隊虛線；各隊最後一場沒有下一條，所以不是各半。
    expect(edges.filter((e) => e.kind === "win")).toHaveLength(5);
    expect(edges.filter((e) => e.kind === "lose")).toHaveLength(3);
  });
});
