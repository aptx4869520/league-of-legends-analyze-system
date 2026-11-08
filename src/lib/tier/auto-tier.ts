/**
 * 系統 Tier（ADR-052）：依職業賽數據自動分級，與使用者手排的 Tier 表分開。
 * - 每一路分開計算；英雄在該路至少選用 1 次，且該路佔其總選用 ≥ 20% 才列入（避免偶爾換路的英雄出現在每一欄）。
 * - 分數＝同路英雄間「BP%」百分位 × 0.6 ＋「調整後勝率」百分位 × 0.4。
 *   職業賽樣本少、勝率波動大，所以比單排（ADR-027 各半）更重視 BP%；調整後勝率沿用 (勝＋5)／(場＋10)。
 * - 分級門檻沿用 ADR-027：S ≥ 90、A ≥ 70、B ≥ 40、C ≥ 15，其餘 D。
 * - 只被禁用、從未被選的英雄另外列出（沒有路線可放）。
 */

export const AUTO_TIERS = ["S", "A", "B", "C", "D"] as const;
export type AutoTier = (typeof AUTO_TIERS)[number];
export const AUTO_ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
export type AutoRole = (typeof AUTO_ROLES)[number];

const ROLE_SHARE_MIN = 0.2;
const PRESENCE_WEIGHT = 0.6;

export interface RoleRow {
  championId: string;
  role: string;
  picks: number;
  wins: number;
  statGames: number;
  kills: number;
  deaths: number;
  assists: number;
}

export interface ChampionTotals {
  championId: string;
  picks: number;
  bans: number;
}

export interface AutoTierEntry {
  championId: string;
  tier: AutoTier;
  /** 0–100 的綜合分數。 */
  score: number;
  /** 該路線：選用、勝場、勝率、KDA（沒有賽後數據時為 null）。 */
  rolePicks: number;
  roleWins: number;
  roleWinRate: number;
  kda: number | null;
  /** 全部路線：選用、禁用、BP%（選用＋禁用 ÷ 總局數）。 */
  picks: number;
  bans: number;
  presence: number;
}

export interface AutoTierResult {
  games: number;
  /** 每一路依分數由高到低。 */
  roles: Record<AutoRole, AutoTierEntry[]>;
  /** 只被禁用、從未被選的英雄（依禁用次數排序）。 */
  banOnly: Array<{ championId: string; bans: number }>;
}

export function tierForScore(score: number): AutoTier {
  if (score >= 90) return "S";
  if (score >= 70) return "A";
  if (score >= 40) return "B";
  if (score >= 15) return "C";
  return "D";
}

/** 百分位（0–100）：同值取平均名次；只有一個時為 100。 */
function percentiles(values: number[]): number[] {
  if (values.length === 1) return [100];
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const rank = new Array<number>(values.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1].v === order[i].v) j++;
    const avg = (i + j) / 2;
    for (let k = i; k <= j; k++) rank[order[k].i] = avg;
    i = j + 1;
  }
  return rank.map((r) => (r / (values.length - 1)) * 100);
}

export function computeAutoTiers(input: {
  games: number;
  roleRows: readonly RoleRow[];
  totals: readonly ChampionTotals[];
}): AutoTierResult {
  const totals = new Map(input.totals.map((t) => [t.championId, t]));
  const presence = (id: string) => {
    const t = totals.get(id);
    return t && input.games > 0 ? Math.min(1, (t.picks + t.bans) / input.games) : 0;
  };
  const roles = Object.fromEntries(AUTO_ROLES.map((r) => [r, [] as AutoTierEntry[]])) as Record<
    AutoRole,
    AutoTierEntry[]
  >;
  for (const role of AUTO_ROLES) {
    const rows = input.roleRows.filter((r) => {
      const total = totals.get(r.championId)?.picks ?? r.picks;
      return r.role === role && r.picks >= 1 && r.picks / Math.max(total, 1) >= ROLE_SHARE_MIN;
    });
    if (rows.length === 0) continue;
    const pres = rows.map((r) => presence(r.championId));
    const adj = rows.map((r) => (r.wins + 5) / (r.picks + 10));
    const pPres = percentiles(pres);
    const pAdj = percentiles(adj);
    roles[role] = rows
      .map((r, i) => {
        const score = PRESENCE_WEIGHT * pPres[i] + (1 - PRESENCE_WEIGHT) * pAdj[i];
        const t = totals.get(r.championId);
        return {
          championId: r.championId,
          tier: tierForScore(score),
          score,
          rolePicks: r.picks,
          roleWins: r.wins,
          roleWinRate: r.wins / r.picks,
          kda: r.statGames > 0 ? (r.kills + r.assists) / Math.max(1, r.deaths) : null,
          picks: t?.picks ?? r.picks,
          bans: t?.bans ?? 0,
          presence: pres[i],
        };
      })
      .sort((a, b) => b.score - a.score || a.championId.localeCompare(b.championId));
  }
  const banOnly = input.totals
    .filter((t) => t.picks === 0 && t.bans > 0)
    .map((t) => ({ championId: t.championId, bans: t.bans }))
    .sort((a, b) => b.bans - a.bans || a.championId.localeCompare(b.championId));
  return { games: input.games, roles, banOnly };
}

/**
 * 把系統 Tier 攤平成手排 Tier 表的起點：每位英雄取各路線中最好的一級（同一位英雄在手排表只能出現一次）。
 */
export function flattenAutoTiers(result: AutoTierResult): Record<AutoTier, string[]> {
  const best = new Map<string, { tier: AutoTier; score: number }>();
  for (const role of AUTO_ROLES)
    for (const e of result.roles[role]) {
      const cur = best.get(e.championId);
      if (!cur || e.score > cur.score) best.set(e.championId, { tier: e.tier, score: e.score });
    }
  const out = Object.fromEntries(AUTO_TIERS.map((t) => [t, [] as string[]])) as Record<
    AutoTier,
    string[]
  >;
  [...best.entries()]
    .sort((a, b) => b[1].score - a[1].score)
    .forEach(([id, { tier }]) => out[tier].push(id));
  return out;
}
