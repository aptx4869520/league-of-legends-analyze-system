import { describe, expect, it } from "vitest";
import {
  blockedPicks,
  swapAssign,
  isDarkCard,
  overlayLost,
  compactSlots,
  concatPacked,
  matchPacked,
  packReferences,
  skinTileWindows,
  matchSlot,
  banReference,
  guardSlot,
  stabilize,
  stabilizeTentative,
  canReuseMatch,
  cropForMatch,
  packedConfidence,
  detectBroadcastTurn,
  readTimerBar,
  isSideTint,
  STABLE_FRAMES,
  detectFirstPickLabel,
  firstPickLabelRegions,
  FIRST_PICK_TEMPLATE,
  SECOND_PICK_TEMPLATE,
  stripSlots,
  type Pixels,
  pickSampleRect,
  detectLeftTeam,
  logoShape,
} from "./screen-recognition";

/** 產生一張 w×h 的圖，顏色由 (x, y) 決定。 */
function image(w: number, h: number, color: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = color(x / w, y / h);
      data.set([r, g, b, 255], (y * w + x) * 4);
    }
  return { data, width: w, height: h } satisfies Pixels;
}

const patterns: Record<string, (x: number, y: number) => [number, number, number]> = {
  Ahri: (x, y) => [200 * x + 30, 80, 200 * y + 20],
  Zed: (x, y) => [60, 220 * (1 - y) + 20, 150 * x],
  Lux: (x, y) => [((x * 5) % 1) * 230, ((y * 3) % 1) * 230, 120],
};

/** 把參考圖畫進一張大圖的指定位置，並整體調暗（模擬轉播的禁用格）。 */
function frameWith(champ: string, at: { x: number; y: number; s: number }, dim = 0.6) {
  return image(400, 200, (fx, fy) => {
    const x = (fx * 400 - at.x) / at.s;
    const y = (fy * 200 - at.y) / at.s;
    if (x < 0 || y < 0 || x >= 1 || y >= 1) return [20, 60, 200];
    // 對角斜線（禁用標記）。
    if (Math.abs(x - y) < 0.03) return [240, 240, 240];
    const [r, g, b] = patterns[champ](x, y);
    return [r * dim, g * dim, b * dim];
  });
}

const refs = Object.keys(patterns).map((id) => ({
  championId: id,
  values: banReference(image(120, 120, patterns[id])),
}));

describe("screen recognition", () => {
  it("stripSlots 把一列均分成 5 格", () => {
    const slots = stripSlots({ x: 10, y: 5, w: 100, h: 20 });
    expect(slots).toHaveLength(5);
    expect(slots[4]).toEqual({ x: 90, y: 5, w: 20, h: 20 });
  });

  it("調暗、加斜線的禁用格仍認得出英雄", () => {
    const px = frameWith("Zed", { x: 100, y: 50, s: 80 });
    const m = matchSlot(px, { x: 100, y: 50, w: 80, h: 80 }, "ban", refs);
    expect(m.championId).toBe("Zed");
    expect(m.best).toBeLessThan(m.second);
  });

  it("格子框得偏了幾個像素也認得出來", () => {
    const px = frameWith("Lux", { x: 100, y: 50, s: 80 });
    expect(matchSlot(px, { x: 103, y: 48, w: 80, h: 80 }, "ban", refs).championId).toBe("Lux");
  });

  it("框選偏了約 15% 也會自動對位認出來", () => {
    const px = frameWith("Zed", { x: 100, y: 50, s: 80 });
    expect(matchSlot(px, { x: 112, y: 40, w: 80, h: 80 }, "ban", refs).championId).toBe("Zed");
  });

  it("單色空格回傳 null；排除清單內的英雄不列入", () => {
    const px = frameWith("Ahri", { x: 300, y: 50, s: 80 });
    expect(matchSlot(px, { x: 100, y: 50, w: 80, h: 80 }, "ban", refs).championId).toBeNull();
    const m = matchSlot(px, { x: 300, y: 50, w: 80, h: 80 }, "ban", refs, new Set(["Ahri"]));
    expect(m.championId).not.toBe("Ahri");
  });

  it("stabilize：連續相同才採用，否則維持原值", () => {
    expect(stabilize(["Ahri", "Ahri", "Ahri"], null)).toBe("Ahri");
    expect(stabilize(["Ahri", "Zed", "Ahri"], "Lux")).toBe("Lux");
    expect(stabilize([null, null, null], "Lux")).toBeNull();
    expect(stabilize(["Ahri"], "Lux")).toBe("Lux");
  });

  it("compactSlots 依格子順序壓緊，可指定由右往左", () => {
    const out = compactSlots(
      {
        blue: { ban: ["A", null, "B", null, null], pick: [null, null, null, null, null] },
        red: { ban: [null, null, null, "C", "D"], pick: ["E", null, null, null, null] },
      },
      { "red-ban": true },
    );
    expect(out.blue.ban).toEqual(["A", "B"]);
    expect(out.red.ban).toEqual(["D", "C"]);
    expect(out.red.pick).toEqual(["E"]);
  });

  it("造型頭像：從頭像切出的區域放大成選用格後認得出來，打包可合併", () => {
    const tile = (id: string) => image(48, 48, patterns[id]);
    const parts = Object.keys(patterns).map((id) =>
      packReferences(skinTileWindows(tile(id), 0.55).map((values) => ({ championId: id, values }))),
    );
    const refs = concatPacked(parts);
    expect(refs.championIds.length).toBe(refs.data.length / refs.dims);
    // 選用格（寬 0.55 高 1）：取樣區對應到頭像中央偏上的區域，畫面上放大顯示。
    const card = image(110, 200, (x, y) => {
      const [ax0, ay0, ax1, ay1] = [0.25, 0.08, 0.95, 0.55];
      const u = (x - ax0) / (ax1 - ax0);
      const v = (y - ay0) / (ay1 - ay0);
      return patterns.Zed(
        Math.min(Math.max(u, 0), 0.999) * 0.8 + 0.1,
        Math.min(Math.max(v, 0), 0.999) * 0.8 + 0.1,
      );
    });
    const m = matchPacked(card, { x: 0, y: 0, w: 110, h: 200 }, refs);
    expect(m.championId).toBe("Zed");
    expect(
      matchPacked(card, { x: 0, y: 0, w: 110, h: 200 }, refs, new Set(["Zed"])).championId,
    ).not.toBe("Zed");
  });
});

describe("pickSampleRect", () => {
  const slot = { x: 100, y: 10, w: 50, h: 90 };
  it("藍方不變，紅方往左移 20%（鏡像 25%–95% 成 5%–75%）", () => {
    expect(pickSampleRect(slot, "blue")).toEqual(slot);
    expect(pickSampleRect(slot, "red")).toEqual({ ...slot, x: 90 });
  });
});

describe("detectLeftTeam", () => {
  const W = 200;
  const H = 60;
  // 畫一個亮色方塊／橫條在黑底上。
  const paint = (rects: Array<[number, number, number, number]>): Pixels => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    for (const [x0, y0, w, h] of rects)
      for (let y = y0; y < y0 + h; y++)
        for (let x = x0; x < x0 + w; x++) data.fill(255, (y * W + x) * 4, (y * W + x) * 4 + 3);
    return { data, width: W, height: H };
  };
  const shape = (rects: Array<[number, number, number, number]>) => {
    const data = new Uint8ClampedArray(64 * 64 * 4);
    for (const [x0, y0, w, h] of rects)
      for (let y = y0; y < y0 + h; y++)
        for (let x = x0; x < x0 + w; x++) data[(y * 64 + x) * 4 + 3] = 255;
    return logoShape({ data, width: 64, height: 64 });
  };
  const regions = {
    left: { x: 0, y: 0, w: 100, h: 60 },
    right: { x: 100, y: 0, w: 100, h: 60 },
  };
  // 純色長方形沒有形狀可比，用「L 形」與「T 形」。
  const ell = shape([
    [0, 0, 10, 40],
    [0, 30, 40, 10],
  ]);
  const tee = shape([
    [0, 0, 40, 10],
    [15, 0, 10, 40],
  ]);

  it("依形狀判斷左邊是誰，隊伍對調結果反向", () => {
    const px = paint([
      [20, 10, 10, 40],
      [20, 40, 40, 10],
      [130, 10, 40, 10],
      [145, 10, 10, 40],
    ]);
    expect(detectLeftTeam(px, regions, ell, tee).left).toBe("a");
    expect(detectLeftTeam(px, regions, tee, ell).left).toBe("b");
  });

  it("畫面全黑（沒有 Logo）時不判斷", () => {
    expect(detectLeftTeam(paint([]), regions, ell, tee).left).toBeNull();
  });
});

describe("選用格信心（ADR-115，數字取自 BLG vs DK 實際畫面）", () => {
  it("明顯的是高信心，距離偏高但領先的是中信心", () => {
    expect(packedConfidence(0.164, 0.453, 36)).toBe("sure");
    expect(packedConfidence(0.762, 1.024, 27)).toBe("tentative"); // Qiyana
    expect(packedConfidence(0.49, 0.703, 40)).toBe("tentative"); // Corki
    expect(packedConfidence(0.413, 0.55, 29)).toBe("tentative"); // Rell
  });

  it("實際誤判的比值在 0.82 以上，不採用；空格也不採用", () => {
    expect(packedConfidence(0.522, 0.624, 29)).toBeNull(); // Warwick，實際是 Rell
    expect(packedConfidence(0.501, 0.6, 29)).toBeNull(); // Pyke，實際是 Naafiri
    expect(packedConfidence(0.25, 0.9, 5)).toBeNull();
  });
});

describe("stabilize 的次數", () => {
  it("中信心要連續 6 次，少於 6 次維持原值", () => {
    const five = ["a", "a", "a", "a", "a"];
    expect(stabilize(five, null, STABLE_FRAMES.tentative)).toBeNull();
    expect(stabilize([...five, "a"], null, STABLE_FRAMES.tentative)).toBe("a");
    expect(stabilize(["a", "a", "b", "a", "a", "a"], null, STABLE_FRAMES.tentative)).toBeNull();
    expect(stabilize(["b", "a", "a", "a"], null, STABLE_FRAMES.sure)).toBe("a");
  });
});

describe("detectFirstPickLabel（ADR-114）", () => {
  const W = 800;
  const H = 400;
  const bluePick = { x: 0, y: 100, w: 300, h: 300 };
  const redPick = { x: 500, y: 100, w: 300, h: 300 };
  /** 黑底；text 指定的區域把文字列畫成白色。 */
  const frame = (paint: { left?: readonly string[]; right?: readonly string[] }) => {
    const data = new Uint8ClampedArray(W * H * 4).fill(0);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    const regions = firstPickLabelRegions(bluePick, redPick)!;
    const draw = (rows: readonly string[], rect: { x: number; y: number }) => {
      rows.forEach((row, r) =>
        [...row].forEach((ch, c) => {
          if (ch !== "#") return;
          for (let y = 0; y < 3; y++)
            for (let x = 0; x < 2; x++) {
              const i =
                ((Math.floor(rect.y) + 2 + r * 3 + y) * W + Math.floor(rect.x) + 1 + c * 2 + x) * 4;
              data[i] = data[i + 1] = data[i + 2] = 230;
            }
        }),
      );
    };
    if (paint.left) draw(paint.left, regions.left);
    if (paint.right) draw(paint.right, regions.right);
    return { width: W, height: H, data };
  };
  const other = FIRST_PICK_TEMPLATE.map((r, i) => (i % 2 ? r : [...r].reverse().join("")));

  it("文字在哪一邊就是哪一方先手", () => {
    expect(
      detectFirstPickLabel(frame({ left: other, right: FIRST_PICK_TEMPLATE }), bluePick, redPick)
        .side,
    ).toBe("red");
    expect(
      detectFirstPickLabel(frame({ left: FIRST_PICK_TEMPLATE, right: other }), bluePick, redPick)
        .side,
    ).toBe("blue");
  });

  it("看到 2ND PICK 就是另一邊先手，不會當成 1ST PICK", () => {
    expect(
      detectFirstPickLabel(frame({ left: other, right: SECOND_PICK_TEMPLATE }), bluePick, redPick)
        .side,
    ).toBe("blue");
    expect(
      detectFirstPickLabel(frame({ left: SECOND_PICK_TEMPLATE, right: other }), bluePick, redPick)
        .side,
    ).toBe("red");
  });

  it("沒有文字或兩邊一樣時不判斷", () => {
    expect(detectFirstPickLabel(frame({}), bluePick, redPick).side).toBeNull();
    expect(
      detectFirstPickLabel(
        frame({ left: FIRST_PICK_TEMPLATE, right: FIRST_PICK_TEMPLATE }),
        bluePick,
        redPick,
      ).side,
    ).toBeNull();
  });

  it("中間沒有空間時不判斷", () => {
    expect(firstPickLabelRegions(bluePick, { ...redPick, x: 300 })).toBeNull();
  });
});

describe("detectBroadcastTurn（ADR-118，顏色取自 BLG vs DK 實際畫面）", () => {
  const W = 400;
  const H = 300;
  const bluePick = { x: 0, y: 100, w: 150, h: 200 };
  const redPick = { x: 250, y: 100, w: 150, h: 200 };
  type C = [number, number, number];
  const fill = (d: Uint8ClampedArray, x0: number, y0: number, w: number, h: number, c: C) => {
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        const i = (y * W + x) * 4;
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
      }
  };
  const frame = (bar: C | null, cards: Partial<Record<string, C>> = {}) => {
    const data = new Uint8ClampedArray(W * H * 4).fill(30);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    if (bar) fill(data, 0, 92, W, 6, bar);
    for (const [key, color] of Object.entries(cards)) {
      const [side, i] = key.split("-");
      const strip = side === "blue" ? bluePick : redPick;
      fill(data, strip.x + Number(i) * 30, 100, 30, 200, color!);
    }
    return { width: W, height: H, data };
  };
  const BLUE_BAR: C = [6, 123, 218];
  const RED_BAR: C = [168, 50, 31];

  it("計時條顏色決定輪到哪方；沒有計時條回傳 null", () => {
    expect(detectBroadcastTurn(frame(BLUE_BAR), bluePick, redPick)?.side).toBe("blue");
    expect(detectBroadcastTurn(frame(RED_BAR), bluePick, redPick)?.side).toBe("red");
    expect(detectBroadcastTurn(frame(null), bluePick, redPick)).toBeNull();
  });

  it("輪到那方亮起的卡片就是選用中的格子", () => {
    const t = detectBroadcastTurn(frame(BLUE_BAR, { "blue-3": [14, 78, 133] }), bluePick, redPick);
    expect(t).toEqual({ side: "blue", pick: 3 });
  });

  it("偏色的原畫不算亮起（Galio 偏藍、Qiyana 偏暖）", () => {
    expect(
      detectBroadcastTurn(frame(BLUE_BAR, { "blue-2": [122, 130, 144] }), bluePick, redPick)?.pick,
    ).toBeNull();
    expect(
      detectBroadcastTurn(frame(RED_BAR, { "red-0": [159, 101, 73] }), bluePick, redPick)?.pick,
    ).toBeNull();
  });

  it("另一方的亮光不影響判斷", () => {
    expect(
      detectBroadcastTurn(frame(RED_BAR, { "blue-3": [14, 78, 133] }), bluePick, redPick),
    ).toEqual({ side: "red", pick: null });
  });

  it("isSideTint：純色才算", () => {
    expect(isSideTint({ r: 29, g: 67, b: 104 }, "blue")).toBe(true);
    expect(isSideTint({ r: 122, g: 130, b: 144 }, "blue")).toBe(false);
    expect(isSideTint({ r: 168, g: 50, b: 31 }, "red")).toBe(true);
    expect(isSideTint({ r: 125, g: 71, b: 48 }, "red")).toBe(false);
  });
});

describe("blockedPicks", () => {
  const empties =
    (...list: string[]) =>
    (side: "blue" | "red", i: number) =>
      list.includes(`${side}-${i}`);

  it("同一方前面確定是空的，後面的格子不採用", () => {
    const b = blockedPicks(empties("red-2", "red-3", "red-4"), null);
    expect(b.has("red-pick-3")).toBe(true);
    expect(b.has("red-pick-4")).toBe(true);
    expect(b.has("red-pick-2")).toBe(false);
    expect(b.has("blue-pick-1")).toBe(false);
  });

  it("認不出來但不是空的格子不會擋住後面（Ryze 例）", () => {
    const b = blockedPicks(empties(), null);
    expect(b.size).toBe(0);
  });

  it("知道先手時依真實順序：後手第 1 手要等先手第 1 手", () => {
    const b = blockedPicks(empties("red-0", "blue-0", "blue-1"), "red");
    expect(b.has("blue-pick-0")).toBe(true);
    expect(b.has("red-pick-0")).toBe(false);
  });

  it("先手選完、後手還沒選時，先手下一手要等後手兩手", () => {
    const isEmpty = (side: "blue" | "red", i: number) =>
      (side === "blue" && i >= 1) || (side === "red" && i >= 0);
    const b = blockedPicks(isEmpty, "blue");
    expect(b.has("red-pick-0")).toBe(false);
    expect(b.has("blue-pick-1")).toBe(true);
  });
});

describe("overlayLost", () => {
  const slot = (current: string | null, seen: string | null) => ({ current, seen });

  it("已鎖定的格子幾乎全部對不上才算看不到畫面", () => {
    expect(overlayLost([slot("a", null), slot("b", "x"), slot("c", null), slot("d", null)])).toBe(
      true,
    );
    expect(overlayLost([slot("a", "a"), slot("b", "b"), slot("c", null)])).toBe(false);
  });

  it("鎖定不到 3 格不判斷（BP 剛開始）", () => {
    expect(overlayLost([slot("a", null), slot("b", null), slot(null, "c")])).toBe(false);
  });

  it("換位時選用格都變了，但禁用格還對得上就不算", () => {
    const bans = ["1", "2", "3", "4", "5", "6"].map((v) => slot(v, v));
    const picks = ["a", "b", "c", "d", "e", "f"].map((v) => slot(v, "z"));
    expect(overlayLost([...bans, ...picks])).toBe(false);
  });
});

describe("isDarkCard", () => {
  const fill = (luma: (x: number, y: number) => number) => {
    const width = 40;
    const height = 40;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const v = luma(x, y);
        data.set([v, v, v, 255], (y * width + x) * 4);
      }
    return { width, height, data };
  };
  const rect = { x: 0, y: 0, w: 40, h: 40 };

  it("半透明空格透出影片但整體偏暗，算暗格", () => {
    expect(
      isDarkCard(
        fill((x) => 20 + (x % 5) * 8),
        rect,
      ),
    ).toBe(true);
  });

  it("暗紅原畫不算暗格（亮度低但紅色通道高，例如 Ornn）", () => {
    const width = 40;
    const height = 40;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) data.set([150, 18, 18, 255], i);
    expect(isDarkCard({ width, height, data }, rect)).toBe(false);
  });

  it("有英雄的格子有亮部，就算平均偏暗也不算", () => {
    expect(
      isDarkCard(
        fill((x, y) => (x > 25 && y > 8 ? 170 : 30)),
        rect,
      ),
    ).toBe(false);
  });
});

describe("detectBroadcastTurn 的 isFilled（ADR-129）", () => {
  // 計時條藍色，第 3 格（index 2）邊緣是藍色：可能亮著，也可能是冰藍色原畫（Anivia）。
  const W = 400;
  const H = 100;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < data.length; i += 4) data[i + 3] = 255;
  const fill = (x0: number, y0: number, x1: number, y1: number, rgb: number[]) => {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        [data[i], data[i + 1], data[i + 2]] = rgb;
      }
  };
  const bluePick = { x: 0, y: 20, w: 180, h: 80 };
  const redPick = { x: 220, y: 20, w: 180, h: 80 };
  fill(0, 15, W, 20, [0, 90, 230]);
  fill(72, 20, 108, 100, [10, 90, 220]);
  const px = { data, width: W, height: H };

  it("右邊都是空的才算亮著", () => {
    expect(detectBroadcastTurn(px, bluePick, redPick)?.pick).toBe(2);
    expect(detectBroadcastTurn(px, bluePick, redPick, () => false)?.pick).toBe(2);
  });
  it("右邊已經有英雄：是原畫的顏色，不是亮著", () => {
    const filled = (_: "blue" | "red", i: number) => i === 3;
    const turn = detectBroadcastTurn(px, bluePick, redPick, filled);
    expect(turn?.side).toBe("blue");
    expect(turn?.pick).toBeNull();
  });
  it("右邊那格也亮著（同時輪到兩手）：第一格仍算亮著", () => {
    const both = new Uint8ClampedArray(data);
    for (let y = 20; y < 100; y++)
      for (let x = 108; x < 144; x++) {
        const i = (y * W + x) * 4;
        [both[i], both[i + 1], both[i + 2]] = [10, 90, 220];
      }
    const turn = detectBroadcastTurn(
      { data: both, width: W, height: H },
      bluePick,
      redPick,
      (_, i) => i === 3,
    );
    expect(turn?.pick).toBe(2);
  });
});

describe("stabilizeTentative（ADR-129）", () => {
  it("雜訊偶爾掉成 null 也會採用", () => {
    expect(stabilizeTentative(["a", "a", null, "a", "a", "a", null, "a"], null)).toBe("a");
  });
  it("次數不夠或中間出現別隻都不採用", () => {
    expect(stabilizeTentative(["a", null, "a", null, "a", "a", "a", null], null)).toBeNull();
    expect(stabilizeTentative(["a", "a", "b", "a", "a", "a", "a", "a"], null)).toBeNull();
  });
  it("連續認不出來才清掉，已採用的不會被雜訊清掉", () => {
    expect(stabilizeTentative(Array(6).fill(null), "a")).toBeNull();
    expect(stabilizeTentative(["a", null, null, null], "a")).toBe("a");
  });
});

describe("canReuseMatch（ADR-129）", () => {
  const values = new Float32Array([1, -1, 0.5]);
  it("畫面和亮度都沒變才沿用", () => {
    expect(canReuseMatch({ values, contrast: 40 }, values, 42)).toBe(true);
    expect(canReuseMatch({ values, contrast: 40 }, new Float32Array([-1, 1, 0]), 40)).toBe(false);
  });
  it("卡片淡入時特徵相同但對比變高，要重新比對（秒選卡住的原因）", () => {
    expect(canReuseMatch({ values, contrast: 8 }, values, 12)).toBe(false);
    expect(canReuseMatch({ values, contrast: 0 }, values, 12)).toBe(false);
  });
});

describe("guardSlot 選完前", () => {
  const base = {
    current: "Ezreal" as string | null,
    value: "Leona" as string | null,
    tentative: false,
    persistent: false,
    blankRun: 0,
    takenElsewhere: false,
    reset: false,
  };

  it("已填的格子不因短暫認錯而改", () => {
    expect(guardSlot({ ...base, midDraft: true })).toBe("Ezreal");
  });

  it("連續認成同一隻夠久才改", () => {
    expect(guardSlot({ ...base, midDraft: true, persistent: true })).toBe("Leona");
  });

  it("空格照常填入", () => {
    expect(guardSlot({ ...base, midDraft: true, current: null })).toBe("Leona");
  });

  it("選完後的換位不用等", () => {
    expect(guardSlot({ ...base, midDraft: false })).toBe("Leona");
  });
});

describe("guardSlot", () => {
  const base = {
    current: "Ezreal" as string | null,
    value: null as string | null,
    tentative: false,
    persistent: false,
    blankRun: 3,
    takenElsewhere: false,
    reset: false,
  };

  it("卡片被擠開、短暫認不出時，不清掉已鎖定的英雄", () => {
    expect(guardSlot(base)).toBe("Ezreal");
    expect(guardSlot({ ...base, blankRun: 59 })).toBe("Ezreal");
  });

  it("一直認不出才清，誤判能自己恢復", () => {
    expect(guardSlot({ ...base, blankRun: 60 })).toBeNull();
  });

  it("不確定的結果不能蓋掉已鎖定的英雄", () => {
    expect(guardSlot({ ...base, value: "Trundle", tentative: true })).toBe("Ezreal");
  });

  it("高信心可以換（選完後換位），不確定的要連續很久", () => {
    expect(guardSlot({ ...base, value: "Leona" })).toBe("Leona");
    expect(guardSlot({ ...base, value: "Leona", tentative: true, persistent: true })).toBe("Leona");
  });

  it("新格子不採用已經鎖在別格的英雄", () => {
    expect(guardSlot({ ...base, current: null, value: "Ezreal", takenElsewhere: true })).toBeNull();
    expect(guardSlot({ ...base, current: null, value: "Ornn" })).toBe("Ornn");
  });

  it("確定是新的一局時照辨識結果走", () => {
    expect(guardSlot({ ...base, reset: true })).toBeNull();
  });
});

describe("packedConfidence 暗色原畫", () => {
  it("幾乎完全吻合時，對比度低也算確定（奧恩）", () => {
    expect(packedConfidence(0.007, 0.7, 5)).toBe("sure");
  });

  it("沒有明顯勝過第二名就不算，對比度低仍是空格", () => {
    expect(packedConfidence(0.04, 0.05, 5)).toBeNull();
    expect(packedConfidence(0.3, 0.9, 5)).toBeNull();
  });
});

describe("readTimerBar（計時條由兩端往中線縮）", () => {
  const W = 1000;
  const H = 300;
  const bluePick = { x: 0, y: 100, w: 450, h: 200 };
  const redPick = { x: 550, y: 100, w: 450, h: 200 };
  const barY = Math.round(bluePick.y - bluePick.h * 0.03);
  const frame = (x0: number, x1: number, c: [number, number, number]): Pixels => {
    const data = new Uint8ClampedArray(W * H * 4);
    for (let x = x0; x < x1; x++) {
      const i = (barY * W + x) * 4;
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
    }
    return { width: W, height: H, data };
  };
  const BLUE: [number, number, number] = [20, 90, 200];
  const RED: [number, number, number] = [210, 40, 40];

  it("讀出長度與輪到的陣營", () => {
    const blue = readTimerBar(frame(250, 750, BLUE), bluePick, redPick);
    expect(blue?.side).toBe("blue");
    expect(blue?.ratio).toBeCloseTo(0.5, 2);
    const red = readTimerBar(frame(0, 1000, RED), bluePick, redPick);
    expect(red?.side).toBe("red");
    expect(red?.ratio).toBeGreaterThan(0.99);
  });

  it("倒數尾端很短時仍讀得到，也判得出輪到誰", () => {
    const px = frame(480, 520, RED);
    expect(readTimerBar(px, bluePick, redPick)?.ratio).toBeCloseTo(0.04, 2);
    expect(detectBroadcastTurn(px, bluePick, redPick)?.side).toBe("red");
  });

  it("換位階段的青色條讀成 swap，不算藍方、也不算輪到誰（使用者 2026-11-09）", () => {
    const px = frame(100, 900, [0, 233, 250]);
    expect(readTimerBar(px, bluePick, redPick)?.side).toBe("swap");
    expect(readTimerBar(frame(100, 900, [0, 125, 224]), bluePick, redPick)?.side).toBe("blue");
    expect(detectBroadcastTurn(px, bluePick, redPick)).toBeNull();
  });

  it("淡米色的換位條也讀成 swap，紅方的條與白色不受影響（使用者 2026-11-15，ADR-473）", () => {
    const px = frame(100, 900, [250, 214, 176]);
    expect(readTimerBar(px, bluePick, redPick)?.side).toBe("swap");
    expect(detectBroadcastTurn(px, bluePick, redPick)).toBeNull();
    expect(readTimerBar(frame(100, 900, [198, 58, 38]), bluePick, redPick)?.side).toBe("red");
    expect(readTimerBar(frame(100, 900, [245, 245, 245]), bluePick, redPick)).toBeNull();
  });

  it("左右不對稱或太短的色塊不算計時條", () => {
    expect(readTimerBar(frame(300, 900, RED), bluePick, redPick)).toBeNull();
    expect(readTimerBar(frame(498, 502, RED), bluePick, redPick)).toBeNull();
  });

  it("中線沒有陣營色時讀不到", () => {
    expect(readTimerBar(frame(0, 400, BLUE), bluePick, redPick)).toBeNull();
  });
});

describe("cropForMatch", () => {
  it("裁下的範圍比對結果與整張畫面完全相同（禁用格位移、縮放都涵蓋）", () => {
    const px = frameWith("Zed", { x: 100, y: 50, s: 80 });
    for (const rect of [
      { x: 112.4, y: 40.7, w: 80, h: 80 },
      { x: 100, y: 50, w: 80, h: 80 },
      // 貼近畫面邊緣：裁切到邊界為止，越界的取樣點兩邊都略過。
      { x: 330, y: 130, w: 70, h: 70 },
      { x: 0, y: 0, w: 60, h: 60 },
    ]) {
      const full = matchSlot(px, rect, "ban", refs);
      const crop = cropForMatch(px, rect);
      expect(matchSlot(crop.px, crop.rect, "ban", refs)).toEqual(full);
    }
  });
  it("裁下的像素比整張小很多", () => {
    const px = frameWith("Zed", { x: 100, y: 50, s: 80 });
    const crop = cropForMatch(px, { x: 100, y: 50, w: 80, h: 80 });
    expect(crop.px.width).toBe(128);
    expect(crop.px.data.length).toBeLessThan(px.data.length / 2);
  });
});

describe("swapAssign（使用者 2026-11-09：最後一手選完馬上換位）", () => {
  const none = new Set<string>();
  it("最後一手還沒採用就換位：整方一次更新，新英雄與換過去的都到位", () => {
    expect(swapAssign(["A", "B", "Y", "D", null], [null, null, "X", null, "Y"], none, 1)).toEqual([
      "A",
      "B",
      "X",
      "D",
      "Y",
    ]);
  });
  it("選完後兩格對調", () => {
    expect(swapAssign(["A", "B", "C", "D", "E"], ["B", "A", null, null, null], none, 0)).toEqual([
      "B",
      "A",
      "C",
      "D",
      "E",
    ]);
  });
  it("只認到一半的換位（會重複或少一隻）不採用", () => {
    expect(
      swapAssign(["A", "B", "C", "D", "E"], ["B", null, null, null, null], none, 0),
    ).toBeNull();
  });
  it("沒有英雄換位置、或撞到其他格、或多出不該有的新英雄，都不採用", () => {
    expect(
      swapAssign(["A", "B", "C", "D", "E"], ["A", null, null, null, null], none, 0),
    ).toBeNull();
    expect(
      swapAssign(["A", "B", "Y", "D", null], [null, null, "X", null, "Y"], new Set(["X"]), 1),
    ).toBeNull();
    expect(
      swapAssign(["A", "B", "Y", "D", null], [null, null, "X", null, "Y"], none, 0),
    ).toBeNull();
  });
});
