"use client";

import { useEffect, useState, type ReactNode } from "react";
import { COUNTDOWN_TEST_DELAY_MS, heroLit } from "@/lib/live/countdown-glitch";

const LONGEST_WAIT_MS = 3_600_000; // setTimeout 太長會溢位，分段等

/**
 * 系列賽標頭的光暈層（ADR-264）：平常滑過標頭才亮；尚未開賽時，開賽前 1 分鐘自動亮起，
 * 倒數整塊收起後恢復成懸停才亮（使用者 2026-11-09）。開發環境 ?cdtest=1 與倒數用同一個測試時間。
 */
export function HeroGlowLayer({
  at,
  waiting,
  children,
}: {
  /** 表定開賽時間。 */
  at: string;
  /** 尚未開賽（unstarted）才會自動亮。 */
  waiting: boolean;
  children: ReactNode;
}) {
  const [target, setTarget] = useState(() => new Date(at).getTime());
  const [lit, setLit] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    if (!new URLSearchParams(window.location.search).has("cdtest")) return;
    const id = window.setTimeout(() => setTarget(Date.now() + COUNTDOWN_TEST_DELAY_MS), 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!waiting || Number.isNaN(target)) return;
    let id = 0;
    const check = () => {
      const now = Date.now();
      const { lit: on, next } = heroLit(now, target);
      setLit(on);
      if (next !== null) id = window.setTimeout(check, Math.min(next - now, LONGEST_WAIT_MS));
    };
    check();
    return () => {
      window.clearTimeout(id);
      setLit(false);
    };
  }, [target, waiting]);

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 -z-10 transition-opacity duration-1000 ${waiting && lit ? "opacity-100" : "opacity-0 group-hover/hero:opacity-100"}`}
    >
      {children}
    </span>
  );
}
