import { describe, expect, it } from "vitest";
import { levelValues } from "@/lib/catalog/spell-tooltip";
import { spellScaling, spellUpgrades } from "./spell-upgrades";

describe("summoner spell upgrades", () => {
  it("逐級數值：內插 1→18 級線性，斷點等級起改用新的每級加成", () => {
    const heal = levelValues({ kind: "interpolate", start: 80, end: 318, percent: false });
    expect(heal).toHaveLength(18);
    expect(heal[0]).toBe(80);
    expect(heal[17]).toBe(318);
    const ignite = levelValues({
      kind: "breakpoints",
      level1: 70,
      perLevel: 20,
      breakpoints: [{ level: 6, perLevel: 25 }],
      percent: false,
    });
    // 2–5 級每級 +20，6 級起每級 +25。
    expect(ignite.slice(0, 6)).toEqual([70, 90, 110, 130, 150, 175]);
    expect(ignite[17]).toBe(475);
  });

  it("只列有名稱的計算式，固定值不畫長條", () => {
    const sc = spellScaling({
      dataValues: {},
      calculations: {
        TotalHeal: { kind: "interpolate", start: 80, end: 318, percent: false },
        PetHPS: { kind: "breakpoints", level1: 6, perLevel: 0, breakpoints: [], percent: false },
      },
    });
    expect(sc.map((s) => s.label)).toEqual(["治療量"]);
  });

  it("重擊兩階升級的數字從遊戲數值代入，缺值時不顯示", () => {
    const smite = spellUpgrades("SummonerSmite", {
      dataValues: {
        SmiteUpgradedDamage: 1000,
        Smite2ndUpgradedDamage: 1400,
        FirstPVPDamage: 40,
        SmiteSlowAmount: 0.2,
        SmiteSlowDuration: 2,
      },
      calculations: {},
    });
    expect(smite.map((u) => u.name)).toEqual(["能量釋放重擊", "原始本能重擊"]);
    expect(smite[0].text).toContain("1000");
    expect(smite[1].text).toContain("1400");
    expect(smite[1].variants).toHaveLength(3);
    expect(spellUpgrades("SummonerSmite", { dataValues: {}, calculations: {} })).toEqual([]);
    expect(spellUpgrades("SummonerHeal", undefined)).toEqual([]);
  });
});
