/**
 * lolesports 官方圖片（隊伍、聯賽 Logo）改走本機快取路由（AGENTS 第 11 條，使用者 2026-11-09：BP／LIVE 載入有延遲）。
 * 實測直接從 static.lolesports.com 載入每張 0.7–1.8 秒，是 LIVE 頁最慢的請求；改成 `/lolesports-img/<路徑>`，
 * 第一次由伺服器取回存在 data/cache/，之後都從本機讀。其他網址原樣回傳（http 改成 https）。
 * 前後端共用：只做字串轉換，不碰檔案。
 */
export const LOLESPORTS_STATIC = "https://static.lolesports.com";

/** 允許快取的路徑：teams／leagues／players 底下的單一圖檔（檔名含時間戳，內容不會變）。 */
export const LOLESPORTS_IMAGE_PATH =
  /^(?:teams|leagues|players)\/[A-Za-z0-9._%() -]+\.(?:png|jpe?g|webp|svg)$/i;

export function localImage(src: string | null | undefined): string | null {
  if (!src) return null;
  const https = src.replace(/^http:\/\//, "https://");
  const prefix = `${LOLESPORTS_STATIC}/`;
  if (!https.startsWith(prefix)) return https;
  const p = https.slice(prefix.length);
  let decoded: string;
  try {
    decoded = decodeURIComponent(p);
  } catch {
    return https;
  }
  return LOLESPORTS_IMAGE_PATH.test(decoded) ? `/lolesports-img/${p}` : https;
}
