import type { RiotPlatform } from "@/lib/config/riot";

/**
 * 職業選手的個人單排（ADR-181）。帳號分兩類：
 * - home：選手所屬賽區的伺服器（國服不在 Riot API 範圍內，LPL 以韓服為本地）。
 * - abroad：其他伺服器（海外）。多半是國際賽期間在當地用的帳號，也包含移地訓練等；
 *   哪些對局屬於哪個國際賽由 eventWindows／tagEventGames 依時間與主辦伺服器判斷（ADR-184）。
 */
export type ProSoloqScope = "home" | "abroad";

/** GPR 賽區代稱 → 本地伺服器。對不到的賽區沒有本地伺服器，帳號一律算 abroad。 */
export const LEAGUE_HOME_PLATFORMS: Record<string, readonly RiotPlatform[]> = {
  lck: ["kr"],
  lpl: ["kr"],
  lec: ["euw1"],
  lcs: ["na1"],
  lcp: ["tw2", "vn2", "jp1"],
  "cblol-brazil": ["br1"],
};

export function accountScope(leagueSlug: string | null, platform: string): ProSoloqScope {
  const home = leagueSlug ? LEAGUE_HOME_PLATFORMS[leagueSlug] : undefined;
  return home?.includes(platform as RiotPlatform) ? "home" : "abroad";
}

/** OP.GG 的伺服器代稱 → Riot 平台。 */
export const OPGG_REGIONS: Record<string, RiotPlatform> = {
  kr: "kr",
  na: "na1",
  euw: "euw1",
  vn: "vn2",
  tw: "tw2",
  jp: "jp1",
  br: "br1",
};

export const PLATFORM_SHORT: Record<string, string> = {
  kr: "KR",
  na1: "NA",
  euw1: "EUW",
  vn2: "VN",
  tw2: "TW",
  jp1: "JP",
  br1: "BR",
};

const TIER_ORDER = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER",
  "GRANDMASTER",
  "CHALLENGER",
];
const DIVISION_ORDER = ["IV", "III", "II", "I"];

/** 牌位換成可比較的分數：段位 × 10000 ＋ 分級 × 1000 ＋ LP；大師以上 LP 本身就是排名依據。 */
export function rankScore(r: { tier: string | null; division: string | null; lp: number | null }) {
  if (!r.tier) return -1;
  const tier = TIER_ORDER.indexOf(r.tier);
  const div = r.division ? DIVISION_ORDER.indexOf(r.division) : 0;
  return tier * 10_000 + Math.max(0, div) * 1000 + (r.lp ?? 0);
}

/** 段位顯示名稱：Challenger、Grandmaster、Master 不帶分級，其餘帶羅馬數字。 */
export function tierLabel(tier: string, division: string | null): string {
  const name = tier.charAt(0) + tier.slice(1).toLowerCase();
  return division ? `${name} ${division}` : name;
}

/** OP.GG 職業選手清單裡的一個帳號（只取對應需要的欄位）。 */
export interface ProListedAccount {
  platform: RiotPlatform;
  teamName: string;
  teamShort: string | null;
  playerName: string;
  position: string | null;
  gameName: string;
  tagline: string;
}

/** 一位選手在某一類（本地／賽事當地）的彙總列。 */
export interface ProSoloqRow {
  playerName: string;
  teamName: string;
  /** 本機選手與隊伍（核對過今年名單的才有）。 */
  playerId: string | null;
  teamId: string | null;
  gprTeamId: string | null;
  leagueSlug: string | null;
  position: string | null;
  /** 牌位最高的帳號。 */
  best: {
    gameName: string;
    tagline: string;
    platform: string;
    tier: string | null;
    division: string | null;
    lp: number | null;
    wins: number;
    losses: number;
  };
  /** 這一類的所有帳號（含 best），依牌位高到低。 */
  accounts: Array<{
    gameName: string;
    tagline: string;
    platform: string;
    tier: string | null;
    division: string | null;
    lp: number | null;
    wins: number;
    losses: number;
  }>;
  /** 期間內單排對局（所有這一類的帳號合計）。 */
  games: number;
  gameWins: number;
  /** 常用英雄，場次多到少。 */
  champions: Array<{ championId: string; games: number; wins: number }>;
  lastPlayed: string | null;
  fetchedAt: string | null;
  /** 前一天的牌位分數（rankScore；這一類帳號取最高）；還沒有快照或當時沒牌位時為 null。 */
  previousScore: number | null;
  /** 海外分類：對到的國際賽與場次（ADR-184）；本地分類為空陣列。 */
  events: Array<{
    key: string;
    competitionId: string;
    name: string;
    code: string;
    year: number;
    host: string | null;
    games: number;
  }>;
}

/* ---------- 海外帳號對到國際賽（ADR-184） ---------- */

const DAY_MS = 24 * 60 * 60 * 1000;

/** 國際賽的一場系列賽（判斷期間與參賽隊伍用）。 */
export interface InternationalSeries {
  competitionId: string;
  name: string;
  code: string;
  scheduledAt: string;
  teamIds: Array<string | null>;
}

/** 一屆國際賽的期間；host 是依對局推定的主辦伺服器（推不出來為 null）。 */
export interface EventWindow {
  /** competitionId:年份，例如 worlds:2026。 */
  key: string;
  competitionId: string;
  name: string;
  code: string;
  year: number;
  /** 第一場系列賽往前 leadDays（隊伍提前抵達、打 scrim）。 */
  start: string;
  /** 最後一場系列賽往後 tailDays。 */
  end: string;
  teamIds: string[];
  host: string | null;
}

/** 系列賽依賽事與年份分組成期間（同一個賽事 ID 跨年共用，所以要分年）。 */
export function eventWindows(
  series: readonly InternationalSeries[],
  options: { leadDays?: number; tailDays?: number } = {},
): EventWindow[] {
  const lead = (options.leadDays ?? 10) * DAY_MS;
  const tail = (options.tailDays ?? 2) * DAY_MS;
  const groups = new Map<
    string,
    { s: InternationalSeries; min: number; max: number; teams: Set<string> }
  >();
  for (const s of series) {
    const t = Date.parse(s.scheduledAt);
    if (Number.isNaN(t)) continue;
    const year = new Date(t).getUTCFullYear();
    const key = `${s.competitionId}:${year}`;
    const g = groups.get(key) ?? { s, min: t, max: t, teams: new Set<string>() };
    g.min = Math.min(g.min, t);
    g.max = Math.max(g.max, t);
    for (const id of s.teamIds) if (id) g.teams.add(id);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => ({
      key,
      competitionId: g.s.competitionId,
      name: g.s.name,
      code: g.s.code,
      year: new Date(g.min).getUTCFullYear(),
      start: new Date(g.min - lead).toISOString(),
      end: new Date(g.max + tail).toISOString(),
      teamIds: [...g.teams],
      host: null,
    }))
    .sort((a, b) => b.start.localeCompare(a.start));
}

/** 判斷主辦伺服器與標記對局需要的欄位。 */
export interface AbroadGame {
  matchId: string;
  puuid: string;
  platform: string;
  gameStart: string;
  teamId: string | null;
}

const within = (w: EventWindow, iso: string) => iso >= w.start && iso <= w.end;

/**
 * 推定主辦伺服器：期間內、參賽隊伍選手的海外對局最集中的伺服器。
 * 至少 minGames 場且占 minShare 以上才採用（資料太少時不亂猜，該屆就不標）。
 */
export function inferHosts(
  windows: readonly EventWindow[],
  games: readonly AbroadGame[],
  options: { minGames?: number; minShare?: number } = {},
): EventWindow[] {
  const minGames = options.minGames ?? 20;
  const minShare = options.minShare ?? 0.5;
  return windows.map((w) => {
    const teams = new Set(w.teamIds);
    const counts = new Map<string, number>();
    let total = 0;
    for (const g of games) {
      if (!g.teamId || !teams.has(g.teamId) || !within(w, g.gameStart)) continue;
      counts.set(g.platform, (counts.get(g.platform) ?? 0) + 1);
      total++;
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const host = top && top[1] >= minGames && top[1] / total >= minShare ? top[0] : null;
    return { ...w, host };
  });
}

/** 對局 → 所屬國際賽（期間內、在主辦伺服器、選手的隊伍有參賽）；都不符合的不在結果裡。 */
export function tagEventGames(
  windows: readonly EventWindow[],
  games: readonly AbroadGame[],
): Map<string, string> {
  const tagged = new Map<string, string>();
  for (const g of games) {
    const w = windows.find(
      (x) =>
        x.host === g.platform &&
        !!g.teamId &&
        x.teamIds.includes(g.teamId) &&
        within(x, g.gameStart),
    );
    if (w) tagged.set(`${g.matchId}|${g.puuid}`, w.key);
  }
  return tagged;
}

/** 現在是否在任何國際賽期間內（同步時決定要不要抓海外帳號）。 */
export function activeWindows(windows: readonly EventWindow[], now: Date): EventWindow[] {
  const iso = now.toISOString();
  return windows.filter((w) => within(w, iso));
}

/**
 * 上一期名次：在「目前顯示的這份清單」裡，用前一天的牌位分數重新排一次（篩選賽區、路線後仍正確）。
 * 沒有前一天分數的列為 null（新加入或當時沒牌位）。
 */
export function previousRanks(
  rows: ReadonlyArray<{ previousScore: number | null }>,
): Array<number | null> {
  const order = rows
    .map((r, i) => ({ i, s: r.previousScore }))
    .filter((x): x is { i: number; s: number } => x.s !== null && x.s >= 0)
    .sort((a, b) => b.s - a.s || a.i - b.i);
  const out: Array<number | null> = rows.map(() => null);
  order.forEach((x, k) => (out[x.i] = k + 1));
  return out;
}

/**
 * 單排近況評分（每日戰況，使用者 2026-11-08：「系統算的評分，標準你可以訂製」），0–100、50 為普通：
 * - 勝率 50%：先往 50% 拉（加 2 勝 2 敗），一兩場的 100%／0% 才不會太極端。
 * - KDA 30%：KDA 6 以上滿分、3 為中間（0.5）。
 * - GD@15 20%：±1000 金封頂、0 為中間；沒有時間軸資料時這項不算，其他兩項按比例補上。
 * 最後依場數再往 50 收：n 場保留 n／(n+3) 的差距，場數越多越接近原始分數。
 */
export function formScore(input: {
  games: number;
  wins: number;
  kda: number | null;
  goldDiff15: number | null;
}): number | null {
  const { games, wins, kda, goldDiff15 } = input;
  if (games <= 0) return null;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const parts: Array<[number, number]> = [[0.5, (wins + 2) / (games + 4)]];
  if (kda !== null) parts.push([0.3, clamp(kda / 6)]);
  if (goldDiff15 !== null) parts.push([0.2, clamp(0.5 + goldDiff15 / 2000)]);
  const weight = parts.reduce((s, [w]) => s + w, 0);
  const raw = (parts.reduce((s, [w, v]) => s + w * v, 0) / weight) * 100;
  return 50 + (raw - 50) * (games / (games + 3));
}

/**
 * 整隊近況評分（每日戰況隊名列，使用者 2026-11-09）：各選手評分依場數加權平均，與選手列同一套 0–100 標準；
 * 場數多的選手占比重，只打一兩場的不會左右整隊。沒有任何評分時為 null。
 */
export function teamFormScore(
  players: ReadonlyArray<{ games: number; score: number | null }>,
): number | null {
  const rated = players.filter((p) => p.score !== null && p.games > 0);
  const games = rated.reduce((s, p) => s + p.games, 0);
  if (games === 0) return null;
  return rated.reduce((s, p) => s + (p.score as number) * p.games, 0) / games;
}

/** 每日戰況裡某位選手的錨點 id（Pro SoloQ 點場數跳過去用）；與 `DailyPlayer.key` 同一套規則。 */
export const dailyPlayerAnchor = (playerId: string | null, playerName: string) =>
  `daily-${(playerId ?? playerName.toLowerCase()).replace(/[^a-z0-9_-]/gi, "_")}`;
