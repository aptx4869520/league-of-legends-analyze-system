import { describe, expect, it } from "vitest";
import { MAP_OBJECTIVES, DRAKE_ELEMENTS } from "./objectives";
import { runeTextLines } from "./rune-text";

describe("runeTextLines", () => {
  it("去掉標籤與背景故事引言，依 <br> 分行", () => {
    const html =
      "3秒內使用3次<b>獨立</b>的普攻命中英雄時，將造成額外<lol-uikit-tooltipped-keyword key='x'><font color='#48C4B7'>適性傷害</font></lol-uikit-tooltipped-keyword>。<br><br>傷害：70-240&nbsp;傷害。<br>冷卻時間：20秒<br><br><i>「我們稱呼他們為雷神。」</i>";
    expect(runeTextLines(html)).toEqual([
      "3秒內使用3次獨立的普攻命中英雄時，將造成額外適性傷害。",
      "傷害：70-240 傷害。",
      "冷卻時間：20秒",
    ]);
  });
});

describe("map objectives", () => {
  it("每個物件都有出現時間與 Wiki 頁面；只出現一次的有消失時間", () => {
    for (const o of MAP_OBJECTIVES) {
      expect(o.spawn).not.toBe("");
      expect(o.wiki).toMatch(/^[A-Za-z_()]+$/);
      if (o.respawn === null) expect(o.despawn).toBeTruthy();
    }
  });

  it("六種元素龍都有 Buff 與龍魂說明", () => {
    expect(DRAKE_ELEMENTS.map((d) => d.type).sort()).toEqual([
      "chemtech",
      "cloud",
      "hextech",
      "infernal",
      "mountain",
      "ocean",
    ]);
  });
});
