/**
 * 轉會頁的中英文切換（使用者 2026-11-24：只在公開站提供）。
 * 公開站有兩組靜態網址：中文 `/transfers/...`、英文 `/en/transfers/...`；站內版一律中文（lang 預設 zh）。
 * 元件之間用 `lang` 參數傳遞（伺服器元件不能用 React context），文字寫成 `t("中文", "English")`。
 * 消息標題、選手與隊伍名稱是原文，不翻譯。
 */
/**
 * zh＝站內版（中文說明、英文標籤，UI 原則 36）；zh-all＝公開站中文版（使用者 2026-11-24：標籤也翻成中文）；
 * en＝公開站英文版。
 */
export type Lang = "zh" | "zh-all" | "en";

export const LANGS: readonly Lang[] = ["zh", "en"];

/** 網址與切換按鈕用的語言（zh-all 也算中文）。 */
export const baseLang = (lang: Lang): "zh" | "en" => (lang === "en" ? "en" : "zh");

/** 公開站中文版的標籤翻譯（英文標籤 → 中文）；沒列到的維持原文。 */
const LABEL_ZH: Record<string, string> = {
  New: "新加入",
  Stays: "續留",
  "Contract ended": "合約到期",
  Unannounced: "未宣布",
  "May leave": "可能轉會",
  Rumor: "傳聞",
  Left: "離隊",
  "Re-signed": "續約",
  Incoming: "換誰",
  Outgoing: "去哪",
  "Next Season": "新賽季",
  Destination: "去向",
  "Transfer window": "轉會期",
  Official: "官方",
  Confirmed: "證實",
  Denied: "謠言",
  News: "轉會消息",
  "Free Agents": "自由球員",
  Rating: "評分",
  Honors: "成就",
  Contract: "合約",
  From: "來自",
  Tenure: "在隊",
  Joined: "加入",
  Pool: "英雄數",
  Age: "年齡",
  Exp: "年資",
  "Win%": "勝率",
  Roster: "戰隊評分",
  Transfer: "轉會評分",
  Avg: "平均",
  Coach: "教練",
  Staff: "其他教練",
  "Team transfer score": "隊伍轉會評分",
  "Show less": "收合",
  "Roster set": "陣容已確定",
  "All tags": "全部分類",
  Top: "上路",
  Jungle: "打野",
  Mid: "中路",
  Bot: "下路",
  Support: "輔助",
  "Head Coach": "主教練",
  "BP Coach": "BP 教練",
  Signed: "簽約",
  "Under contract": "合約中",
  Released: "合約內離隊",
  Historical: "歷年",
  games: "場",
};

/** 標籤：公開站中文版翻成中文，其他維持英文。 */
export const lab = (en: string, lang: Lang = "zh") =>
  lang === "zh-all" ? (LABEL_ZH[en] ?? en) : en;

/**
 * 懸停說明開頭的英文標籤（例如「Rumor：傳言…」）在公開站中文版換成中文（「傳聞：傳言…」）；
 * 說明裡其他提到 Incoming／Outgoing 的地方一起換。
 */
export const zhTip = (text: string, lang: Lang = "zh") =>
  lang !== "zh-all"
    ? text
    : text
        .replace(/^([A-Za-z][A-Za-z -]*?)：/, (_, k: string) => `${LABEL_ZH[k] ?? k}：`)
        .replace(/\bIncoming\b/g, LABEL_ZH.Incoming)
        .replace(/\bOutgoing\b/g, LABEL_ZH.Outgoing);

/** 「+N more」：公開站中文版寫「還有 N 項」。 */
export const moreLabel = (n: number, lang: Lang = "zh") =>
  lang === "zh-all" ? `還有 ${n} 項` : `+${n} more`;

/** 依語言挑字串：`const t = tr(lang); t("中文", "English")`。 */
export const tr =
  (lang: Lang = "zh") =>
  (zh: string, en: string): string =>
    lang === "en" ? en : zh;

/** 公開站各語言的路徑前綴。 */
export const publicBase = (lang: Lang) => (lang === "en" ? "/en/transfers" : "/transfers");

/** 瀏覽器記住的語言（公開站切換時寫入，下次進站自動換到同一種語言）。 */
export const LANG_STORAGE_KEY = "lol.transfers.lang";

/** 中文路徑 ↔ 英文路徑（/transfers/... ↔ /en/transfers/...），保留其餘路徑與查詢字串。 */
export function counterpartPath(pathname: string, to: Lang): string {
  const zhPath = pathname.replace(/^\/en(?=\/transfers)/, "");
  return to === "en" ? `/en${zhPath}` : zhPath;
}

/**
 * 公開站的語言開機腳本（繪製前執行）：設定 <html lang>；
 * 記住的語言和目前網址不同時整頁換過去（沒選過時，瀏覽器語言不是中文就換到英文版）。
 */
export const publicLangBootScript = (lang: Lang) => `(() => {
  try {
    document.documentElement.lang = ${JSON.stringify(lang === "en" ? "en" : "zh-Hant-TW")};
    let want = localStorage.getItem(${JSON.stringify(LANG_STORAGE_KEY)});
    if (want !== "zh" && want !== "en") want = /^zh/i.test(navigator.language || "") ? "zh" : "en";
    if (want !== ${JSON.stringify(baseLang(lang))}) {
      const p = location.pathname.replace(/^\\/en(?=\\/transfers)/, "");
      location.replace((want === "en" ? "/en" + p : p) + location.search + location.hash);
    }
  } catch {}
})();`;
