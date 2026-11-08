import { describe, expect, it } from "vitest";
import { parseSpellBin, resolveSpellTooltip } from "./spell-tooltip";

// 取自 CommunityDragon 16.21 shared.cdtb.bin.json（只留用到的欄位）。
const HEAL = parseSpellBin({
  mSpell: {
    DataValues: [
      { name: "MoveSpeed", values: [0.30000001192092896] },
      { name: "MoveSpeedDuration", values: [1] },
    ],
    mSpellCalculations: {
      TotalHeal: {
        mFormulaParts: [
          { mStartValue: 80, mEndValue: 318, __type: "ByCharLevelInterpolationCalculationPart" },
        ],
      },
    },
  },
})!;
const IGNITE = parseSpellBin({
  mSpell: {
    DataValues: [{ name: "GrievousAmount", values: [0.4000000059604645] }],
    mSpellCalculations: {
      TooltipTrueDamageCalculation: {
        mFormulaParts: [
          {
            mLevel1Value: 70,
            mInitialBonusPerLevel: 20,
            mBreakpoints: [{ mLevel: 6, mBonusPerLevelAtAndAfter: 25 }],
            __type: "ByCharLevelBreakpointsCalculationPart",
          },
        ],
      },
    },
  },
})!;
const GHOST = parseSpellBin({
  mSpell: {
    mSpellCalculations: {
      MoveSpeedMod: {
        mDisplayAsPercent: true,
        mFormulaParts: [
          { mStartValue: 0.24, mEndValue: 0.48, __type: "ByCharLevelInterpolationCalculationPart" },
        ],
      },
    },
  },
})!;

describe("resolveSpellTooltip", () => {
  it("fills data values, multipliers and level ranges", () => {
    expect(
      resolveSpellTooltip(
        "回復<healing>{{ totalheal }}生命</healing>並提升<speed>{{ movespeed*100 }}%跑速</speed>，持續{{ movespeedduration }}秒。",
        HEAL,
      ),
    ).toBe("回復<healing>80–318生命</healing>並提升<speed>30%跑速</speed>，持續1秒。");
  });

  it("computes level breakpoints and percent calculations", () => {
    expect(resolveSpellTooltip("{{ tooltiptruedamagecalculation }}真實傷害", IGNITE)).toBe(
      "70–475真實傷害",
    );
    expect(resolveSpellTooltip("{{ grievousamount*100 }}%重創", IGNITE)).toBe("40%重創");
    expect(resolveSpellTooltip("增加{{ movespeedmod }}跑速", GHOST)).toBe("增加24–48%跑速");
  });

  it("returns null when a variable is unknown", () => {
    expect(resolveSpellTooltip("{{ nope }}", HEAL)).toBeNull();
  });
});
