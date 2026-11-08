/** 符文系代表色（遊戲用戶端符文頁的主色）；名稱漸層、選中光暈、總覽欄底色由此推導。 */
export const STYLE_COLORS: Record<number, string> = {
  8000: "#c8aa6e", // 精準
  8100: "#d44242", // 征服
  8200: "#9faafc", // 巫術
  8300: "#49aab9", // 啟示
  8400: "#a1d586", // 意志
};

export const styleColor = (id: number | null | undefined) =>
  (id && STYLE_COLORS[id]) || "var(--accent)";

/** 名稱漸層：代表色淡到偏白（使用者 2026-11-05）。 */
export const styleGradient = (id: number | null | undefined) => {
  const c = styleColor(id);
  return `linear-gradient(90deg, ${c}, color-mix(in oklab, ${c} 45%, white))`;
};
