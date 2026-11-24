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

/**
 * 切換主題並播過場動畫（使用者 2026-11-24：全站 Dark／Light／System 切換時有動畫）：
 * 用 View Transitions，新主題從點擊的位置以圓形擴散蓋過舊畫面（`globals.css` 的 theme-reveal）；
 * 瀏覽器不支援時直接切換。origin 是點擊位置（視窗座標）。
 */
export function setThemeAnimated(theme: Theme, origin?: { x: number; y: number }) {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };
  if (!doc.startViewTransition || theme === getTheme()) {
    setTheme(theme);
    return;
  }
  const root = document.documentElement;
  const x = origin?.x ?? window.innerWidth - 40;
  const y = origin?.y ?? 20;
  // 圓的半徑要蓋到離點擊位置最遠的角。
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  root.style.setProperty("--theme-x", `${x}px`);
  root.style.setProperty("--theme-y", `${y}px`);
  root.style.setProperty("--theme-r", `${r}px`);
  root.classList.add("theme-switching");
  doc
    .startViewTransition(() => setTheme(theme))
    .finished.finally(() => root.classList.remove("theme-switching"));
}

export function setFontScale(scale: FontScale) {
  write(STORAGE_KEYS.fontScale, String(scale));
  document.documentElement.style.setProperty("--font-scale", String(scale));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
