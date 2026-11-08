import { describe, expect, it } from "vitest";
import { dropUnresolvedZeros, parseItemText } from "./item-text";

describe("parseItemText", () => {
  it("splits stats, titled effects and toned runs from Data Dragon markup", () => {
    const text = parseItemText(
      "<mainText><stats><attention>55</attention> 物理攻擊<br><attention>10</attention> 技能加速</stats><br><br>" +
        "<passive>劈砍</passive><br>普攻造成<physicalDamage>物理傷害</physicalDamage>。<br><br>" +
        "<active>主動─消耗：</active>回復<healing>4生命</healing>與<scaleMana>4最大魔力</scaleMana>。</mainText>",
    );
    expect(text.stats).toEqual(["55 物理攻擊", "10 技能加速"]);
    expect(text.effects).toEqual([
      {
        kind: "passive",
        title: "劈砍",
        lines: [
          [
            { text: "普攻造成", tone: null },
            { text: "物理傷害", tone: "physical" },
            { text: "。", tone: null },
          ],
        ],
      },
      {
        kind: "active",
        title: "主動─消耗",
        lines: [
          [
            { text: "回復", tone: null },
            { text: "4生命", tone: "heal" },
            { text: "與", tone: null },
            { text: "4最大魔力", tone: "mana" },
            { text: "。", tone: null },
          ],
        ],
      },
    ]);
  });

  it("starts a new effect at a title even without a blank line", () => {
    const text = parseItemText(
      "<mainText><stats></stats><br><br><passive>劈砍</passive><br>普攻造成傷害。<br>" +
        "<active>異端劈砍</active><br>對周圍造成<physicalDamage>物理傷害</physicalDamage>。</mainText>",
    );
    expect(text.effects.map((e) => [e.kind, e.title])).toEqual([
      ["passive", "劈砍"],
      ["active", "異端劈砍"],
    ]);
  });

  it("keeps inline emphasis untitled and separates flavor text", () => {
    const text = parseItemText(
      "<mainText><stats></stats><br><br>對野怪 <passive>7%</passive> 全能吸血<br><br>" +
        "<flavorText>好吃的飼料。<br>保育普羅。</flavorText></mainText>",
    );
    expect(text.stats).toEqual([]);
    expect(text.effects[0].kind).toBeNull();
    expect(text.effects[0].lines[0]).toEqual([
      { text: "對野怪 ", tone: null },
      { text: "7%", tone: "title" },
      { text: " 全能吸血", tone: null },
    ]);
    expect(text.flavor).toBe("好吃的飼料。 保育普羅。");
  });

  it("still parses legacy plain text", () => {
    expect(
      parseItemText("45 物理攻擊\n40% 攻擊速度\n\n打倒它\n每三下普攻額外造成物理傷害。"),
    ).toEqual({
      stats: ["45 物理攻擊", "40% 攻擊速度"],
      effects: [
        {
          kind: null,
          title: "打倒它",
          lines: [[{ text: "每三下普攻額外造成物理傷害。", tone: null }]],
        },
      ],
      flavor: "",
    });
  });
});

describe("dropUnresolvedZeros", () => {
  it("removes unresolved 0 values but keeps real numbers", () => {
    expect(dropUnresolvedZeros("0 魔法傷害")).toBe("魔法傷害");
    expect(dropUnresolvedZeros("增加0%治療量")).toBe("增加治療量");
    expect(dropUnresolvedZeros("10 秒，0.5 倍，100 金")).toBe("10 秒，0.5 倍，100 金");
  });
});
