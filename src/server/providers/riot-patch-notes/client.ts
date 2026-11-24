/**
 * 官方改版說明（ADR-056，ADR-020 個人非商用）：英雄聯盟台服官網的 patch notes 頁（leagueoflegends.com/zh-tw），
 * 公開網頁、robots.txt 允許；頁面為伺服器輸出的 HTML（2026-11-04 實測 26.21）。只負責取得與解析，不改寫內容。
 * 結構：`<h2>英雄</h2>`、`<h2>道具</h2>` 段落裡每個項目是一個 `<h3>`（前面一張頭像），
 * 下面一段 `<blockquote>` 設計說明、`<h4>` 技能（或「基礎能力值」）、`<li><strong>欄位</strong>：舊 ⇒ <strong>新</strong></li>`。
 * 「符文」「召喚師技能」段落同英雄的 h3 結構；「系統」段落（野怪、傳送、角色任務等地圖與系統調整）沒有 h3，
 * 每個項目是一個 `<h4>`。另外取首圖（og:image 的原圖）與「版本概要」段落的概要圖（2026-11-04 實測 26.11–26.22）。
 */

export const PATCH_LIST_URL = "https://www.leagueoflegends.com/zh-tw/news/tags/patch-notes/";
const ORIGIN = "https://www.leagueoflegends.com";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface PatchRef {
  /** 例如 "26.21"。 */
  version: string;
  url: string;
}

export interface PatchChange {
  /** 欄位，例如「冷卻時間」；沒有欄位名稱的說明句為 null。 */
  label: string | null;
  /** 改動前（沒有「⇒」時為 null）。 */
  before: string | null;
  /** 改動後；沒有「⇒」時為整句說明。 */
  after: string;
}

export interface PatchGroup {
  /** 技能名稱（例如「毀滅風暴（Q）」）或「基礎能力值」；道具沒有分組時為 null。 */
  title: string | null;
  icon: string | null;
  changes: PatchChange[];
}

export type PatchEntityKind = "champion" | "item" | "rune" | "spell" | "system";

export interface PatchEntity {
  kind: PatchEntityKind;
  name: string;
  /** Data Dragon 代稱（英雄，例如 "LeeSin"）或道具 ID；頭像不是 Data Dragon 圖時為 null。 */
  key: string | null;
  image: string | null;
  /** 設計說明（官方的 blockquote）。 */
  summary: string | null;
  groups: PatchGroup[];
}

export interface PatchNote {
  version: string;
  url: string;
  publishedAt: string | null;
  /** 公告首圖（1920×1080 原圖）。 */
  heroImage: string | null;
  /** 「版本概要」的總覽圖（官方整理的加強／削弱一覽）。 */
  overviewImage: string | null;
  champions: PatchEntity[];
  items: PatchEntity[];
  /** 符文、召喚師技能、系統（野怪、地圖物件等）；舊快取沒有此欄位。 */
  others?: PatchEntity[];
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** 去掉標籤、解碼實體、合併空白。 */
export function htmlText(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** 標籤頁上的各版改版說明連結（新到舊、去重）。 */
export function parsePatchList(html: string): PatchRef[] {
  const seen = new Set<string>();
  const out: PatchRef[] = [];
  for (const m of html.matchAll(
    /href="(\/zh-tw\/news\/game-updates\/league-of-legends-patch-(\d+)-(\d+)-notes\/?)"/g,
  )) {
    const version = `${Number(m[2])}.${Number(m[3])}`;
    if (seen.has(version)) continue;
    seen.add(version);
    out.push({ version, url: `${ORIGIN}${m[1]}` });
  }
  return out.sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
}

/** 解析一條 li：「<strong>欄位</strong>：舊 ⇒ <strong>新</strong>」。 */
export function parseChange(li: string): PatchChange {
  const text = htmlText(li);
  const m = text.match(/^([^：:]{1,40})[：:]\s*([\s\S]*)$/);
  const label = m ? m[1].trim() : null;
  const rest = m ? m[2] : text;
  const [before, after] = rest.split(/\s*⇒\s*/);
  return after !== undefined
    ? { label, before: before.trim() || null, after: after.trim() }
    : { label, before: null, after: rest.trim() };
}

const ddragonKey = (src: string | null, kind: PatchEntityKind) => {
  if (!src || (kind !== "champion" && kind !== "item")) return null;
  const m = src.match(
    kind === "champion" ? /\/img\/champion\/([A-Za-z0-9]+)\.png/ : /\/img\/item\/(\d+)\.png/,
  );
  return m ? m[1] : null;
};

/** 解析某個 h2 段落裡的所有項目：有 h3 時每個 h3 是一個項目（h4 為分組），沒有時改以 h4 為項目（系統段落）。 */
function parseSection(section: string, kind: PatchEntityKind): PatchEntity[] {
  const tag = /<h3[\s>]/.test(section) ? "h3" : "h4";
  const heads = [...section.matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "g"))];
  return heads.map((h, i) => {
    const prevEnd = i === 0 ? 0 : heads[i - 1].index! + heads[i - 1][0].length;
    const prefix = section.slice(prevEnd, h.index);
    const imgs = [...prefix.matchAll(/<img[^>]+src="([^"]+)"/g)];
    const image = imgs.length ? imgs[imgs.length - 1][1] : null;
    const body = section.slice(
      h.index! + h[0].length,
      i + 1 < heads.length ? heads[i + 1].index : undefined,
    );
    const quote = body.match(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/);
    const groups: PatchGroup[] = [];
    for (const t of body.matchAll(/<h4[^>]*>([\s\S]*?)<\/h4>|<li[^>]*>([\s\S]*?)<\/li>/g)) {
      if (t[1] !== undefined) {
        groups.push({
          title: htmlText(t[1]) || null,
          icon: t[1].match(/<img[^>]+src="([^"]+)"/)?.[1] ?? null,
          changes: [],
        });
      } else {
        if (groups.length === 0) groups.push({ title: null, icon: null, changes: [] });
        groups[groups.length - 1].changes.push(parseChange(t[2]));
      }
    }
    return {
      kind,
      name: htmlText(h[1]),
      key: ddragonKey(image, kind),
      image,
      summary: quote ? htmlText(quote[1]) || null : null,
      groups: groups.filter((g) => g.changes.length > 0),
    };
  });
}

/** 取出 `<h2>標題</h2>` 到下一個 h2 之間的 HTML。 */
function section(html: string, title: string): string {
  const start = html.indexOf(`>${title}</h2>`);
  if (start < 0) return "";
  const next = html.indexOf("<h2", start + title.length + 6);
  return html.slice(start, next < 0 ? undefined : next);
}

/** 英雄、道具以外要整理的段落（官方偶爾用英文標題）。 */
const OTHER_SECTIONS: ReadonlyArray<{ titles: string[]; kind: PatchEntityKind }> = [
  { titles: ["符文", "Runes"], kind: "rune" },
  { titles: ["召喚師技能", "Summoner Spells"], kind: "spell" },
  { titles: ["系統", "Systems"], kind: "system" },
];

/** og:image 帶著裁切參數（1200×630），去掉查詢字串就是原圖。 */
const originalImage = (url: string | undefined) =>
  url?.replace(/&amp;/g, "&").split("?")[0] ?? null;

export function parsePatchNote(html: string, ref: PatchRef): PatchNote {
  return {
    version: ref.version,
    url: ref.url,
    publishedAt: html.match(/"datePublished":"([^"]+)"/)?.[1] ?? null,
    heroImage: originalImage(html.match(/og:image" content="([^"]+)"/)?.[1]),
    overviewImage: section(html, "版本概要").match(/<img[^>]+src="([^"]+)"/)?.[1] ?? null,
    champions: parseSection(section(html, "英雄"), "champion"),
    items: parseSection(section(html, "道具"), "item"),
    others: OTHER_SECTIONS.flatMap(({ titles, kind }) =>
      titles.flatMap((t) => parseSection(section(html, t), kind)),
    ),
  };
}

const HEADERS = { "user-agent": "Mozilla/5.0 (personal LoL analysis app)" };

export async function fetchPatchList(fetchImpl: FetchLike = fetch): Promise<PatchRef[]> {
  const res = await fetchImpl(PATCH_LIST_URL, {
    headers: HEADERS,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`改版說明列表回應 ${res.status}`);
  return parsePatchList(await res.text());
}

export async function fetchPatchNote(
  ref: PatchRef,
  fetchImpl: FetchLike = fetch,
): Promise<PatchNote> {
  const res = await fetchImpl(ref.url, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${ref.version} 改版說明回應 ${res.status}`);
  return parsePatchNote(await res.text(), ref);
}
