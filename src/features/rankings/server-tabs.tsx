"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Server } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

/**
 * 段位組成的伺服器切換（使用者 2026-11-26：各伺服器一張卡改成一張卡、上方切換伺服器）。
 * 內容由伺服器端先算好（panes 與 tabs 同順序），這裡只切換顯示；選擇記在這台瀏覽器（localStorage）。
 */
const KEY = "lol.tierMixServer";

/**
 * 卡片上方的分頁切換（段位組成依伺服器、冠亞季軍依賽區共用，使用者 2026-11-26）。
 * lead：最左邊的圖示（預設伺服器圖示）；tab.label 可以是文字或 Logo，count 是旁邊的小數字（可省略）。
 */
export function ServerTabs({
  tabs,
  panes,
  storageKey = KEY,
  ariaLabel = "伺服器",
  lead,
  center = false,
}: {
  tabs: Array<{ key: string; label: ReactNode; title?: string; players?: number }>;
  panes: ReactNode[];
  storageKey?: string;
  ariaLabel?: string;
  /** null＝不放前導圖示；省略＝伺服器圖示。 */
  lead?: ReactNode | null;
  /** 分頁置中（賽區 Logo 切換用）。 */
  center?: boolean;
}) {
  const [active, setActive] = useState(tabs[0]?.key ?? "");
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved && tabs.some((x) => x.key === saved)) setActive(saved);
      } catch {
        // 讀不到時維持預設（人數最多的伺服器）。
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [tabs, storageKey]);
  const index = Math.max(
    0,
    tabs.findIndex((t) => t.key === active),
  );
  return (
    <div className="rounded-xl bg-surface p-4">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`mb-3 flex items-center gap-1 text-xs ${center ? "justify-center gap-3" : ""}`}
      >
        {/* 最左邊伺服器圖示、懸停才出現「Server」（使用者 2026-11-26，圖示優先；地球圖示已代表賽區篩選，不重用）。 */}
        {lead === undefined ? (
          <Tip label="Server" mode="float" nowrap className="mr-0.5 text-muted">
            <Server size={14} aria-hidden="true" />
          </Tip>
        ) : (
          lead
        )}
        {tabs.map((t) => {
          const on = t.key === tabs[index].key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-label={t.title}
              aria-selected={on}
              onClick={() => {
                setActive(t.key);
                try {
                  localStorage.setItem(storageKey, t.key);
                } catch {
                  // 寫不進去也不影響切換。
                }
              }}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 ${
                on ? "glow-on text-foreground" : "text-muted hover-glow hover:text-foreground"
              }`}
            >
              <span className="flex items-center font-semibold">{t.label}</span>
              {t.players !== undefined && (
                <span className="tabular-nums opacity-70">{t.players}</span>
              )}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" key={tabs[index].key} className="motion-rise">
        {panes[index]}
      </div>
    </div>
  );
}
