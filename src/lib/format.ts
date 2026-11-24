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

/** ISO 時間 →「2026/10/25」（台北時間），用在可能跨年的日期。 */
export function formatFullDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "未知";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}/${part("month")}/${part("day")}`;
}

/** 日期（YYYY-MM-DD）→「2012 / 09 / 13」：斜線兩側加窄空格（U+2009），數字分組較好讀。格式不符原樣回傳。 */
export function formatDateSlash(date: string | null | undefined): string {
  if (!date) return "—";
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]} / ${m[2]} / ${m[3]}` : date;
}

/** 英文序數：1st、2nd、3rd、4th、11th、21st…。 */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}
