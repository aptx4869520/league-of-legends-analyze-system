/**
 * 把文字切成「一般文字」與「小數點後的數字」（使用者 2026-11-23，ADR-507：全站小數點後的數字用很淡的顏色區分）。
 * 例："KDA 3.28 · 61.3%" → ["KDA 3.", {3 位小數 "28"}, " · 61.", {"3"}, "%"]。
 * 不處理：版本號（前面接 v／V，或有兩個以上小數點，例如 16.23.1）、IP 這類多段數字。
 * 沒有要處理的小數時回傳 null（呼叫端不必動 DOM）。
 */
export interface DecimalPart {
  text: string;
  /** true＝小數點後的數字，顯示時淡化。 */
  frac: boolean;
}

const TOKEN = /\d+(?:\.\d+)+/g;

/** before：這段文字之前緊接的字元（例如前一個文字節點的最後一個字），判斷版本號用。 */
export function splitDecimals(text: string, before = ""): DecimalPart[] | null {
  if (!text.includes(".")) return null;
  const parts: DecimalPart[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const token = m[0];
    const at = m.index;
    const prev = at > 0 ? text[at - 1] : before;
    // 多段（16.23.1）、版本號（v16.23）、前面還接著小數點或數字的片段都略過。
    if (token.split(".").length !== 2 || /[vV.]/.test(prev)) continue;
    const dot = token.indexOf(".");
    parts.push({ text: text.slice(last, at + dot + 1), frac: false });
    parts.push({ text: token.slice(dot + 1), frac: true });
    last = at + token.length;
  }
  if (parts.length === 0) return null;
  if (last < text.length) parts.push({ text: text.slice(last), frac: false });
  return parts;
}
