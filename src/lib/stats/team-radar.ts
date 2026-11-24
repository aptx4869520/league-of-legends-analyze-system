import type { RadarAxisSpec } from "./radar";

/** 一隊一局的數據（來自 game_team_stat 與該隊五人出場紀錄的加總）；未知一律 null。 */
export interface TeamRadarGame {
  won: boolean;
  /** 單局分鐘數；沒有完整起訖時間時為 null。 */
  minutes: number | null;
  kills: number | null;
  deaths: number | null;
  gold: number | null;
  damage: number | null;
  vision: number | null;
  grubs: number | null;
  heralds: number | null;
  firstTower: boolean | null;
  firstDragon: boolean | null;
  firstBaron: boolean | null;
  /** 這一局該隊用的英雄。 */
  champions: readonly string[];
}

export interface TeamRadarSummary {
  winRate: number;
  championPool: number | null;
  firstTower: number | null;
  grubs: number | null;
  firstDragon: number | null;
  herald: number | null;
  firstBaron: number | null;
  goldPerMin: number | null;
  damagePerMin: number | null;
  killDeath: number | null;
  visionPerMin: number | null;
}

/** 已知局數中成立的比例；沒有任何已知局數時為 null，不當成 0%。 */
function rate(values: ReadonlyArray<boolean | null>): number | null {
  const known = values.filter((v): v is boolean => v !== null);
  return known.length === 0 ? null : known.filter(Boolean).length / known.length;
}

/** 已知局數的平均；沒有任何已知局數時為 null，不當成 0。 */
function mean(values: ReadonlyArray<number | null>): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length === 0 ? null : known.reduce((sum, v) => sum + v, 0) / known.length;
}

/** 總量 ÷ 總分鐘：只計數值與時長都已知的局，長短局才不會被平均成同樣的權重。 */
function perMinute(games: readonly TeamRadarGame[], pick: (g: TeamRadarGame) => number | null) {
  let total = 0;
  let minutes = 0;
  for (const g of games) {
    const value = pick(g);
    if (value === null || g.minutes === null || g.minutes <= 0) continue;
    total += value;
    minutes += g.minutes;
  }
  return minutes > 0 ? total / minutes : null;
}

function killDeath(games: readonly TeamRadarGame[]): number | null {
  let kills = 0;
  let deaths = 0;
  for (const g of games) {
    if (g.kills === null || g.deaths === null) continue;
    kills += g.kills;
    deaths += g.deaths;
  }
  return deaths > 0 ? kills / deaths : null;
}

export function teamRadarSummary(games: readonly TeamRadarGame[]): TeamRadarSummary {
  const champions = new Set(games.flatMap((g) => g.champions));
  return {
    winRate: games.filter((g) => g.won).length / games.length,
    championPool: champions.size > 0 ? champions.size : null,
    firstTower: rate(games.map((g) => g.firstTower)),
    grubs: mean(games.map((g) => g.grubs)),
    firstDragon: rate(games.map((g) => g.firstDragon)),
    herald: rate(games.map((g) => (g.heralds === null ? null : g.heralds > 0))),
    firstBaron: rate(games.map((g) => g.firstBaron)),
    goldPerMin: perMinute(games, (g) => g.gold),
    damagePerMin: perMinute(games, (g) => g.damage),
    killDeath: killDeath(games),
    visionPerMin: perMinute(games, (g) => g.vision),
  };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const whole = (v: number) => Math.round(v).toLocaleString("en-US");

/**
 * 隊伍雷達的軸（使用者 2026-11-06 參考圖）。15 分鐘金差 2026 年沒有資料，暫不列入。
 * 標籤用通用英文術語（UI_DESIGN 第 36 條），意思寫在隊伍頁雷達的說明裡。
 */
export const TEAM_RADAR_AXES: ReadonlyArray<RadarAxisSpec<TeamRadarSummary>> = [
  { key: "win", label: "Win%", value: (t) => t.winRate, format: pct },
  { key: "pool", label: "Champs", value: (t) => t.championPool, format: whole },
  { key: "firstTower", label: "FT%", value: (t) => t.firstTower, format: pct },
  // 每場平均，與 gol.gg 的 VGPG 同口徑；「2 隻以上」在每場 6 隻的年份不能比（ADR-102）。
  { key: "grubs", label: "Grubs", value: (t) => t.grubs, format: (v) => v.toFixed(2) },
  { key: "firstDragon", label: "FD%", value: (t) => t.firstDragon, format: pct },
  { key: "herald", label: "Herald%", value: (t) => t.herald, format: pct },
  { key: "firstBaron", label: "FB%", value: (t) => t.firstBaron, format: pct },
  { key: "gpm", label: "GPM", value: (t) => t.goldPerMin, format: whole },
  { key: "dpm", label: "DPM", value: (t) => t.damagePerMin, format: whole },
  { key: "kd", label: "K/D", value: (t) => t.killDeath, format: (v) => v.toFixed(2) },
  { key: "vspm", label: "VSPM", value: (t) => t.visionPerMin, format: (v) => v.toFixed(1) },
];
