import { describe, expect, it } from "vitest";
import {
  clear,
  nextProSlot,
  place,
  picksToSlots,
  PRO_ORDER,
  proPhases,
  sanitizeSlots,
  swap,
  swapSides,
  type Slots,
  inferPickRoles,
  isPickReorder,
  nextLastPicks,
  applyFinalDraft,
  mergeSeriesDraft,
  seriesBanOf,
  seriesBanByRole,
  inferFirstSide,
  lineupFromLive,
  unreliablePickSides,
} from "./simulator";
import { proSteps } from "./next-pick";

describe("BP simulator", () => {
  it("follows the 20-step pro order: bans 3-3, picks 1-2-2-1, bans 2-2, picks 1-2-1", () => {
    expect(PRO_ORDER).toHaveLength(20);
    expect(PRO_ORDER.slice(0, 7)).toEqual([
      "blue-ban-0",
      "red-ban-0",
      "blue-ban-1",
      "red-ban-1",
      "blue-ban-2",
      "red-ban-2",
      "blue-pick-0",
    ]);
    expect(PRO_ORDER.slice(12, 14)).toEqual(["red-ban-3", "blue-ban-3"]);
    expect(PRO_ORDER.at(-1)).toBe("red-pick-4");
    let s: Slots = {};
    for (let i = 0; i < 20; i++) s = place(s, nextProSlot(s)!.key, `c${i}`);
    expect(nextProSlot(s)).toBeNull();
  });

  it("紅方先手時順序換邊", () => {
    expect(nextProSlot({}, "red")).toEqual({ key: "red-ban-0", step: 1 });
    expect(nextProSlot({ "red-ban-0": "a" }, "red")).toEqual({ key: "blue-ban-0", step: 2 });
  });

  it("進度條依階段分組：禁 6、選 6、禁 4、選 4，紅方先手時整組換邊", () => {
    expect(proPhases().map((p) => p.length)).toEqual([6, 6, 4, 4]);
    expect(proPhases().flat()).toEqual([...PRO_ORDER]);
    expect(proPhases("red")[0]![0]).toBe("red-ban-0");
    expect(proPhases("red")[0]![1]).toBe("blue-ban-0");
  });

  it("fills the first empty step after a slot is cleared", () => {
    let s: Slots = {};
    for (let i = 0; i < 8; i++) s = place(s, nextProSlot(s)!.key, `c${i}`);
    s = clear(s, "red-ban-0");
    expect(nextProSlot(s)).toEqual({ key: "red-ban-0", step: 2 });
  });

  it("keeps each champion in one slot and swaps slots, including empty ones", () => {
    let s = place({}, "blue-pick-0", "Ahri");
    s = place(s, "blue-pick-2", "Ahri");
    expect(s).toEqual({ "blue-pick-2": "Ahri" });
    s = place(s, "red-pick-1", "Zed");
    expect(swap(s, "blue-pick-2", "red-pick-1")).toEqual({
      "blue-pick-2": "Zed",
      "red-pick-1": "Ahri",
    });
    expect(swap(s, "blue-pick-2", "blue-pick-4")).toEqual({
      "blue-pick-4": "Ahri",
      "red-pick-1": "Zed",
    });
    expect(swapSides(s)).toEqual({ "red-pick-2": "Ahri", "blue-pick-1": "Zed" });
  });

  it("drops invalid slots, unknown champions and duplicates from stored data", () => {
    expect(
      sanitizeSlots(
        {
          "blue-ban-0": "Ahri",
          "red-ban-9": "Zed",
          "red-pick-0": "Nope",
          "red-pick-1": "Ahri",
          x: 1,
        },
        (id) => id !== "Nope",
      ),
    ).toEqual({ "blue-ban-0": "Ahri" });
    expect(sanitizeSlots(null, () => true)).toEqual({});
  });
});

describe("picksToSlots", () => {
  it("fills pick slots in order, skips unknown champions and leaves bans empty", () => {
    expect(picksToSlots(["Gnar", "", "Ahri"], ["Jax"])).toEqual({
      "blue-pick-0": "Gnar",
      "blue-pick-2": "Ahri",
      "red-pick-0": "Jax",
    });
  });
});

describe("inferPickRoles", () => {
  const pos: Record<string, string[]> = {
    Jarvan: ["JUNGLE", "TOP"],
    Orianna: ["MIDDLE"],
    Jhin: ["BOTTOM"],
    Rakan: ["SUPPORT"],
    Gnar: ["TOP"],
  };
  const of = (id: string) => pos[id] ?? [];

  it("依英雄的主要位置分配，不依選的順序", () => {
    expect(inferPickRoles(["Rakan", "Jarvan", "Jhin", "Orianna", "Gnar"], of)).toEqual([
      "support",
      "jungle",
      "bot",
      "mid",
      "top",
    ]);
  });

  it("空格填入剩下的位置", () => {
    const roles = inferPickRoles(["Jhin", null, null, null, null], of);
    expect(roles[0]).toBe("bot");
    expect(new Set(roles).size).toBe(5);
  });
});

describe("nextLastPicks", () => {
  const start = nextLastPicks(null, { blue: ["a", "b", "c", "d"], red: ["v", "w", "x", "y", "z"] });
  it("第一次取最右邊", () => {
    expect(start.last).toEqual({ blue: "d", red: "z" });
  });
  it("沒有變化回傳同一個物件", () => {
    expect(nextLastPicks(start, { blue: ["a", "b", "c", "d"], red: start.seen.red })).toBe(start);
  });
  it("只換順序：最後一手不變", () => {
    const next = nextLastPicks(start, { blue: ["d", "a", "b", "c"], red: start.seen.red });
    expect(next.last.blue).toBe("d");
    expect(next.seen.blue).toEqual(["d", "a", "b", "c"]);
  });
  it("尾選在換位時才認到，不在最右邊也算最後一手", () => {
    const next = nextLastPicks(start, { blue: ["a", "e", "b", "c", "d"], red: start.seen.red });
    expect(next.last.blue).toBe("e");
  });
  it("最後一手被清掉時退回最右邊", () => {
    const next = nextLastPicks(start, { blue: ["a", "b", "c"], red: start.seen.red });
    expect(next.last.blue).toBe("c");
  });
});

describe("isPickReorder", () => {
  it("同一組英雄只換順序才算換位", () => {
    expect(isPickReorder(["a", "b", "c", "d", "e"], ["c", "a", "b", "e", "d"])).toBe(true);
  });
  it("順序相同、有空格、或英雄不同都不算", () => {
    expect(isPickReorder(["a", "b", "c", "d", "e"], ["a", "b", "c", "d", "e"])).toBe(false);
    expect(isPickReorder(["a", "b", "c", "d", "e"], ["a", "b", null, "d", "e"])).toBe(false);
    expect(isPickReorder(["a", "b", "c", "d", "e"], ["a", "b", "c", "d", "x"])).toBe(false);
  });
});

describe("applyFinalDraft", () => {
  const final = {
    blue: { code: "T1", picks: ["t", "j", "m", "b", "s"] },
    red: { code: "GEN", picks: ["T", "J", "M", "B", "S"] },
  };

  it("選用改成真正的位置順序，禁用保留", () => {
    const out = applyFinalDraft(
      {
        slots: { "blue-ban-0": "x", "blue-pick-0": "s", "blue-pick-4": "t" },
      },
      final,
    );
    expect(out.slots["blue-ban-0"]).toBe("x");
    expect(out.slots["blue-pick-0"]).toBe("t");
    expect(out.slots["blue-pick-4"]).toBe("s");
    expect(out.slots["red-pick-2"]).toBe("M");
    expect(out.confirmed).toEqual({ blue: true, red: true });
  });

  it("隊名改成實際藍紅方，禁用維持畫面位置", () => {
    const out = applyFinalDraft({ slots: { "blue-ban-0": "left", "red-ban-0": "right" } }, final);
    expect(out.blueName).toBe("T1");
    expect(out.redName).toBe("GEN");
    expect(out.slots["blue-ban-0"]).toBe("left");
    expect(out.slots["red-ban-0"]).toBe("right");
  });

  it("沒有存檔時建立只有選用的一份", () => {
    const out = applyFinalDraft({}, final);
    expect(out.blueName).toBe("T1");
    expect(Object.keys(out.slots)).toHaveLength(10);
  });
});

describe("mergeSeriesDraft", () => {
  const server = {
    number: 1,
    gameId: null,
    names: { blue: "BLG", red: "DK" },
    bans: { blue: [], red: ["r"] },
    picks: { blue: ["t", "j", "m", "b", "s"], red: [] },
    winner: null,
    patch: null,
  };

  it("伺服器有的用伺服器，缺的才用瀏覽器存檔", () => {
    const out = mergeSeriesDraft(server, {
      slots: { "blue-ban-0": "savedBan", "red-ban-0": "x", "blue-pick-0": "y", "red-pick-0": "z" },
    });
    expect(out.slots["blue-ban-0"]).toBe("savedBan");
    expect(out.slots["red-ban-0"]).toBe("r");
    expect(out.slots["blue-pick-0"]).toBe("t");
    expect(out.slots["red-pick-0"]).toBe("z");
    expect(out.rolesKnown).toEqual({ blue: true, red: false });
    expect(out.names.blue).toBe("BLG");
  });

  it("只有存檔時用存檔的隊名與確認狀態", () => {
    const out = mergeSeriesDraft(null, { blueName: "T1", confirmed: { blue: true } });
    expect(out.names).toEqual({ blue: "T1", red: "Red" });
    expect(out.rolesKnown).toEqual({ blue: true, red: false });
  });
});

describe("seriesBanByRole", () => {
  // 第一個位置都是 MIDDLE：單看第一個會全擠到中路。
  const positions: Record<string, string[]> = {
    a: ["MIDDLE", "TOP"],
    b: ["MIDDLE", "JUNGLE"],
    c: ["MIDDLE"],
    d: ["MIDDLE", "BOTTOM"],
    e: ["MIDDLE", "SUPPORT"],
  };
  const of = (id: string) => positions[id] ?? [];
  it("位置未確認時一隊五隻分到五路", () => {
    const groups = seriesBanByRole([{ picks: ["a", "b", "c", "d", "e"] }], of);
    expect(groups.map((g) => g.role)).toEqual(["top", "jungle", "mid", "bot", "support"]);
    expect(groups.map((g) => g.ids)).toEqual([["a"], ["b"], ["c"], ["d"], ["e"]]);
  });
  it("位置已確認時照格子順序，不推算", () => {
    const groups = seriesBanByRole([{ picks: ["c", "a", "b", "e", "d"], rolesKnown: true }], of);
    expect(groups.map((g) => g.ids)).toEqual([["c"], ["a"], ["b"], ["e"], ["d"]]);
  });
  it("多隊依傳入順序排在同一路，空格略過", () => {
    const groups = seriesBanByRole(
      [
        { picks: ["a", "b", "c", "d", "e"], rolesKnown: true },
        { picks: ["f", undefined, "h"], rolesKnown: true },
      ],
      of,
    );
    expect(groups[0].ids).toEqual(["a", "f"]);
    expect(groups[1].ids).toEqual(["b"]);
    expect(groups[2].ids).toEqual(["c", "h"]);
  });
});

describe("seriesBanOf", () => {
  it("回傳這一局之前選過的英雄", () => {
    expect(seriesBanOf([["a"], ["b"], ["c"]], 2)).toEqual(["a", "b"]);
    expect(seriesBanOf([["a"], ["b"]], 0)).toEqual([]);
  });
  it("系列內有重複選過就不是 Fearless", () => {
    expect(seriesBanOf([["a"], ["a"], ["c"]], 2)).toEqual([]);
  });
});

describe("inferFirstSide", () => {
  const c = (bb: number, bp: number, rb: number, rp: number) => ({
    blue: { bans: bb, picks: bp },
    red: { bans: rb, picks: rp },
  });

  it("完整重播 20 手：兩種先手都推得正確，分不出來時為 null", () => {
    for (const first of ["blue", "red"] as const) {
      const count = c(0, 0, 0, 0);
      const seen = new Set<string | null>();
      for (const step of proSteps(first)) {
        count[step.side][step.type === "ban" ? "bans" : "picks"]++;
        const got = inferFirstSide(count);
        seen.add(got);
        if (got !== null) expect(got).toBe(first);
      }
      expect(seen.has(first)).toBe(true);
    }
  });

  it("6 禁後第一手選用就看得出紅方先手（使用者回報的情況）", () => {
    expect(inferFirstSide(c(3, 0, 3, 1))).toBe("red");
    expect(inferFirstSide(c(3, 1, 3, 2))).toBe("blue");
  });

  it("差距不合規則（辨識漏格）不猜", () => {
    expect(inferFirstSide(c(3, 0, 3, 2))).toBeNull();
    expect(inferFirstSide(c(3, 3, 3, 3))).toBeNull();
  });
});

describe("lineupFromLive", () => {
  const ids: Record<string, string> = {
    Ornn: "516",
    JarvanIV: "59",
    Viktor: "112",
    Yunara: "804",
    Lulu: "117",
    Rumble: "68",
    LeeSin: "64",
    Syndra: "134",
    Ezreal: "81",
    Leona: "89",
  };
  const roles = ["top", "jungle", "mid", "bottom", "support"];
  const team = (side: "blue" | "red", champs: string[]) =>
    champs.map((champion, i) => ({ side, role: roles[i], champion }));
  const players = [
    ...team("blue", ["Ornn", "JarvanIV", "Viktor", "Yunara", "Lulu"]),
    ...team("red", ["Rumble", "LeeSin", "Syndra", "Ezreal", "Leona"]),
  ];

  it("依上野中下輔排好，bottom 對到 bot", () => {
    const out = lineupFromLive([...players].reverse(), (s) => ids[s]);
    expect(out?.blue).toEqual(["516", "59", "112", "804", "117"]);
    expect(out?.red).toEqual(["68", "64", "134", "81", "89"]);
  });

  it("有英雄對不到或人數不足就不校正", () => {
    expect(lineupFromLive(players, (s) => (s === "Ornn" ? undefined : ids[s]))).toBeNull();
    expect(lineupFromLive(players.slice(1), (s) => ids[s])).toBeNull();
  });
});

describe("unreliablePickSides（ADR-297）", () => {
  // GEN 對 LYON G2 存下的辨識結果（藍方選用格）：尾選維克特（112）進來後馬上換位，賽恩（14）被認到好幾格。
  const red = ["69", "62", "126", "800", "555"];
  it("換位動畫中同一隊有重複英雄：那一隊不可信", () => {
    expect([...unreliablePickSides({ blue: ["59", "22", "14", "14", "112"], red })]).toEqual([
      "blue",
    ]);
    expect([...unreliablePickSides({ blue: ["14", "22", "14", "14", "112"], red })]).toEqual([
      "blue",
    ]);
  });

  it("換位前後正常的畫面（含空格）都可信", () => {
    expect(unreliablePickSides({ blue: ["59", "22", "147", "14", null], red }).size).toBe(0);
    expect(unreliablePickSides({ blue: ["14", "59", "112", "22", "147"], red }).size).toBe(0);
  });

  it("同一隻同時出現在兩隊：兩隊都不可信", () => {
    expect(
      [...unreliablePickSides({ blue: ["59", "22", "147", "14", "800"], red })].sort(),
    ).toEqual(["blue", "red"]);
  });
});
