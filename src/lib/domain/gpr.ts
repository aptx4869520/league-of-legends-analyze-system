/**
 * LoL Esports Global Power Rankings（GPR，ADR-029）的正規化資料。
 * 來源格式（Apollo 快取物件）只在 provider 內處理，UI 只看這裡的型別。
 */
export interface WinLoss {
  wins: number;
  losses: number;
}

export interface GprLeague {
  id: string;
  name: string;
  slug: string;
  image: string | null;
}

/** 國際賽（First Stand、MSI、Worlds 等）的戰績與名次。 */
export interface GprInternational {
  /**
   * 依賽事代稱分類：first_stand、msi、worlds，其他國際賽為 other。
   * ewc 不在官方 GPR 資料裡，由排行頁用本站賽果補上（ADR-106）。
   */
  event: "first_stand" | "msi" | "ewc" | "worlds" | "other";
  name: string;
  state: "completed" | "inProgress" | "unstarted" | string;
  /** 名次；賽事進行中或沒有名次時為 null。 */
  placement: number | null;
  /** 並列名次的顯示文字（5-8）；沒有時顯示 placement。 */
  placeLabel?: string;
  record: WinLoss;
}

export interface GprPoint {
  date: string;
  rank: number;
  score: number;
}

export interface GprTeam {
  id: string;
  code: string;
  name: string;
  slug: string;
  image: string | null;
  league: GprLeague | null;
  rank: number;
  score: number;
  /** 上一次計算的名次與分數；沒有前次紀錄時為 null。 */
  previousRank: number | null;
  previousScore: number | null;
  matchRecord: WinLoss;
  gameRecord: WinLoss;
  averageOpponentScore: number | null;
  /** 依日期由舊到新。 */
  history: GprPoint[];
  international: GprInternational[];
}

export interface GprLeagueStrength {
  league: GprLeague;
  score: number;
  currentYear: WinLoss;
  previousYear: WinLoss;
}

export interface GprSnapshot {
  year: number;
  /** GPR 最近一次計算時間（ISO）。 */
  calculatedAt: string | null;
  teams: GprTeam[];
  leagues: GprLeagueStrength[];
}
