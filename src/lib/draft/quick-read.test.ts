import { describe, expect, it } from "vitest";
import { masteryTag, readLane, summarizeLanes } from "./quick-read";

describe("readLane", () => {
  it("依 Score 差分級，邊界算高的那級", () => {
    expect(readLane(60, 55)).toMatchObject({ leader: "even", label: "Even" });
    expect(readLane(70, 60)).toMatchObject({ leader: "blue", gap: 10, label: "Edge" });
    expect(readLane(40, 70)).toMatchObject({ leader: "red", gap: 30, label: "Strong" });
  });

  it("少一邊不判斷", () => {
    expect(readLane(null, 50)).toBeNull();
    expect(readLane(50, null)).toBeNull();
  });
});

describe("masteryTag", () => {
  it("Signature 要是他用最多的英雄，而且 8 局以上、勝率 60% 以上", () => {
    expect(masteryTag(10, 6, true)).toBe("Signature");
    expect(masteryTag(10, 5, true)).toBe("Main");
    expect(masteryTag(10, 8, false)).toBe("Main");
  });

  it("Main 可以有很多隻，8 局以上、勝率 50% 以上", () => {
    expect(masteryTag(8, 4, false)).toBe("Main");
    expect(masteryTag(8, 3, false)).toBeNull();
    expect(masteryTag(7, 7, true)).toBeNull();
  });

  it("Main 也不能低於選手自己的平均勝率", () => {
    expect(masteryTag(10, 6, false, 0.7)).toBeNull();
    expect(masteryTag(10, 7, false, 0.7)).toBe("Main");
    expect(masteryTag(10, 5, false, 0.4)).toBe("Main");
    expect(masteryTag(10, 4, false, 0.3)).toBeNull();
  });

  it("最多用過 1 局是 Rare", () => {
    expect(masteryTag(1, 1, true)).toBe("Rare");
    expect(masteryTag(0, 0, false)).toBe("Rare");
    expect(masteryTag(2, 0, false)).toBeNull();
  });
});

describe("summarizeLanes", () => {
  it("統計各方領先路數與最大優勢，均勢不算最大優勢", () => {
    const s = summarizeLanes([
      { role: "top", read: readLane(90, 50) },
      { role: "jungle", read: readLane(40, 60) },
      { role: "mid", read: readLane(50, 52) },
      { role: "bot", read: null },
    ]);
    expect(s).toMatchObject({ blue: 1, red: 1, even: 1 });
    expect(s.biggest?.role).toBe("top");
  });

  it("都均勢或沒資料時沒有最大優勢", () => {
    expect(summarizeLanes([{ role: "top", read: readLane(50, 50) }]).biggest).toBeNull();
    expect(summarizeLanes([]).biggest).toBeNull();
  });
});
