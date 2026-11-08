/**
 * 符文說明（Data Dragon runesReforged.json 的 longDesc）轉成分行純文字（ADR-078）。
 * 原文含 <br>、<b>、<font>、<lol-uikit-tooltipped-keyword> 等標籤；斜體 <i> 段落多為背景故事引言，不屬於效果，去掉。
 */
const ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

export function runeTextLines(html: string): string[] {
  return html
    .replace(/<i>[\s\S]*?<\/i>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? e)
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);
}
