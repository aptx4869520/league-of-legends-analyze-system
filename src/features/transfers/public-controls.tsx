"use client";

import { useSyncExternalStore } from "react";
import { Languages, Monitor, Moon, Sun } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import {
  getServerTheme,
  getTheme,
  setThemeAnimated,
  subscribe,
} from "@/features/shell/display-settings-store";
import { THEME_LABELS, type Theme } from "@/lib/config/display-settings";
import { LANG_STORAGE_KEY, baseLang, counterpartPath, type Lang } from "./transfer-i18n";

const THEME_ICON: Record<Theme, typeof Moon> = { dark: Moon, light: Sun, system: Monitor };
const THEME_TIP: Record<Theme, { zh: string; en: string }> = {
  dark: { zh: "Dark：深色", en: "Dark" },
  light: { zh: "Light：淺色", en: "Light" },
  system: { zh: "System：跟隨系統", en: "System: follow your device" },
};

/**
 * 公開站頁首右側（使用者 2026-11-24：只在公開站提供）：中英文切換與 Dark／Light／System 主題。
 * 語言是兩組靜態網址，切換＝整頁換到對應語言的網址，並記住選擇（下次進站自動換過去，見 PUBLIC_LANG_BOOT_SCRIPT）。
 * 主題沿用站內的顯示設定（localStorage `lol.theme`，繪製前由根版面的 boot script 套用，不會閃爍）。
 */
export function PublicControls({ lang: full }: { lang: Lang }) {
  const lang = baseLang(full);
  const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme);
  const en = lang === "en";
  const switchLang = (to: Lang) => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, to);
    } catch {
      // 無法保存時仍照常換頁。
    }
    if (to === lang) return;
    const { pathname, search, hash } = window.location;
    // 公開站是純靜態網站，沒有 Next 的 RSC 回應，只能整頁換頁（同 TransferViews 換賽區）。
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`${counterpartPath(pathname, to)}${search}${hash}`);
  };
  return (
    <div className="ml-auto flex items-center gap-1">
      <div
        role="group"
        aria-label={en ? "Language" : "語言"}
        className="flex items-center gap-0.5 rounded-full px-1"
      >
        <Languages size={13} aria-hidden="true" className="mr-0.5 text-muted" />
        {(["zh", "en"] as const).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={lang === l}
            onClick={() => switchLang(l)}
            className={`flex h-7 cursor-pointer items-center rounded-full px-2 text-xs ${
              lang === l ? "glow-on text-foreground" : "hover-glow text-muted"
            }`}
          >
            {l === "zh" ? "中文" : "EN"}
          </button>
        ))}
      </div>
      <span aria-hidden="true" className="mx-1 h-4 v-rule" />
      <div role="group" aria-label="Theme" className="flex items-center gap-0.5">
        {(["dark", "light", "system"] as const).map((t) => {
          const Icon = THEME_ICON[t];
          return (
            <Tip key={t} label={en ? THEME_TIP[t].en : THEME_TIP[t].zh} mode="float" align="right">
              <button
                type="button"
                aria-pressed={theme === t}
                aria-label={THEME_LABELS[t]}
                onClick={(e) => setThemeAnimated(t, { x: e.clientX, y: e.clientY })}
                className={`flex size-7 cursor-pointer items-center justify-center rounded-full ${
                  theme === t ? "glow-on text-foreground" : "hover-glow text-muted"
                }`}
              >
                <Icon size={14} aria-hidden="true" />
              </button>
            </Tip>
          );
        })}
      </div>
    </div>
  );
}
