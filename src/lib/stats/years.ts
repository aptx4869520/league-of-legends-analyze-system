/**
 * 職業賽數據的年份（ADR-031）：網址 `?year=` 指定且有資料時採用；否則今年，今年沒有資料時用最近一年。
 */
export function resolveYear(raw: unknown, years: readonly number[], today: Date): number | null {
  const asked = typeof raw === "string" ? Number(raw) : NaN;
  if (years.includes(asked)) return asked;
  const current = today.getUTCFullYear();
  if (years.includes(current)) return current;
  return years[0] ?? null;
}

/** 年份是否就是預設值（預設值不寫進網址，保持網址簡短）。 */
export function isDefaultYear(year: number | null, years: readonly number[], today: Date): boolean {
  return year === resolveYear(undefined, years, today);
}
