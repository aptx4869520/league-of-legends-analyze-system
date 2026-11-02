const dateTime = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** ISO 時間 → 「11/02 10:03」（台北時間）。null 顯示「未知」，不可用現在時間冒充。 */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "未知";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "未知" : dateTime.format(d);
}
