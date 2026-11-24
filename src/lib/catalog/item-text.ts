/**
 * 拆解 Data Dragon 裝備說明（保留原始語意標記，例如 <physicalDamage>、<healing>）：
 * 第一段 <stats> 為屬性，其餘依空行或效果名稱分段；開頭為 <passive>／<active>／<unique> 的段落取其為效果名稱。
 * 標記轉為「語氣」（tone），由 UI 對應顏色（參考 LoL Wiki：治療綠、魔法紫、魔力藍、物理橘等）。
 * 舊資料（已去除標記的純文字）也能解析，只是沒有顏色。純函式，不碰資料庫。
 */

export type TextTone =
  | "physical"
  | "magic"
  | "true"
  | "heal"
  | "shield"
  | "mana"
  | "speed"
  | "attack"
  | "armor"
  | "mr"
  | "keyword"
  | "gold"
  | "title";

export interface TextRun {
  text: string;
  tone: TextTone | null;
}

export interface ItemEffect {
  kind: "passive" | "active" | null;
  /** 效果名稱（可能為空）。 */
  title: string;
  /** 說明的每一行，每行由多個上色片段組成。 */
  lines: TextRun[][];
}

export interface ItemText {
  /** 屬性行，例如「45 物理攻擊」「40% 攻擊速度」。 */
  stats: string[];
  effects: ItemEffect[];
  /** 背景故事（<flavorText>），淡色顯示。 */
  flavor: string;
}

/** Data Dragon 標記（小寫）→ 語氣。未列出的標記（mainText、font、li、rules…）不上色。 */
const TAG_TONES: Record<string, TextTone> = {
  physicaldamage: "physical",
  scalead: "physical",
  scalelethality: "physical",
  armorpen: "physical",
  magicdamage: "magic",
  scaleap: "magic",
  truedamage: "true",
  healing: "heal",
  lifesteal: "heal",
  omnivamp: "heal",
  scalehealth: "heal",
  health: "heal",
  shield: "shield",
  scalemana: "mana",
  speed: "speed",
  ms: "speed",
  attackspeed: "attack",
  scalecrit: "attack",
  scalearmor: "armor",
  scalemr: "mr",
  keyword: "keyword",
  keywordmajor: "keyword",
  keywordstealth: "keyword",
  status: "keyword",
  onhit: "keyword",
  spellname: "keyword",
  attention: "keyword",
  buffedstat: "keyword",
  raritylegendary: "keyword",
  raritymythic: "keyword",
  raritygeneric: "keyword",
  ornnbonus: "keyword",
  gold: "gold",
  passive: "title",
  active: "title",
  unique: "title",
  spellpassive: "title",
};

const TITLE_KIND: Record<string, ItemEffect["kind"]> = {
  passive: "passive",
  unique: "passive",
  spellpassive: "passive",
  active: "active",
};

/**
 * Data Dragon 未代入的計算值會顯示成 0（例如「0 魔法傷害」「增加0%治療量」，2026-11-03 實測 16.21.1），
 * 直接移除，避免把 0 當成真實數值。不影響 10、0.5 這類正常數字。
 */
export function dropUnresolvedZeros(text: string): string {
  return text.replace(/(?<![\d.])0%?\s?(?=[^\d.%\s])/g, "");
}

function stripTags(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ");
}

const STAT_LINE = /^[+-]?\d+(?:\.\d+)?%?\s*\S/;

export function parseItemText(description: string): ItemText {
  if (!description.includes("<")) return parsePlain(description);

  let rest = description;
  let stats: string[] = [];
  const statsMatch = rest.match(/<stats>([\s\S]*?)<\/stats>/i);
  if (statsMatch) {
    stats = stripTags(statsMatch[1])
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    rest = rest.replace(statsMatch[0], "");
  }
  let flavor = "";
  const flavorMatch = rest.match(/<flavorText>([\s\S]*?)<\/flavorText>/i);
  if (flavorMatch) {
    flavor = stripTags(flavorMatch[1]).replace(/\n+/g, " ").trim();
    rest = rest.replace(flavorMatch[0], "");
  }
  rest = rest.replace(/<br\s*\/?>/gi, "\n").replace(/<li>/gi, "\n");

  // 依標記堆疊切成上色片段；最內層有語氣的標記優先。
  const lines: Array<Array<TextRun & { tag?: string }>> = [[]];
  const stack: string[] = [];
  const tokens = rest.matchAll(/<(\/?)([a-zA-Z]+)[^>]*>|([^<]+)/g);
  for (const [, closing, tag, text] of tokens) {
    if (tag) {
      const name = tag.toLowerCase();
      if (closing) {
        const at = stack.lastIndexOf(name);
        if (at >= 0) stack.splice(at, 1);
      } else {
        stack.push(name);
      }
      continue;
    }
    const top = [...stack].reverse().find((t) => TAG_TONES[t]);
    const parts = dropUnresolvedZeros(text.replace(/&nbsp;/g, " ")).split("\n");
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines.at(-1)!.push({ text: part, tone: top ? TAG_TONES[top] : null, tag: top });
    });
  }

  // 空行分段；段落第一個片段若是 passive／active／unique，就是效果名稱。
  const effects: ItemEffect[] = [];
  let block: Array<Array<TextRun & { tag?: string }>> = [];
  const flush = () => {
    const trimmed = block.map(trimLine).filter((l) => l.length > 0);
    block = [];
    if (trimmed.length === 0) return;
    const first = trimmed[0][0];
    const kind = first.tag ? TITLE_KIND[first.tag] : undefined;
    if (kind) {
      trimmed[0] = trimmed[0].slice(1);
      effects.push({
        kind,
        title: first.text.trim().replace(/[：:]$/, ""),
        lines: trimmed
          .map(trimLine)
          .filter((l) => l.length > 0)
          .map(plainRuns),
      });
    } else {
      effects.push({ kind: null, title: "", lines: trimmed.map(plainRuns) });
    }
  };
  for (const line of lines) {
    if (line.every((r) => r.text.trim() === "")) {
      flush();
      continue;
    }
    // 以效果名稱開頭的行即使沒有空行分隔也是新段落（例如瀆神九頭蛇的被動與主動只隔一個 <br>）。
    const head = line.find((r) => r.text.trim() !== "");
    if (head?.tag && TITLE_KIND[head.tag] && block.length > 0) flush();
    block.push(line);
  }
  flush();
  return { stats, effects, flavor };
}

function trimLine<T extends TextRun>(line: T[]): T[] {
  const out = line.filter((r) => r.text.length > 0);
  while (out.length > 0 && out[0].text.trim() === "") out.shift();
  while (out.length > 0 && out.at(-1)!.text.trim() === "") out.pop();
  return out;
}

function plainRuns(line: Array<TextRun & { tag?: string }>): TextRun[] {
  return line.map(({ text, tone }) => ({ text, tone }));
}

/** 舊資料：已去除標記的純文字。第一段若每行都以數字開頭即為屬性。 */
function parsePlain(description: string): ItemText {
  const blocks = description
    .split(/\n\s*\n/)
    .map((b) =>
      b
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    )
    .filter((b) => b.length > 0);
  let stats: string[] = [];
  if (blocks[0]?.every((l) => STAT_LINE.test(l))) stats = blocks.shift()!;
  const effects = blocks.map((lines): ItemEffect =>
    lines.length === 1
      ? { kind: null, title: "", lines: [[{ text: lines[0], tone: null }]] }
      : {
          kind: null,
          title: lines[0],
          lines: lines.slice(1).map((l) => [{ text: l, tone: null }]),
        },
  );
  return { stats, effects, flavor: "" };
}
