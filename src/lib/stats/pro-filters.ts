/**
 * 英雄 Pro Stats 與 Matchups 的篩選（使用者 2026-11-07，ADR-153）：全部放在網址，可分享、可重新整理。
 * 賽事（comp）與賽季（year）沿用既有參數，這裡處理其餘條件；不合法的值當作沒有設定。
 */
export const PRO_ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
export type ProRole = (typeof PRO_ROLES)[number];

/** 職業圈慣用的路線名稱（UI_DESIGN §1 第 41 條）。 */
export const PRO_ROLE_LABELS: Record<ProRole, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export interface ProFilters {
  stage: string | null;
  patch: string | null;
  role: ProRole | null;
  from: string | null;
  to: string | null;
  min: number | null;
  champion: string | null;
  player: string | null;
}

export const NO_PRO_FILTERS: ProFilters = {
  stage: null,
  patch: null,
  role: null,
  from: null,
  to: null,
  min: null,
  champion: null,
  player: null,
};

const text = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null;
const date = (v: unknown): string | null => {
  const s = text(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
};

export function parseProFilters(sp: Record<string, unknown>): ProFilters {
  const patch = text(sp.patch);
  const role = text(sp.role);
  const min = Number(text(sp.min));
  return {
    stage: text(sp.stage),
    patch: patch && /^\d+\.\d+$/.test(patch) ? patch : null,
    role: PRO_ROLES.includes(role as ProRole) ? (role as ProRole) : null,
    from: date(sp.from),
    to: date(sp.to),
    min: Number.isInteger(min) && min > 0 ? min : null,
    champion: text(sp.champ),
    player: text(sp.player),
  };
}

/** 寫回網址的參數；沒有設定的不寫。 */
export function proFilterParams(f: ProFilters): Record<string, string> {
  const out: Record<string, string> = {};
  if (f.stage) out.stage = f.stage;
  if (f.patch) out.patch = f.patch;
  if (f.role) out.role = f.role;
  if (f.from) out.from = f.from;
  if (f.to) out.to = f.to;
  if (f.min) out.min = String(f.min);
  if (f.champion) out.champ = f.champion;
  if (f.player) out.player = f.player;
  return out;
}

/** 收在展開選單裡、且目前有設定的條件數（圖示旁的提示）。 */
export const moreFilterCount = (f: ProFilters): number =>
  [f.from, f.to, f.min, f.champion, f.player].filter((v) => v !== null).length;

/** 國際賽的階段選項，依賽程先後。 */
export const INTERNATIONAL_STAGES = [
  "Play-In",
  "Groups",
  "Swiss",
  "Knockout",
  "Quarterfinals",
  "Semifinals",
  "Finals",
] as const;

/** 聯賽的階段取「 · 」前面的部分：Cup · Week 1 → Cup。 */
const stageHead = (stage: string): string => stage.split(" · ")[0].trim();

/**
 * 一個原始階段屬於哪些選項（使用者 2026-11-07）。聯賽看賽段（Cup、Split 1）；國際賽看賽制，
 * 資料裡寫法不一（Main Event · Round 3、Bracket Round 2、Groups Day 1），不分類的話世界賽只會剩 Main Event。
 * 世界賽 2023 年起 Main Event 的 Round N 是瑞士輪，更早是小組賽。八強、四強、決賽同時算 Knockout。
 */
export function stageLabels(
  stage: string,
  options: { international: boolean; year: number },
): string[] {
  if (!options.international) return [stageHead(stage)];
  const s = stage.toLowerCase();
  if (s.includes("play-in") || s.includes("playin")) return ["Play-In"];
  if (s.includes("quarterfinal")) return ["Knockout", "Quarterfinals"];
  if (s.includes("semifinal")) return ["Knockout", "Semifinals"];
  if (s.includes("third-place") || s.includes("third place")) return ["Knockout"];
  if (s.includes("final")) return ["Knockout", "Finals"];
  if (s.includes("swiss")) return ["Swiss"];
  if (/main event · round/.test(s)) return [options.year >= 2023 ? "Swiss" : "Groups"];
  if (/group|rumble|^day \d/.test(s)) return ["Groups"];
  if (/bracket|playoff|knockout|elimination|^rounds? \d/.test(s)) return ["Knockout"];
  return [stageHead(stage)];
}

/** 選單順序：國際賽的賽制在前，其他照賽程先後（`stages` 要先照時間排好）。 */
export function stageMenu(stages: readonly string[]): string[] {
  const set = new Set(stages);
  return [
    ...INTERNATIONAL_STAGES.filter((s) => set.has(s)),
    ...[...set].filter((s) => !(INTERNATIONAL_STAGES as readonly string[]).includes(s)),
  ];
}

/** 版本取前兩段（16.21.1 → 16.21），新到舊排序。 */
export function patchGroups(patches: ReadonlyArray<string | null>): string[] {
  const set = new Set<string>();
  for (const p of patches) {
    const m = p?.match(/^(\d+)\.(\d+)/);
    if (m) set.add(`${Number(m[1])}.${Number(m[2])}`);
  }
  const key = (p: string) => p.split(".").map(Number);
  return [...set].sort((a, b) => {
    const [a1, a2] = key(a);
    const [b1, b2] = key(b);
    return b1 - a1 || b2 - a2;
  });
}
