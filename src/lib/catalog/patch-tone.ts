/**
 * 改版數值的加強／削弱判斷（UI_DESIGN 原則 29）：前後文字各取所有數字的平均比較。
 * 冷卻、消耗、價格類變大算削弱，其他數值變大算加強；比不出來（沒有數字、數字個數不同、相等）回傳 neutral。
 */
export type PatchTone = "buff" | "nerf" | "neutral";

const COST_LIKE = /冷卻|消耗|價格|費用|花費|成本|cooldown|cost/i;

const numbers = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

export function patchTone(label: string | null, before: string | null, after: string): PatchTone {
  if (!before) return "neutral";
  const a = numbers(before);
  const b = numbers(after);
  if (a.length === 0 || a.length !== b.length) return "neutral";
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const diff = avg(b) - avg(a);
  if (diff === 0) return "neutral";
  const upIsBuff = !COST_LIKE.test(label ?? "");
  return diff > 0 === upIsBuff ? "buff" : "nerf";
}

export type PatchVerdict = "buff" | "nerf" | "adjust" | "rework";

/** 分類順序與名稱（改版頁的分類列）。 */
export const PATCH_VERDICTS: ReadonlyArray<{ key: PatchVerdict; label: string }> = [
  { key: "buff", label: "Buff" },
  { key: "nerf", label: "Nerf" },
  { key: "adjust", label: "Adjust" },
  { key: "rework", label: "Rework" },
];

/** 改動條數達到此數量視為大幅改動（例如 26.15 貝爾薇斯 42 條、26.22 梅爾 23 條）。 */
const REWORK_CHANGES = 20;

/**
 * 整體分類：設計說明提到「重製」或改動條數很多 → 重製；只有加強 → 加強；只有削弱 → 削弱；其他 → 調整。
 */
export function patchVerdict(entity: {
  summary: string | null;
  groups: ReadonlyArray<{
    changes: ReadonlyArray<{ label: string | null; before: string | null; after: string }>;
  }>;
}): PatchVerdict {
  const changes = entity.groups.flatMap((g) => g.changes);
  if (/重製/.test(entity.summary ?? "") || changes.length >= REWORK_CHANGES) return "rework";
  const tones = changes.map((c) => patchTone(c.label, c.before, c.after));
  const buffs = tones.includes("buff");
  const nerfs = tones.includes("nerf");
  return buffs && !nerfs ? "buff" : nerfs && !buffs ? "nerf" : "adjust";
}
