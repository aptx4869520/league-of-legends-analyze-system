/** 顯示設定（⚙ 選單）。存於瀏覽器本機，套用為 html 屬性與 CSS 變數。 */
export const THEMES = ["dark", "light", "system"] as const;
export type Theme = (typeof THEMES)[number];

/** 設定選單的標籤用英文（UI_DESIGN 第 36 條，使用者 2026-11-08）。 */
export const THEME_LABELS: Record<Theme, string> = {
  dark: "Dark",
  light: "Light",
  system: "System",
};

export const FONT_SCALES = [0.9, 1, 1.1, 1.25, 1.5] as const;
export type FontScale = (typeof FONT_SCALES)[number];

export const DEFAULT_THEME: Theme = "dark";
export const DEFAULT_FONT_SCALE: FontScale = 1;

export const STORAGE_KEYS = {
  theme: "lol.theme",
  fontScale: "lol.fontScale",
} as const;

export function parseTheme(value: unknown): Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value)
    ? (value as Theme)
    : DEFAULT_THEME;
}

export function parseFontScale(value: unknown): FontScale {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && (FONT_SCALES as readonly number[]).includes(n)
    ? (n as FontScale)
    : DEFAULT_FONT_SCALE;
}

/**
 * 在第一次繪製前套用設定，避免主題閃爍。
 * 以字串形式注入 <head>；邏輯必須與 parseTheme／parseFontScale 一致。
 */
export const DISPLAY_SETTINGS_BOOT_SCRIPT = `(() => {
  try {
    const d = document.documentElement;
    const t = localStorage.getItem(${JSON.stringify(STORAGE_KEYS.theme)});
    d.dataset.theme = ${JSON.stringify(THEMES)}.includes(t) ? t : ${JSON.stringify(DEFAULT_THEME)};
    const s = Number(localStorage.getItem(${JSON.stringify(STORAGE_KEYS.fontScale)}));
    if (${JSON.stringify(FONT_SCALES)}.includes(s)) d.style.setProperty("--font-scale", String(s));
  } catch {}
})();`;
