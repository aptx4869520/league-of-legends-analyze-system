import type { DataMode } from "./data-mode";

/** 賽事領域型別（ARCHITECTURE §4；顯示名稱規則見 ADR-012）。 */
export type Role = "top" | "jungle" | "mid" | "bot" | "support";
export const ROLES: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];
export const ROLE_LABELS: Record<Role, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export type SeriesStatus = "scheduled" | "in_progress" | "completed" | "cancelled";
export type GameStatus = "scheduled" | "in_progress" | "completed";

export interface Competition {
  id: string;
  name: string;
  code: string;
  kind: "league" | "international";
  region: string | null;
  season: string | null;
}

export interface Team {
  id: string;
  /** 英文全名（列表顯示）。 */
  name: string;
  /** 英文縮寫（表格與窄欄顯示）。 */
  code: string;
  /** 其他寫法（含中文），只用於搜尋。 */
  aliases: string[];
  logoRef: string | null;
}

export interface Player {
  id: string;
  /** 遊戲內 ID，主要顯示名稱。 */
  handle: string;
  realName: string | null;
  nationality: string | null;
  aliases: string[];
}

export interface RosterEntry {
  teamId: string;
  playerId: string;
  role: Role | "sub" | "coach";
  startDate: string;
  endDate: string | null;
}

export interface Series {
  id: string;
  competitionId: string;
  stage: string | null;
  scheduledAt: string;
  bestOf: 1 | 3 | 5;
  team1Id: string | null;
  team2Id: string | null;
  team1Score: number | null;
  team2Score: number | null;
  status: SeriesStatus;
  dataMode: DataMode;
}

export interface Game {
  id: string;
  seriesId: string;
  ordinal: number;
  patchVersion: string | null;
  status: GameStatus;
  blueTeamId: string | null;
  redTeamId: string | null;
  winnerTeamId: string | null;
  startedAt: string | null;
  endedAt: string | null;
  dataMode: DataMode;
}

/** 選手單局賽後數據（H-10）。來源沒有的欄位為 null，不可當 0。 */
export interface ParticipantStats {
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  /** 總補刀（小兵＋野怪）。 */
  cs: number | null;
  gold: number | null;
  /** 對英雄傷害。 */
  damage: number | null;
  visionScore: number | null;
  /** 15 分鐘時與對位的差距。 */
  goldDiff15: number | null;
  csDiff15: number | null;
  xpDiff15: number | null;
  /**
   * 10 分鐘時與對位的經濟差（使用者 2026-11-23，ADR-507：對線補到四項）。只有 enrich:oracles 會寫入，
   * 所以只讀不寫：不在 PARTICIPANT_STAT_KEYS（那份清單也用於匯入寫入，加進去會在重新匯入時被蓋成 null）。
   */
  goldDiff10?: number | null;
}

export const PARTICIPANT_STAT_KEYS = [
  "kills",
  "deaths",
  "assists",
  "cs",
  "gold",
  "damage",
  "visionScore",
  "goldDiff15",
  "csDiff15",
  "xpDiff15",
] as const satisfies ReadonlyArray<keyof ParticipantStats>;

export interface GameParticipant {
  gameId: string;
  playerId: string;
  teamId: string;
  role: Role;
  championId: string | null;
  /** 沒有賽後統計時為 null（或省略）。 */
  stats?: ParticipantStats | null;
  /** 最終出裝（Data Dragon 裝備 ID，不含飾品）；來源沒有時為 null（或省略）。 */
  items?: string[] | null;
  /** 召喚師技能（Data Dragon 數字 key，例如 "4" 閃現）；來源沒有時為 null（或省略）。 */
  spells?: string[] | null;
  /** 首殺：拿下、助攻、被首殺或都沒有（Oracle's Elixir 匯入後才有）。 */
  firstBlood?: "kill" | "assist" | "victim" | "none" | null;
  /** 每分鐘承受傷害（Oracle's Elixir 匯入後才有，通常隔天；Leaguepedia 沒有這項）。 */
  dtpm?: number | null;
}

/** 隊伍單局賽後數據（H-10）。 */
export interface TeamGameStats {
  gameId: string;
  teamId: string;
  kills: number | null;
  towers: number | null;
  inhibitors: number | null;
  dragons: number | null;
  barons: number | null;
  heralds: number | null;
  grubs: number | null;
  gold: number | null;
  goldDiff15: number | null;
  firstBlood: boolean | null;
  firstDragon: boolean | null;
  firstHerald: boolean | null;
  firstBaron: boolean | null;
  firstTower: boolean | null;
  /** 禁用英雄（Data Dragon id），依順序；未知時為空陣列。 */
  bans: string[];
}

/**
 * 顯示時覆蓋的延遲比分（ADR-034）：來自 LoL Esports 網站的公開查詢，不寫入資料庫。
 * 有此欄位時，系列賽的 status、team1Score、team2Score 已換成這裡的值，dataMode 為 delayed。
 */
export interface LiveScore {
  source: "lolesports-web";
  fetchedAt: string;
  /** 進行中的局數（第幾局）；不在比賽中為 null。 */
  currentGame: number | null;
}

/** 頁面用的組合檢視。 */
export interface SeriesView extends Series {
  competition: Competition;
  team1: Team | null;
  team2: Team | null;
  live?: LiveScore;
  /** 表演賽所屬的活動（Red Bull League of Its Own…，show-events.json）；有的話 UI 用它的名稱與 Logo 取代 Showmatch。 */
  event?: { slug: string; name: string; logoId: string | null };
}
