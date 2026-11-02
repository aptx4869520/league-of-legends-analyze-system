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

export interface GameParticipant {
  gameId: string;
  playerId: string;
  teamId: string;
  role: Role;
  championId: string | null;
}

/** 頁面用的組合檢視。 */
export interface SeriesView extends Series {
  competition: Competition;
  team1: Team | null;
  team2: Team | null;
}
