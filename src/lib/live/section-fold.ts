/** 收合紀錄的解析與切換。紀錄壞掉時當作全部展開，不讓一筆壞資料把區塊藏起來。 */
export function parseFolded(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function nextFolded(folded: readonly string[], id: string): string[] {
  return folded.includes(id) ? folded.filter((v) => v !== id) : [...folded, id];
}
