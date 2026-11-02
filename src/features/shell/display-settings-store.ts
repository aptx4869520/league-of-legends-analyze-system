import {
  parseFontScale,
  parseTheme,
  STORAGE_KEYS,
  DEFAULT_FONT_SCALE,
  DEFAULT_THEME,
  type FontScale,
  type Theme,
} from "@/lib/config/display-settings";

/**
 * 顯示設定的瀏覽器端 store（供 useSyncExternalStore 使用）。
 * 寫入 localStorage 並同步套用到 <html>；同頁與跨分頁變更都會通知訂閱者。
 */
const CHANGE_EVENT = "lol:display-settings";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 私密瀏覽等情況無法保存；設定仍套用於本次瀏覽。
  }
}

export function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const getTheme = (): Theme => parseTheme(read(STORAGE_KEYS.theme));
export const getFontScale = (): FontScale => parseFontScale(read(STORAGE_KEYS.fontScale));
export const getServerTheme = (): Theme => DEFAULT_THEME;
export const getServerFontScale = (): FontScale => DEFAULT_FONT_SCALE;

export function setTheme(theme: Theme) {
  write(STORAGE_KEYS.theme, theme);
  document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function setFontScale(scale: FontScale) {
  write(STORAGE_KEYS.fontScale, String(scale));
  document.documentElement.style.setProperty("--font-scale", String(scale));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
