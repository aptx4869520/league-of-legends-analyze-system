/**
 * 轉會頁的中英文切換（使用者 2026-11-24：只在公開站提供）。
 * 公開站有兩組靜態網址：中文 `/transfers/...`、英文 `/en/transfers/...`；站內版一律中文（lang 預設 zh）。
 * 元件之間用 `lang` 參數傳遞（伺服器元件不能用 React context），文字寫成 `t("中文", "English")`。
 * 消息標題、選手與隊伍名稱是原文，不翻譯。
 */
export type Lang = "zh" | "en";

export const LANGS: readonly Lang[] = ["zh", "en"];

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
    if (want !== ${JSON.stringify(lang)}) {
      const p = location.pathname.replace(/^\\/en(?=\\/transfers)/, "");
      location.replace((want === "en" ? "/en" + p : p) + location.search + location.hash);
    }
  } catch {}
})();`;
