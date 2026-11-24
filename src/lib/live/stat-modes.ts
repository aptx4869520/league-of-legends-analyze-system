/**
 * 賽後統計表「同一份數據的不同算法」（使用者 2026-11-09）：點欄位標題在總量、分均、佔全隊等算法之間輪換。
 * 每種算法回傳數值（上色用，同隊最高暗黃色）與顯示文字；資料不足的算法自動略過（例如比賽中沒有傷害總量）。
 */
import {
  damageTakenPerMinute,
  damageTakenShare,
  type LivePlayerState,
  type LivePostGameExtra,
} from "./live-game";

export interface StatContext {
  players: readonly LivePlayerState[];
  extra: LivePostGameExtra | null;
  /** 局內時鐘的分鐘數（不含 BP）；沒有時分均類算法略過。 */
  minutes: number | null;
}

export interface StatMode {
  id: string;
  /** 表頭文字（職業圈常用縮寫）。 */
  head: string;
  /** 切換說明裡的中文名稱。 */
  name: string;
  /** 表頭懸停說明。 */
  tip: string;
  value: (p: LivePlayerState, ctx: StatContext) => number | null;
  text: (v: number, p: LivePlayerState, ctx: StatContext) => string;
}

export const STAT_COLUMNS = ["kda", "cs", "gold", "dmg", "taken", "vision"] as const;
export type StatColumn = (typeof STAT_COLUMNS)[number];

const k1 = (n: number) => `${(n / 1000).toFixed(1)}k`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const perMin = (v: number | null, ctx: StatContext) =>
  v === null || !ctx.minutes || ctx.minutes <= 0 ? null : v / ctx.minutes;
const teamShare = (
  p: LivePlayerState,
  ctx: StatContext,
  f: (x: LivePlayerState) => number | null,
): number | null => {
  const mine = f(p);
  if (mine === null) return null;
  let total = 0;
  for (const x of ctx.players) {
    if (x.side !== p.side) continue;
    const v = f(x);
    if (v === null) return null;
    total += v;
  }
  return total > 0 ? mine / total : null;
};
const damage = (p: LivePlayerState, ctx: StatContext) =>
  ctx.extra?.[p.side].damageByChampion[p.champion] ?? null;
const vision = (p: LivePlayerState, ctx: StatContext) =>
  ctx.extra?.[p.side].visionByChampion?.[p.champion] ?? null;
export const kdaRatio = (p: LivePlayerState) => (p.kills + p.assists) / Math.max(1, p.deaths);

export const STAT_MODES: Record<StatColumn, StatMode[]> = {
  kda: [
    {
      id: "kda",
      head: "KDA",
      name: "擊殺／死亡／助攻",
      tip: "擊殺／死亡／助攻；同隊 KDA 比值最高者暗黃色",
      value: kdaRatio,
      text: (_, p) => `${p.kills}/${p.deaths}/${p.assists}`,
    },
    {
      id: "ratio",
      head: "KDA",
      name: "比值",
      tip: "KDA 比值：（擊殺＋助攻）÷ 死亡，沒死過以 1 計",
      value: kdaRatio,
      text: (v) => v.toFixed(1),
    },
  ],
  cs: [
    {
      id: "cs",
      head: "CS",
      name: "總數",
      tip: "補刀數（小兵＋野怪）",
      value: (p) => p.cs,
      text: String,
    },
    {
      id: "csm",
      head: "CSM",
      name: "分均",
      tip: "每分鐘補刀",
      value: (p, ctx) => perMin(p.cs, ctx),
      text: (v) => v.toFixed(1),
    },
  ],
  gold: [
    { id: "gold", head: "Gold", name: "總量", tip: "經濟總量", value: (p) => p.gold, text: k1 },
    {
      id: "gpm",
      head: "GPM",
      name: "分均",
      tip: "每分鐘經濟",
      value: (p, ctx) => perMin(p.gold, ctx),
      text: (v) => String(Math.round(v)),
    },
    {
      id: "gold-share",
      head: "Gold%",
      name: "佔全隊",
      tip: "經濟佔全隊的比例",
      value: (p, ctx) => teamShare(p, ctx, (x) => x.gold),
      text: pct,
    },
  ],
  dmg: [
    {
      id: "dmg",
      head: "DMG",
      name: "總量",
      tip: "對英雄傷害",
      value: damage,
      text: k1,
    },
    {
      id: "dpm",
      head: "DPM",
      name: "分均",
      tip: "每分鐘對英雄傷害",
      value: (p, ctx) => perMin(damage(p, ctx), ctx),
      text: (v) => String(Math.round(v)),
    },
    {
      id: "dmg-share",
      head: "DMG%",
      name: "佔全隊",
      tip: "對英雄傷害佔全隊的比例（比賽中只有這一項）",
      value: (p) => p.damageShare,
      text: pct,
    },
  ],
  taken: [
    {
      id: "dt-share",
      head: "DT%",
      name: "佔全隊",
      tip: "承傷率：承受傷害佔全隊的比例，看誰在前排吃傷害（Oracle's Elixir 隔天更新）",
      value: (p, ctx) => damageTakenShare(p, ctx.players, ctx.extra),
      text: pct,
    },
    {
      id: "dtpm",
      head: "DTPM",
      name: "分均",
      tip: "每分鐘承受傷害（Oracle's Elixir）",
      value: (p, ctx) => damageTakenPerMinute(p, ctx.extra),
      text: (v) => String(Math.round(v)),
    },
    {
      id: "dt",
      head: "DT",
      name: "總量",
      tip: "承受傷害總量：每分鐘承傷 × 局內時間（推算值）",
      value: (p, ctx) => {
        const v = damageTakenPerMinute(p, ctx.extra);
        return v === null || !ctx.minutes ? null : v * ctx.minutes;
      },
      text: k1,
    },
  ],
  vision: [
    {
      id: "vspm",
      head: "VSPM",
      name: "分均",
      tip: "每分鐘視野分；插眼／排眼次數在數字的懸停說明",
      value: (p, ctx) => perMin(vision(p, ctx), ctx),
      text: (v) => v.toFixed(1),
    },
    {
      id: "vs",
      head: "VS",
      name: "總量",
      tip: "視野分",
      value: vision,
      text: (v) => String(Math.round(v)),
    },
  ],
};

/** 這一局資料足以計算的算法（至少一人有值）。 */
export function availableModes(column: StatColumn, ctx: StatContext): StatMode[] {
  return STAT_MODES[column].filter((m) => ctx.players.some((p) => m.value(p, ctx) !== null));
}
