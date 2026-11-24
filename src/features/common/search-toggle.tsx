"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "./icons";
import { popIn } from "./pop-motion";
import { Tip } from "./tip";

/**
 * 全站搜尋框（UI_DESIGN 原則 26）：平常只有搜尋圖示，點擊後彈出輸入框（共用 popIn 動畫）。
 * 一律放在篩選列的最右側（`ml-auto`），各頁位置一致。
 * 有輸入內容時保持展開；內容清空後失焦或按 Esc 收回圖示。
 */
export function SearchToggle({
  value,
  onChange,
  label,
  // 輸入框範例字一律英文（使用者 2026-11-06）；label 是螢幕閱讀器用的具體說明。
  placeholder = "Search",
  onEnter,
  width = "w-44",
  className = "",
  clearLabel = "清除搜尋",
}: {
  /** 清除按鈕的無障礙標籤（英文介面傳 Clear search）。 */
  clearLabel?: string;
  value: string;
  onChange: (value: string) => void;
  /** 無障礙標籤，例如「搜尋隊伍」；懸停時展開的文字一律是 Search。 */
  label: string;
  placeholder?: string;
  /** 按 Enter 時（例如 BP 模擬直接選第一位）。 */
  onEnter?: () => void;
  /** 展開後輸入框的寬度。 */
  width?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(value !== "");
  const boxRef = useRef<HTMLLabelElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const expanded = open || value !== "";

  useEffect(() => {
    if (!open || !boxRef.current) return;
    popIn(boxRef.current);
    inputRef.current?.focus();
  }, [open]);

  if (!expanded) {
    return (
      // 懸停時「Search」從圖示右側展開，與篩選列其他圖示一致（使用者 2026-11-06：只有搜尋是浮出很怪）；
      // 要搜尋什麼由展開後輸入框的範例字說明。
      <Tip label="Search">
        <button
          type="button"
          aria-label={label}
          onClick={() => setOpen(true)}
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-muted hover-glow hover:text-foreground focus-visible:text-foreground focus-visible:outline-none ${className}`}
        >
          <Search size={16} aria-hidden="true" />
        </button>
      </Tip>
    );
  }
  return (
    <label
      ref={boxRef}
      className={`flex h-8 origin-right items-center gap-2 rounded-full bg-surface-raised px-3 text-sm text-muted focus-within:text-foreground ${className}`}
    >
      <Search size={15} aria-hidden="true" className="shrink-0" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            onChange("");
            setOpen(false);
          } else if (e.key === "Enter") onEnter?.();
        }}
        onBlur={() => value === "" && setOpen(false)}
        placeholder={placeholder}
        aria-label={label}
        className={`${width} min-w-0 bg-transparent text-foreground placeholder:text-muted focus:outline-none [&::-webkit-search-cancel-button]:hidden`}
      />
      {value && (
        <button
          type="button"
          // 按下時先阻止輸入框失焦，避免清空的同時被 onBlur 收起。
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          aria-label={clearLabel}
          className="text-muted hover:text-foreground"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </label>
  );
}
