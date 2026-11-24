/**
 * 召喚師技能說明的數值代入（使用者 2026-11-04：卡片要寫出治療多少、虛弱多少％）。
 * Data Dragon 的 tooltip 只有 `{{ totalheal }}`、`{{ movespeed*100 }}` 這類變數；
 * 數值取自 CommunityDragon 解出的遊戲資料（DataValues 與 mSpellCalculations），在這裡換成文字。純函式。
 */

/** 遊戲資料的一個技能：固定數值，或依英雄等級變化的計算式。 */
export interface SpellBinValues {
  dataValues: Record<string, number>;
  calculations: Record<string, SpellCalculation>;
}

export type SpellCalculation =
  | { kind: "interpolate"; start: number; end: number; percent: boolean }
  | {
      kind: "breakpoints";
      level1: number;
      perLevel: number;
      breakpoints: Array<{ level: number; perLevel: number }>;
      percent: boolean;
    };

const MAX_LEVEL = 18;

/** 依等級斷點計算 1 級與 18 級的值（斷點等級起每級加成改變）。 */
function breakpointRange(c: Extract<SpellCalculation, { kind: "breakpoints" }>): [number, number] {
  let v = c.level1;
  let per = c.perLevel;
  for (let lv = 2; lv <= MAX_LEVEL; lv++) {
    const bp = c.breakpoints.find((b) => b.level === lv);
    if (bp) per = bp.perLevel;
    v += per;
  }
  return [c.level1, v];
}

const fmt = (n: number) => String(Math.round(n * 10) / 10);

/**
 * 計算式在 1–18 級的逐級數值（召喚師技能頁「隨等級變化」）：interpolate 為 1 級到 18 級線性內插，
 * breakpoints 為 1 級起每級加 perLevel、到斷點等級改用新的每級加成。百分比計算式回傳原始比例（0.24＝24%）。
 */
export function levelValues(calc: SpellCalculation): number[] {
  if (calc.kind === "interpolate")
    return Array.from(
      { length: MAX_LEVEL },
      (_, i) => calc.start + ((calc.end - calc.start) * i) / (MAX_LEVEL - 1),
    );
  const out = [calc.level1];
  let per = calc.perLevel;
  for (let lv = 2; lv <= MAX_LEVEL; lv++) {
    const bp = calc.breakpoints.find((b) => b.level === lv);
    if (bp) per = bp.perLevel;
    out.push(out[out.length - 1] + per);
  }
  return out;
}

/** 把一個變數（可帶 `*100` 之類的倍數）換成文字；找不到時回傳 null。 */
export function resolveSpellVar(expr: string, values: SpellBinValues): string | null {
  const m = expr.trim().match(/^([A-Za-z0-9_]+)\s*(?:\*\s*([\d.]+))?$/);
  if (!m) return null;
  const key = m[1].toLowerCase();
  const factor = m[2] ? Number(m[2]) : 1;
  const dv = Object.entries(values.dataValues).find(([k]) => k.toLowerCase() === key)?.[1];
  if (dv !== undefined) return fmt(dv * factor);
  const calc = Object.entries(values.calculations).find(([k]) => k.toLowerCase() === key)?.[1];
  if (!calc) return null;
  const [lo, hi] = calc.kind === "interpolate" ? [calc.start, calc.end] : breakpointRange(calc);
  // 計算式標示為百分比時，以 % 顯示（說明裡沒有 *100）。
  const scale = calc.percent ? 100 * factor : factor;
  const unit = calc.percent ? "%" : "";
  return lo === hi ? `${fmt(lo * scale)}${unit}` : `${fmt(lo * scale)}–${fmt(hi * scale)}${unit}`;
}

/** 代入 tooltip 的所有 `{{ … }}`；有任何變數找不到時回傳 null（呼叫端改用不含數字的 description）。 */
export function resolveSpellTooltip(tooltip: string, values: SpellBinValues): string | null {
  let missing = false;
  const out = tooltip.replace(/\{\{([^}]+)\}\}/g, (_, expr: string) => {
    const v = resolveSpellVar(expr, values);
    if (v === null) missing = true;
    return v ?? "";
  });
  return missing ? null : out;
}

/** CommunityDragon `shared.cdtb.bin.json` 的單一技能 → 數值表；格式不符時回傳 null。 */
export function parseSpellBin(entry: unknown): SpellBinValues | null {
  const spell = (entry as { mSpell?: Record<string, unknown> } | null)?.mSpell;
  if (!spell) return null;
  const dataValues: Record<string, number> = {};
  for (const dv of (spell.DataValues as Array<{ name: string; values?: number[] }>) ?? []) {
    if (typeof dv.values?.[0] === "number") dataValues[dv.name] = dv.values[0];
  }
  const calculations: Record<string, SpellCalculation> = {};
  const raw = (spell.mSpellCalculations as Record<string, Record<string, unknown>>) ?? {};
  for (const [name, c] of Object.entries(raw)) {
    const parts = c.mFormulaParts as Array<Record<string, unknown>> | undefined;
    if (!parts || parts.length !== 1) continue;
    const p = parts[0];
    const percent = c.mDisplayAsPercent === true;
    if (p.__type === "ByCharLevelInterpolationCalculationPart")
      calculations[name] = {
        kind: "interpolate",
        start: Number(p.mStartValue ?? 0),
        end: Number(p.mEndValue ?? 0),
        percent,
      };
    else if (p.__type === "ByCharLevelBreakpointsCalculationPart")
      calculations[name] = {
        kind: "breakpoints",
        level1: Number(p.mLevel1Value ?? 0),
        perLevel: Number(p.mInitialBonusPerLevel ?? 0),
        breakpoints: ((p.mBreakpoints as Array<Record<string, unknown>>) ?? []).map((b) => ({
          level: Number(b.mLevel),
          perLevel: Number(b.mBonusPerLevelAtAndAfter ?? 0),
        })),
        percent,
      };
  }
  return { dataValues, calculations };
}
