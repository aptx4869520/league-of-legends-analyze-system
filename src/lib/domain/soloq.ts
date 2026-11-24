/** 單排對局（ADR-026）。只含統計需要的欄位，不含玩家識別資料。 */
export interface SoloqParticipant {
  /** 0–9，對應 Riot participants 順序。 */
  slot: number;
  teamId: 100 | 200;
  /** TOP、JUNGLE、MIDDLE、BOTTOM、UTILITY；重開局等情況可能為空。 */
  position: string | null;
  championId: string;
  win: boolean;
  /** 最終出裝（不含飾品格），Data Dragon 裝備 ID。 */
  items: string[];
  kills?: number | null;
  deaths?: number | null;
  assists?: number | null;
  gold?: number | null;
  /** 對英雄造成的傷害。 */
  damage?: number | null;
  runes?: SoloqRunes | null;
  /** 兩個召喚師技能 ID（排序後）。 */
  spells?: string[] | null;
  /** 時間軸的購買紀錄 [裝備 ID, 秒]，已扣除反悔（ITEM_UNDO）。 */
  purchases?: Array<[string, number]> | null;
  /** 技能加點順序，例如 "QEWQQRQ…"（只計一般升級）。 */
  skills?: string | null;
}

/** 符文：主系、基石、主系其他三個、副系與兩個、屬性碎片（攻擊、彈性、防禦）。 */
export interface SoloqRunes {
  primaryStyle: number;
  keystone: number;
  primary: number[];
  subStyle: number;
  sub: number[];
  shards: number[];
}

export interface SoloqMatch {
  id: string;
  platform: string;
  queueId: number;
  /** ISO 時間。 */
  gameStart: string;
  durationS: number | null;
  /** 主次版本，例如 "16.21"。 */
  patch: string | null;
  /** 雙方禁用的英雄 ID。 */
  bans: string[];
  participants: SoloqParticipant[];
  /** 1＝只有基本欄位；2＝含 KDA、符文、時間軸（SOLOQ_DETAIL_VERSION）。 */
  detailVersion?: number;
}

/** 目前爬取的細節版本；資料庫中較舊的對局會被重抓。 */
export const SOLOQ_DETAIL_VERSION = 2;
