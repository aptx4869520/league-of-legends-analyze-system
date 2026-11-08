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
  setTheme,
  subscribe,
} from "./display-settings-store";
import { popIn } from "@/features/common/pop-motion";

export function SettingsMenu() {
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
        <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor">
          <path
            fillRule="evenodd"
            d="M8.34 1.8a1 1 0 0 1 .98-.8h1.36a1 1 0 0 1 .98.8l.28 1.42c.47.17.91.42 1.31.72l1.37-.46a1 1 0 0 1 1.18.45l.68 1.18a1 1 0 0 1-.2 1.25l-1.09.96a5.6 5.6 0 0 1 0 1.48l1.09.96a1 1 0 0 1 .2 1.25l-.68 1.18a1 1 0 0 1-1.18.45l-1.37-.46c-.4.3-.84.55-1.31.72l-.28 1.42a1 1 0 0 1-.98.8H9.32a1 1 0 0 1-.98-.8l-.28-1.42a5.6 5.6 0 0 1-1.31-.72l-1.37.46a1 1 0 0 1-1.18-.45l-.68-1.18a1 1 0 0 1 .2-1.25l1.09-.96a5.6 5.6 0 0 1 0-1.48l-1.09-.96a1 1 0 0 1-.2-1.25l.68-1.18a1 1 0 0 1 1.18-.45l1.37.46c.4-.3.84-.55 1.31-.72l.28-1.42ZM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"
            clipRule="evenodd"
          />
        </svg>
      </button>
      {open && (
        <div
          ref={panelRef}
          id="display-settings"
          className="absolute right-0 z-20 mt-2 w-60 origin-top-right rounded-xl bg-[var(--surface)] p-4 shadow-lg"
        >
          <fieldset>
            <legend className="mb-2 text-xs text-muted">主題</legend>
            <div className="grid grid-cols-3 gap-1">
              {THEMES.map((t) => (
                <OptionButton key={t} selected={theme === t} onClick={() => setTheme(t)}>
                  {THEME_LABELS[t]}
                </OptionButton>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-4">
            <legend className="mb-2 text-xs text-muted">字級</legend>
            <div className="grid grid-cols-5 gap-1">
              {FONT_SCALES.map((s) => (
                <OptionButton key={s} selected={scale === s} onClick={() => setFontScale(s)}>
                  {Math.round(s * 100)}%
                </OptionButton>
              ))}
            </div>
          </fieldset>
          <Link
            href="/settings/api-keys"
            onClick={() => setOpen(false)}
            className="mt-4 block rounded-md bg-surface-raised px-3 py-2 text-xs text-muted hover:text-foreground"
          >
            API 金鑰設定 →
          </Link>
        </div>
      )}
    </div>
  );
}

function OptionButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`rounded-md px-1 py-1.5 text-xs tabular-nums ${
        selected ? "glow-on" : "bg-surface-raised text-muted hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}
