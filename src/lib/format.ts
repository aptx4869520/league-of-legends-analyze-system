const dateTime = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * ISO 時間 → 「11/02 10:03」（台北時間）。null 顯示「未知」，不可用現在時間冒充。
 *
 * 用 formatToParts 自行組字串：不同 ICU 版本的分隔字元不同（Node 會用 U+2009 細空格、
 * 瀏覽器用一般空格），直接用 format() 會造成伺服器與瀏覽器渲染結果不一致（hydration 錯誤）。
 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "未知";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "未知";
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    dateTime.formatToParts(d).find((p) => p.type === type)?.value ?? "";
  return `${part("month")}/${part("day")} ${part("hour")}:${part("minute")}`;
}

/** ISO 時間 → 「17:32」（台北時間，24 小時制，跨 ICU 版本穩定）。 */
export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "未知";
  const parts = dateTime.formatToParts(d);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("hour")}:${part("minute")}`;
}
