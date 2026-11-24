/**
 * 轉會頁選手搜尋的共用定義（ADR-495）：伺服器（產生卡片列的 data-find、搜尋索引）與用戶端（搜尋框）都會用，
 * 所以不能放在 "use client" 檔案裡。
 */

/**
 * 搜尋索引的一筆：所有賽區、上季與新賽季的人。
 * where＝prev 表示上季在這隊（開「去哪」檢視），next 表示新賽季加入這隊（開「換誰」檢視）。
 */
export interface TransferSearchEntry {
  name: string;
  league: string;
  leagueCode: string;
  /** 顯示用隊名（太長時用代碼）。 */
  team: string;
  /** 對應卡片列 data-team 的隊伍鍵（正式隊名小寫）。 */
  teamKey: string;
  teamLogo: string | null;
  /** 位置（top、jungle、mid、bot、support、coach），下拉選單顯示位置圖示（ADR-496）。 */
  role: string;
  where: "prev" | "next";
}

export const normName = (s: string) => s.trim().toLowerCase();

/** 卡片列上的 data-find：以 | 包住的小寫名字清單，搜尋時整段比對名字。 */
export function rowFindKey(names: Array<string | null | undefined>) {
  return `|${names
    .filter((n): n is string => !!n)
    .map(normName)
    .join("|")}|`;
}
