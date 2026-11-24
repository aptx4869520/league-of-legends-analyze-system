/**
 * 轉會消息（ADR-512 階段 2）：來源（PTT LoL 板、Sheep Esports 文章與 X、Leaguepedia）整理成同一種格式，
 * 判斷狀態（官方／傳聞／證實／謠言）並比對提到的選手與隊伍。純函式，不碰網路與檔案，方便測試。
 */

export type TransferNewsStatus = "official" | "rumor" | "confirmed" | "denied";
export type TransferNewsSource = "ptt" | "x" | "sheep" | "leaguepedia";

export interface TransferNewsItem {
  /** 來源內唯一：`ptt:M.123.A.ABC`、`x:2123…`、`lp:rumor:…`。 */
  id: string;
  source: TransferNewsSource;
  /** 顯示用的來源名稱，例如「PTT LoL」「@Sheep_Esports」「Leaguepedia」。 */
  sourceName: string;
  url: string;
  /** ISO 時間。 */
  at: string;
  /** 原文標題或推文第一句。 */
  title: string;
  /** 本站自己組的標題（Leaguepedia 官方異動）的英文版，給公開站英文介面用；原文消息沒有。 */
  titleEn?: string;
  /** 內文摘要（最多約 200 字）。 */
  text: string;
  lang: "zh" | "en";
  status: TransferNewsStatus;
  /** 提到的選手（站內選手 ID）與隊伍（站內隊伍 ID）。 */
  players: string[];
  teams: string[];
  /** 判斷證實時對上的官方異動（選手 ID → 隊伍 ID）。 */
  confirmedBy?: { playerId: string; teamId: string; date: string };
}

export interface EntityKey {
  kind: "player" | "team";
  id: string;
  /** 比對用的字串：英文不分大小寫、前後不能接英數字；全大寫的短代碼（T1、DK）要大小寫相同。 */
  keys: string[];
  /** 名字也是常見英文字（Hope、Care…）：要大小寫完全相同才算。 */
  exact?: boolean;
}

const OFFICIAL_EN =
  /\bofficial(ly)?\b|\bannounce[ds]?\b|\bwelcome[sd]?\b|\bjoins?\b|\bhas (signed|joined|left)\b|\bparts? ways\b|\bcomplete(d)? (\d{4} )?(\w+ )?roster\b|\bextends?\b|\bterminates?\b|\bre-?signs?\b/i;
const RUMOR_EN =
  /\[sources?\]|^\s*sources?\s*:|\breported(ly)?\b|\bset to\b|\bin talks\b|\bclose to\b|\bnegotiat|\bexpected to\b|\brumou?r/i;
const DENIED_EN = /\bden(y|ies|ied)\b|\bfalse\b|\bnot true\b|\bfake\b|\bdebunk/i;
const OFFICIAL_ZH =
  /\bwelcome\b|\bthank you\b|\bfarewell\b|\b(x|fb|ig)\s*[(（]|官宣|官方(宣布|公告|發布)|正式(加入|簽下|宣布)|宣布(加入|離隊|續約)|歡迎.{0,8}加入/;
const CONFIRMED_ZH = /證實|已確認|確定(加入|簽下|離隊|續約)|敲定|已簽約|簽約完成/;
const DENIED_ZH = /闢謠|否認|不實|假消息|謠言|沒有這回事|已破局|談崩/;
/** PTT 標題或內文要提到這些字之一才算轉會相關。 */
export const TRANSFER_WORDS_ZH =
  /轉會|乳摸|加入|離隊|續約|簽約|合約|自由球員|FA\b|陣容|試訓|交易|買斷|退役/;
export const TRANSFER_WORDS_EN =
  /\bjoin|\bleav|\bsign|\bcontract|\bfree agent|\btransfer|\broster|\bpart(s|ed)? ways|\bre-?sign|\bextension|\bretire|\[sources?\]|\bofficial/i;

/** 依來源與文字判斷狀態；Leaguepedia 的官方異動一律官方、傳言一律傳聞。 */
export function classifyStatus(
  source: TransferNewsSource,
  title: string,
  text = "",
): TransferNewsStatus {
  const all = `${title}\n${text}`;
  if (source === "x" || source === "sheep") {
    if (DENIED_EN.test(all)) return "denied";
    if (RUMOR_EN.test(title)) return "rumor";
    if (OFFICIAL_EN.test(title)) return "official";
    return "rumor";
  }
  if (source === "ptt") {
    if (DENIED_ZH.test(title) || DENIED_ZH.test(text.slice(0, 120))) return "denied";
    // PTT 轉貼隊伍官方貼文也算官方：Welcome、Thank you，或標題是「DK X(…續約)」「GAM FB(…)」這種格式。
    if (OFFICIAL_ZH.test(title.toLowerCase())) return "official";
    if (CONFIRMED_ZH.test(title)) return "confirmed";
    return "rumor";
  }
  return "rumor";
}

/**
 * 文字裡提到的選手與隊伍（每個 ID 只算一次）。`caseSensitive`：英文來源寫選手名大小寫都正確，
 * 選手名只認原樣或全大寫（避免 "set to leave" 對到選手 Leave）；PTT 常打小寫，預設不分。
 */
export function matchEntities(
  text: string,
  dict: readonly EntityKey[],
  { caseSensitive = false }: { caseSensitive?: boolean } = {},
): { players: string[]; teams: string[] } {
  const players = new Set<string>();
  const teams = new Set<string>();
  for (const e of dict) {
    const exact = e.exact || (caseSensitive && e.kind === "player");
    if (e.keys.some((k) => mentions(text, k, exact)))
      (e.kind === "player" ? players : teams).add(e.id);
  }
  return { players: [...players], teams: [...teams] };
}

function mentions(text: string, key: string, forceExact = false): boolean {
  if (!key) return false;
  const exact = forceExact || (key.length <= 3 && key === key.toUpperCase());
  const flags = exact ? "" : "i";
  const escape = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // 大小寫要相同時，全大寫寫法（ZEUS）也算。
  const alts = exact && key !== key.toUpperCase() ? [key, key.toUpperCase()] : [key];
  const body = alts.map(escape).join("|");
  return new RegExp(`(?<![A-Za-z0-9])(?:${body})(?![A-Za-z0-9])`, flags).test(text);
}

/**
 * 傳聞之後被官方異動證實：消息提到的選手在消息日期之後（不含當天：當天的多半是公布後的討論）由官方確認加入消息提到的某支隊伍，
 * 狀態改為 confirmed 並記下對上的異動。官方或謠言的消息不改。
 */
export function markConfirmed(
  items: readonly TransferNewsItem[],
  joins: ReadonlyArray<{ playerId: string; teamId: string; date: string }>,
): TransferNewsItem[] {
  return items.map((item) => {
    if (item.status !== "rumor") return item;
    const day = item.at.slice(0, 10);
    const hit = joins.find(
      (j) => j.date > day && item.players.includes(j.playerId) && item.teams.includes(j.teamId),
    );
    return hit ? { ...item, status: "confirmed", confirmedBy: hit } : item;
  });
}

/** 合併新舊消息：同 ID 以新的為準（狀態可能被證實），依時間新到舊。 */
export function mergeNews(
  previous: readonly TransferNewsItem[],
  incoming: readonly TransferNewsItem[],
): TransferNewsItem[] {
  const byId = new Map(previous.map((i) => [i.id, i]));
  for (const i of incoming) byId.set(i.id, i);
  return [...byId.values()].sort((a, b) => b.at.localeCompare(a.at));
}

/** X 推文的標題：第一行（去掉網址與表情旗幟以外的多餘空白）。 */
export function tweetTitle(text: string): string {
  return (
    text
      .replace(/https?:\/\/\S+/g, "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)[0]
      ?.slice(0, 200) ?? ""
  );
}
