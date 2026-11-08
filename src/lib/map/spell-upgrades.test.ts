import { describe, expect, it } from "vitest";
import { levelValues } from "@/lib/catalog/spell-tooltip";
import { petPassive, spellScaling, spellUpgrades } from "./spell-upgrades";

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
        SecondPVPDamage: 60,
        SmiteSlowAmount: 0.2,
        SmiteSlowDuration: 2,
      },
      calculations: {},
    });
    expect(smite.map((u) => u.name)).toEqual(["能量釋放重擊", "原始本能重擊"]);
    expect(smite[0].text).toContain("1000");
    expect(smite[1].text).toContain("1400");
    expect(smite[1].variants).toHaveLength(3);
    // 兩階對英雄的傷害分開代入。
    expect(smite[0].text).toContain("造成 40 真實傷害");
    expect(smite[1].text).toContain("造成 60 真實傷害");
    // 沒給寵物數值時只有名稱，沒有被動說明。
    expect(smite[1].variants!.every((v) => v.text === undefined && v.detail === undefined)).toBe(
      true,
    );
    expect(spellUpgrades("SummonerSmite", { dataValues: {}, calculations: {} })).toEqual([]);
    expect(spellUpgrades("SummonerHeal", undefined)).toEqual([]);
  });
});

describe("原始本能重擊的寵物被動", () => {
  const pets = {
    "1101": {
      dataValues: {
        AvatarMaxStacks: 100,
        AvatarSlowAmount: 0.3,
        AvatarSlowDuration: 3,
        AvatarBurnDuration: 4,
        AvatarMaxHPBurnTotal: 0.05,
      },
      calculations: {},
    },
    "1102": {
      dataValues: { AvatarCampMoveSpeed: 0.3, CampMSDuration: 1.5, AvatarEnhancedCampMS: 0.45 },
      calculations: {},
    },
    "1103": {
      dataValues: { AvatarDamageCD: 10 },
      calculations: {
        MaxShield: {
          kind: "breakpoints" as const,
          level1: 200,
          perLevel: 0,
          breakpoints: [{ level: 11, perLevel: 20 }],
          percent: false,
        },
      },
    },
  };
  it("三種寵物的被動都從遊戲數值代入", () => {
    expect(petPassive("1101", pets)?.text).toContain("緩速 30%");
    expect(petPassive("1101", pets)?.detail).toContain("5% 最大生命");
    expect(petPassive("1102", pets)?.text).toContain("提升至 45%");
    // 護盾 200，11 級起每級 +20：18 級 360。
    expect(petPassive("1103", pets)?.text).toContain("200–360 永久護盾（依等級）");
    expect(petPassive("1103", pets)?.detail).toContain("200–360 生命（依等級）的永久護盾");
  });
  it("缺數值時不顯示", () => {
    expect(petPassive("1102", { "1102": { dataValues: {}, calculations: {} } })).toBeUndefined();
    expect(petPassive("1101", null)).toBeUndefined();
  });
});
