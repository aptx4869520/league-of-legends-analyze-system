/**
 * 對戰樹（賽事總覽）：依賽段分欄，賽段以最早開賽時間排序。
 * 下一欄的場數恰為本欄一半時，第 2i、2i+1 場視為晉級到下一欄第 i 場並畫連接線；
 * 其他情況只排欄位、不畫連接線（不假裝知道晉級路徑）。
 */
export interface BracketInput {
  id: string;
  stage: string | null;
  scheduledAt: string;
}

export interface BracketColumn<T> {
  stage: string;
  matches: T[];
  /** 是否與下一欄以 2→1 方式相連。 */
  feedsNext: boolean;
}

export function buildBracket<T extends BracketInput>(series: readonly T[]): BracketColumn<T>[] {
  const groups = new Map<string, T[]>();
  for (const s of series) {
    if (!s.stage) continue;
    const list = groups.get(s.stage) ?? [];
    list.push(s);
    groups.set(s.stage, list);
  }
  const columns = [...groups.entries()]
    .map(([stage, matches]) => ({
      stage,
      matches: [...matches].sort(
        (a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.id.localeCompare(b.id),
      ),
    }))
    .sort((a, b) => a.matches[0].scheduledAt.localeCompare(b.matches[0].scheduledAt));
  return columns.map((c, i) => ({
    ...c,
    feedsNext: i + 1 < columns.length && columns[i + 1].matches.length * 2 === c.matches.length,
  }));
}

/**
 * 只取淘汰賽段：從最後一欄往前，前一欄與本欄為 2→1 時接上（例如八強 → 四強 → 決賽）。
 * 瑞士輪、入圍賽等不相連的賽段不畫進對戰樹；少於 2 欄時回傳空陣列。
 */
export function knockoutColumns<T>(columns: BracketColumn<T>[]): BracketColumn<T>[] {
  let start = columns.length - 1;
  while (start > 0 && columns[start - 1].feedsNext) start--;
  const chain = columns.slice(start);
  return chain.length >= 2 ? chain : [];
}

/**
 * 階段切換用的欄位（使用者 2026-11-06）：不像 knockoutColumns 要求整條相連，每個賽段都顯示。
 * 季軍賽不算晉級路徑，排在最後；只有單淘汰的賽段（八強、四強等）才畫連接線，
 * 雙敗賽制（Bracket Round）的晉級路徑資料沒有記錄，不假裝知道。
 */
export function phaseColumns<T extends BracketInput>(series: readonly T[]): BracketColumn<T>[] {
  const third = (s: T) => !!s.stage && /third/i.test(s.stage);
  const main = buildBracket(series.filter((s) => !third(s))).map((c) => ({
    ...c,
    feedsNext: c.feedsNext && /quarter|semi|round of/i.test(c.stage),
  }));
  return [...main, ...buildBracket(series.filter(third))];
}
