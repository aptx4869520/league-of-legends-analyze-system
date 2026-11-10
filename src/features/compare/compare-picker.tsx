"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, RefreshCw, Search } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { popIn } from "@/features/common/pop-motion";
import { matchesQuery } from "@/features/schedule/team-search";
import type { CompareOption } from "@/server/services/compare/compare-service";

const MAX = 8;

/**
 * 比對頁挑選隊伍／選手（ADR-188）：點開後輸入名稱，選了就換掉這一邊、其他參數不變（網址可分享）。
 * 名單由伺服器一次給（隊伍約 260、選手約 2,200 筆，只帶 ID、名稱、簡稱）。
 */
export function ComparePicker({
  options,
  side,
  current,
  base,
  params,
  placeholder,
  trigger,
}: {
  options: CompareOption[];
  side: "a" | "b";
  /** 目前這一邊的名稱；還沒選時為 null。 */
  current: string | null;
  /** 比對頁路徑，例如 /compare/teams。 */
  base: string;
  /** 目前網址的參數（a、b、y）。 */
  params: Record<string, string>;
  placeholder: string;
  /**
   * 自訂按鈕內容（例如隊伍 Logo，使用者 2026-11-10，ADR-336）：點它開啟清單，
   * 向下箭頭平常隱藏、展開時才出現。省略時用「Change」文字按鈕。
   */
  trigger?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (boxRef.current) popIn(boxRef.current);
    inputRef.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const other = params[side === "a" ? "b" : "a"];
  const found = (query.trim() ? options.filter((o) => matchesQuery(o.search, query)) : options)
    .filter((o) => o.id !== other)
    .slice(0, MAX);
  const pick = (id: string) => {
    const q = new URLSearchParams({ ...params, [side]: id });
    setOpen(false);
    setQuery("");
    router.push(`${base}?${q.toString()}`);
  };

  return (
    <div ref={ref} className="relative">
      {trigger ? (
        <Tip label="Change" mode="float">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={current ? `Change: ${current}` : placeholder}
            onClick={() => setOpen((v) => !v)}
            className="hover-glow relative flex cursor-pointer items-center rounded-lg"
          >
            {trigger}
            {/* 向下箭頭只在展開時出現，放在 Logo 下緣、不佔版面。 */}
            <ChevronDown
              size={12}
              aria-hidden="true"
              className={`absolute -bottom-3.5 left-1/2 -translate-x-1/2 text-muted transition-opacity duration-200 ${open ? "opacity-100" : "opacity-0"}`}
            />
          </button>
        </Tip>
      ) : current ? (
        // 已選但沒有頭像可當按鈕時：只放圖示，「Change」懸停才出現（使用者 2026-11-10）。
        <Tip label="Change" mode="float">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={`Change: ${current}`}
            onClick={() => setOpen((v) => !v)}
            className="hover-glow flex rounded-full p-1.5 text-muted"
          >
            <RefreshCw size={14} aria-hidden="true" />
          </button>
        </Tip>
      ) : (
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className={`hover-glow inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs ${current ? "text-muted" : "text-foreground"}`}
        >
          {placeholder}
          <ChevronDown size={12} aria-hidden="true" className={open ? "rotate-180" : ""} />
        </button>
      )}
      {open && (
        <div
          ref={boxRef}
          className={`absolute top-full z-40 ${trigger ? "mt-4" : "mt-1"} w-64 rounded-lg bg-surface-raised p-1 shadow-xl ring-1 shadow-black/40 ring-border ${side === "a" ? "left-0 origin-top-left" : "right-0 origin-top-right"}`}
        >
          <label className="flex items-center gap-2 px-2 py-1.5 text-xs text-muted">
            <Search size={14} aria-hidden="true" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && found[0]) pick(found[0].id);
              }}
              placeholder={placeholder}
              aria-label={placeholder}
              className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted"
            />
          </label>
          <ul role="listbox" aria-label={placeholder} className="max-h-72 overflow-y-auto">
            {found.map((o) => (
              <li key={o.id} role="option" aria-selected={false}>
                <button
                  type="button"
                  onClick={() => pick(o.id)}
                  className="hover-glow flex w-full items-baseline gap-2 rounded-md px-3 py-1.5 text-left text-xs"
                >
                  <span className="text-foreground">{o.label}</span>
                  {o.hint && <span className="text-muted">{o.hint}</span>}
                </button>
              </li>
            ))}
            {found.length === 0 && <li className="px-3 py-1.5 text-xs text-muted">No results</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
