import { describe, expect, it } from "vitest";
import {
  hitRateTone,
  metricKind,
  scoreText,
  scoreTone,
  scoreValue,
  midpointTone,
  percentileIn,
  outlierMidpointTone,
  outlierPercentileTone,
  scoreRingTone,
  usageTone,
} from "./metric-tone";

describe("scoreTone", () => {
  it("50% 附近白色，往上綠、往下紅", () => {
    expect(scoreTone(96)).toContain("text-win");
    expect(scoreTone(70)).toContain("text-win/75");
    expect(scoreTone(50)).toBe("text-foreground");
    expect(scoreTone(30)).toContain("text-loss/75");
    expect(scoreTone(9)).toContain("font-semibold");
    expect(scoreTone(null)).toBe("text-muted");
  });

  it("邊界值歸在較高的一級", () => {
    expect(scoreTone(80)).toContain("font-semibold");
    expect(scoreTone(60)).toContain("text-win/75");
    expect(scoreTone(40)).toBe("text-foreground");
    expect(scoreTone(20)).toContain("text-loss/75");
  });
});

describe("scoreValue", () => {
  it("畫面上不帶 %", () => {
    expect(scoreValue(81.4)).toBe("81");
    expect(scoreValue(61.44, 1)).toBe("61.4");
    expect(scoreValue(null)).toBe("–");
  });
});

describe("scoreText", () => {
  it("是百分位所以帶 %，沒有資料顯示 –", () => {
    expect(scoreText(81.4)).toBe("81%");
    expect(scoreText(61.44, 1)).toBe("61.4%");
    expect(scoreText(null)).toBe("–");
  });
});

describe("hitRateTone", () => {
  it("只有夠高才上色", () => {
    expect(hitRateTone(0.6)).toBe("text-win");
    expect(hitRateTone(0.2)).toBe("text-foreground");
    expect(hitRateTone(null)).toBe("text-muted");
  });
});

describe("metricKind", () => {
  it("依緊鄰的標籤分類", () => {
    expect(metricKind("KC 勝率 ", "62%")).toBe("rate");
    expect(metricKind("Yike 的李星：Score ", "81%")).toBe("score");
    expect(metricKind("，高於歷史 ", "81%")).toBe("score");
    expect(metricKind("KC 禁用 ", "60%")).toBe("hit");
  });

  it("分數、Rating、成就也算分數；年份與滿分不算", () => {
    expect(metricKind("國際分數 ", "72.3")).toBe("score");
    expect(metricKind("2023 Rating ", "90.2")).toBe("score");
    expect(metricKind("生涯成就 ", "39")).toBe("score");
    expect(metricKind("選手評分（", "2025")).toBe("neutral");
    expect(metricKind("生涯成就 39／", "100")).toBe("neutral");
  });

  it("緊接聯賽／國際的小數是分項分數，計數不算", () => {
    expect(metricKind("教練評分 93.8（聯賽 ", "95.0")).toBe("score");
    expect(metricKind("95.0、國際 ", "81.8")).toBe("score");
    expect(metricKind("執教期間國際 ", "2")).toBe("neutral");
  });

  it("成就加分是加分，不是 0～100 的分數", () => {
    expect(metricKind("選手評分 80.1，成就加分 ", "+2.0")).toBe("bonus");
    expect(metricKind("80.1 ＋ 成就 ", "3.2")).toBe("bonus");
    expect(metricKind("、成就合計 ", "22.3")).toBe("bonus");
    expect(metricKind("生涯成就 ", "39")).toBe("score");
  });

  it("局數等沒有標籤的是中性", () => {
    expect(metricKind("近半年 ", "11")).toBe("neutral");
    expect(metricKind("勝率的說明，共 ", "12")).toBe("neutral");
  });
});

describe("表格顏色分級", () => {
  it("percentileIn：最低 0、最高 1，相同的值取中間，只有一個對象視為中間", () => {
    const peers = [1, 2, 3, 4, 5];
    expect(percentileIn(1, peers)).toBe(0);
    expect(percentileIn(5, peers)).toBe(1);
    expect(percentileIn(3, peers)).toBe(0.5);
    expect(percentileIn(2, [2, 2, 2])).toBe(0.5);
    expect(percentileIn(9, [9])).toBe(0.5);
  });

  it("outlierPercentileTone：只標兩端，中間白色", () => {
    expect(outlierPercentileTone(0.95)).toBe("text-win");
    expect(outlierPercentileTone(0.8)).toBe("");
    expect(outlierPercentileTone(0.5)).toBe("");
    expect(outlierPercentileTone(0.2)).toBe("");
    expect(outlierPercentileTone(0.05)).toBe("text-loss");
  });

  it("outlierMidpointTone：離中間值夠遠才上色", () => {
    expect(outlierMidpointTone(0.55, 0.5, 0.08)).toBe("");
    expect(outlierMidpointTone(0.58, 0.5, 0.08)).toBe("text-win");
    expect(outlierMidpointTone(-100, 0, 300)).toBe("");
    expect(outlierMidpointTone(-300, 0, 300)).toBe("text-loss");
  });

  it("midpointTone：以中間值分雙色，離得夠遠才加粗", () => {
    expect(midpointTone(0.5, 0.5, 0.06)).toBe("");
    expect(midpointTone(0.52, 0.5, 0.06)).toBe("text-win/75");
    expect(midpointTone(0.57, 0.5, 0.06)).toContain("font-semibold");
    expect(midpointTone(0.45, 0.5, 0.06)).toBe("text-loss/75");
  });

  it("usageTone：只用明暗，不帶顏色", () => {
    expect(usageTone(0.95)).toContain("text-foreground");
    expect(usageTone(0.5)).toBe("text-foreground/80");
    expect(usageTone(0.1)).toBe("text-muted");
  });
});

describe("scoreRingTone", () => {
  it("單一黃色由亮到暗，低分變灰，不用紅綠", () => {
    expect(scoreRingTone(95)).toContain("text-kw-gold font-semibold");
    expect(scoreRingTone(70)).toBe("text-kw-gold/75");
    expect(scoreRingTone(50)).toBe("text-kw-gold/50");
    expect(scoreRingTone(10)).toBe("text-muted");
    for (const s of [0, 20, 40, 60, 80, 100]) {
      expect(scoreRingTone(s)).not.toContain("loss");
      expect(scoreRingTone(s)).not.toContain("win");
    }
  });
});
