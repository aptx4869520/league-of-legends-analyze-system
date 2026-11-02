/**
 * BP 規則（AI_ANALYSIS §3）。規則以設定描述，不寫死在 UI；
 * 規則改版時新增一筆新 id，不修改舊規則，讓歷史對局依當時規則重播。
 */
export type DraftSide = "blue" | "red";
export type DraftType = "ban" | "pick";

export interface DraftStep {
  side: DraftSide;
  type: DraftType;
}

export interface Ruleset {
  id: string;
  name: string;
  description: string;
  steps: readonly DraftStep[];
  /** 同一系列賽中，先前對局選過的英雄不可再選（雙方皆適用）。 */
  fearless: boolean;
}

const b = (type: DraftType): DraftStep => ({ side: "blue", type });
const r = (type: DraftType): DraftStep => ({ side: "red", type });

/** 職業賽標準順序：禁 3–3、選 1-2-2-1、禁 2–2、選 1-2-1。 */
const PRO_STEPS: DraftStep[] = [
  b("ban"),
  r("ban"),
  b("ban"),
  r("ban"),
  b("ban"),
  r("ban"),
  b("pick"),
  r("pick"),
  r("pick"),
  b("pick"),
  b("pick"),
  r("pick"),
  r("ban"),
  b("ban"),
  r("ban"),
  b("ban"),
  r("pick"),
  b("pick"),
  b("pick"),
  r("pick"),
];

export const RULESETS: readonly Ruleset[] = [
  {
    id: "standard-v1",
    name: "標準",
    description: "職業賽標準禁選順序（20 步）",
    steps: PRO_STEPS,
    fearless: false,
  },
  {
    id: "fearless-v1",
    name: "Fearless",
    description: "標準順序；同系列賽先前對局選過的英雄不可再選",
    steps: PRO_STEPS,
    fearless: true,
  },
];

export const DEFAULT_RULESET_ID = "standard-v1";

export function getRuleset(id: string): Ruleset | null {
  return RULESETS.find((r) => r.id === id) ?? null;
}

export interface DraftEntry {
  seq: number;
  side: DraftSide;
  type: DraftType;
  /** null＝該次禁用略過。 */
  championId: string | null;
}

export type DraftCheck = { ok: true; step: DraftStep; seq: number } | { ok: false; error: string };

/** 檢查下一步是否合法（AC：沙盤每一步驗證合法性並說明原因）。 */
export function checkNextAction(
  ruleset: Ruleset,
  entries: readonly DraftEntry[],
  championId: string | null,
  lockedByFearless: ReadonlySet<string>,
): DraftCheck {
  const seq = entries.length + 1;
  const step = ruleset.steps[seq - 1];
  if (!step) return { ok: false, error: "BP 已完成" };
  if (championId === null) {
    return step.type === "ban" ? { ok: true, step, seq } : { ok: false, error: "選角不可略過" };
  }
  if (entries.some((e) => e.championId === championId))
    return { ok: false, error: "此英雄已被禁用或選走" };
  if (step.type === "pick" && ruleset.fearless && lockedByFearless.has(championId)) {
    return { ok: false, error: "Fearless：本系列賽先前對局已選過此英雄" };
  }
  return { ok: true, step, seq };
}

export function nextStep(
  ruleset: Ruleset,
  entries: readonly DraftEntry[],
): (DraftStep & { seq: number }) | null {
  const step = ruleset.steps[entries.length];
  return step ? { ...step, seq: entries.length + 1 } : null;
}

export function stepLabel(step: DraftStep, sideName: (s: DraftSide) => string): string {
  return `${sideName(step.side)} ${step.type === "ban" ? "禁用" : "選角"}`;
}
