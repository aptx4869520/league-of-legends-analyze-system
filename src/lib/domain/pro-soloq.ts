import type { RiotPlatform } from "@/lib/config/riot";

/**
 * 職業選手的個人單排（ADR-181）。帳號分兩類：
 * - home：選手所屬賽區的伺服器（國服不在 Riot API 範圍內，LPL 以韓服為本地）。
 * - event：其他伺服器，也就是任何國際賽（First Stand、MSI、EWC、Worlds）期間在當地用的帳號。
 */
export type ProSoloqScope = "home" | "event";

/** GPR 賽區代稱 → 本地伺服器。對不到的賽區沒有本地伺服器，帳號一律算 event。 */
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
  return home?.includes(platform as RiotPlatform) ? "home" : "event";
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
}
