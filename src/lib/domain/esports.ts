import type { DataMode } from "./data-mode";

/** 賽事領域型別（ARCHITECTURE §4；顯示名稱規則見 ADR-012）。 */
export type Role = "top" | "jungle" | "mid" | "bot" | "support";
export const ROLES: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];
export const ROLE_LABELS: Record<Role, string> = {
  top: "上路",
  jungle: "打野",
  mid: "中路",
  bot: "下路",
  support: "輔助",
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

/** 頁面用的組合檢視。 */
export interface SeriesView extends Series {
  competition: Competition;
  team1: Team | null;
  team2: Team | null;
}
