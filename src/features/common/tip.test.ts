import { describe, expect, it } from "vitest";
import { fitInView, tipLines } from "@/features/common/tip";
describe("tipLines", () => {
  it("句尾括號另起一行，括號內不斷行", () => {
    expect(tipLines("先手：Blue（點擊換邊；有些賽事先手與選邊分開決定）")).toEqual([
      "先手：Blue",
      "（點擊換邊；有些賽事先手與選邊分開決定）",
    ]);
    expect(tipLines("Pro：職業賽 20 步順序（點擊切換為自由排列）。下一句")).toEqual([
      "Pro：職業賽 20 步順序",
      "（點擊切換為自由排列）。",
      "下一句",
    ]);
  });
  it("句中括號不換行", () => {
    expect(tipLines("左欄為上季（2026 Summer）實際上場最多的選手")).toEqual([
      "左欄為上季（2026 Summer）實際上場最多的選手",
    ]);
  });
  it("原本的斷行規則不變", () => {
    expect(tipLines("第一句。第二句；第三 · 第四\n第五")).toEqual([
      "第一句。",
      "第二句",
      "第三",
      "第四",
      "第五",
    ]);
  });
});

describe("fitInView", () => {
  const view = { width: 1000, height: 800 };
  const size = { width: 300, height: 100 };
  it("畫面內且不貼邊時不移動", () => {
    expect(fitInView({ left: 200, top: 200, ...size }, view)).toEqual({ x: 0, y: 0 });
  });
  it("超出右側時往中間推，留邊距", () => {
    expect(fitInView({ left: 900, top: 200, ...size }, view)).toEqual({ x: -216, y: 0 });
  });
  it("超出左側與上方時推回來", () => {
    expect(fitInView({ left: -50, top: 4, ...size }, view)).toEqual({ x: 66, y: 12 });
  });
  it("超出下方時往上推", () => {
    expect(fitInView({ left: 200, top: 780, ...size }, view)).toEqual({ x: 0, y: -96 });
  });
  it("比可用空間寬時對齊左邊距", () => {
    expect(fitInView({ left: 500, top: 200, width: 2000, height: 100 }, view).x).toBe(-484);
  });
});

describe("懸停數字：加減分", () => {
  it("分數語境帶正負號的是加減分，加分綠、扣分紅", async () => {
    const { tipNumberTone } = await import("./highlight-numbers");
    expect(tipNumberTone("+8", "成就加分 ")).toBe("win");
    expect(tipNumberTone("-3", "成就加分 ")).toBe("loss");
    expect(tipNumberTone("8", "生涯成就 ")).toBe("loss");
  });
});
