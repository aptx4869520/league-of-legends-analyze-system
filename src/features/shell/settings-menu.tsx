"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FONT_SCALES, THEME_LABELS, THEMES } from "@/lib/config/display-settings";
import {
  getFontScale,
  getServerFontScale,
  getServerTheme,
  getTheme,
  setFontScale,
  setThemeAnimated,
  subscribe,
} from "./display-settings-store";
import { popIn } from "@/features/common/pop-motion";
import { Monitor, Moon, Settings, Sun } from "lucide-react";

const THEME_ICONS = { dark: Moon, light: Sun, system: Monitor } as const;

/** 擁有者才看得到的設定分類（朋友會被 Proxy 擋下，就不列出來，ADR-267、272）。 */
const OWNER_LINKS = [
  { href: "/settings/api-keys", label: "API Keys" },
  { href: "/settings/access", label: "Access" },
] as const;

export function SettingsMenu({ owner = false }: { owner?: boolean }) {
  const [open, setOpen] = useState(false);
  const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme);
  const scale = useSyncExternalStore(subscribe, getFontScale, getServerFontScale);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // 彈出效果（UI_DESIGN 原則 24）。
  useEffect(() => {
    if (open && panelRef.current) popIn(panelRef.current);
  }, [open]);

  // 點擊外部或按 Esc 關閉。
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="display-settings"
        aria-label="顯示設定"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover-glow hover:text-foreground"
      >
        {/* 細線齒輪（lucide Settings），與頂部其他細線圖示同一風格（使用者 2026-11-08：ICON 改好一點）；圖形本身置中，不需位移。 */}
        <Settings size={18} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={panelRef}
          id="display-settings"
          className="absolute right-0 z-20 mt-2 w-60 origin-top-right rounded-xl bg-[var(--surface)] p-4 shadow-lg"
        >
          <fieldset>
            <legend className="mb-2 text-xs text-muted">Theme</legend>
            <div className="grid grid-cols-3 gap-1">
              {/* 圖示優先（使用者 2026-11-24）：月亮、太陽、螢幕，名稱懸停才展開；切換時從點擊處圓形擴散。 */}
              {THEMES.map((t) => {
                const Icon = THEME_ICONS[t];
                return (
                  <OptionButton
                    key={t}
                    selected={theme === t}
                    label={THEME_LABELS[t]}
                    onClick={(e) => setThemeAnimated(t, { x: e.clientX, y: e.clientY })}
                  >
                    <span className="inline-flex items-center justify-center">
                      <Icon size={14} aria-hidden="true" />
                      <span aria-hidden="true" className="tip-label">
                        <span>{THEME_LABELS[t]}</span>
                      </span>
                    </span>
                  </OptionButton>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="mt-4">
            <legend className="mb-2 text-xs text-muted">Font Size</legend>
            <div className="grid grid-cols-5 gap-1">
              {FONT_SCALES.map((s) => (
                <OptionButton key={s} selected={scale === s} onClick={() => setFontScale(s)}>
                  {Math.round(s * 100)}%
                </OptionButton>
              ))}
            </div>
          </fieldset>
          {owner && (
            <nav aria-label="設定分類" className="mt-4 grid gap-1">
              {OWNER_LINKS.map((l) => (
                <Link
                  key={l.href}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-md bg-surface-raised px-3 py-2 text-xs text-muted hover:text-foreground"
                >
                  {l.label} →
                </Link>
              ))}
            </nav>
          )}
        </div>
      )}
    </div>
  );
}

function OptionButton({
  selected,
  onClick,
  children,
  label,
}: {
  selected: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
  /** 只有圖示時的無障礙名稱。 */
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
      className={`rounded-md px-1 py-1.5 text-xs tabular-nums ${
        selected ? "glow-on" : "bg-surface-raised text-muted hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
