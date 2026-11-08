"use client";

import { useState, type ReactNode, type TransitionEvent } from "react";

const AXIS = {
  // class 要寫完整字串，Tailwind 才掃得到。
  x: {
    base: "grid transition-[grid-template-columns,opacity] duration-300 ease-out starting:grid-cols-[0fr] starting:opacity-0",
    open: "grid-cols-[1fr] opacity-100",
    closed: "grid-cols-[0fr] opacity-0",
  },
  y: {
    base: "grid transition-[grid-template-rows,opacity] duration-300 ease-out starting:grid-rows-[0fr] starting:opacity-0",
    open: "grid-rows-[1fr] opacity-100",
    closed: "grid-rows-[0fr] opacity-0",
  },
} as const;

/**
 * 原地展開收合（使用者 2026-11-07）：進場與退場都有動態，收起時不是瞬間消失。
 * 動態跑完才移除，不留空位；只在動態期間裁切內容，裡面的下拉選單才不會被切掉。
 */
export function ExpandPanel({
  open,
  axis,
  className = "",
  children,
}: {
  open: boolean;
  /** x：往右展開；y：往下展開。 */
  axis: "x" | "y";
  className?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [settled, setSettled] = useState(open);
  if (open && !mounted) setMounted(true);
  if (!open && settled) setSettled(false);
  if (!mounted) return null;

  const onEnd = (e: TransitionEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.propertyName !== "opacity") return;
    if (open) setSettled(true);
    else setMounted(false);
  };
  const a = AXIS[axis];
  return (
    <div
      inert={!open}
      onTransitionEnd={onEnd}
      className={`${a.base} ${open ? a.open : a.closed} ${className}`}
    >
      <div className={`min-w-0 min-h-0 ${settled ? "overflow-visible" : "overflow-hidden"}`}>
        {children}
      </div>
    </div>
  );
}
