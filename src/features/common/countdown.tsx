"use client";

import { useEffect, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * 開賽倒數（使用者 2026-11-05：取代「比賽尚未開始」的文字）：每秒更新，超過一天顯示天數；
 * 時間已過但尚未開打時顯示「Starting soon」。伺服器端先輸出空白，避免時間不一致的 hydration 警告。
 * 最後 10 秒由 StartCountdown 換成故障特效（ADR-097）。
 */
export function Countdown({ at }: { at: string }) {
  const target = new Date(at).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  if (now === null || Number.isNaN(target)) return <span className="tabular-nums">--:--:--</span>;
  const left = Math.max(0, Math.floor((target - now) / 1000));
  if (left === 0) return <span className="cd-soon">Starting soon</span>;
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  return (
    <span className="inline-block tabular-nums">
      {d > 0 && <>{d}d </>}
      {pad(h)}:{pad(m)}:{pad(s)}
    </span>
  );
}

/**
 * 相對倒數小字（賽程頁「下一場」，使用者 2026-11-05）：in 2d 3h／in 9h 42m／in 12m，每 30 秒更新；
 * 時間已到顯示 starting soon。伺服器端不輸出（避免時間不一致的 hydration 警告）。
 */
export function StartsIn({ at, className = "" }: { at: string; className?: string }) {
  const target = new Date(at).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);
  if (now === null || Number.isNaN(target)) return null;
  const min = Math.max(0, Math.floor((target - now) / 60_000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  const text =
    min === 0 ? "starting soon" : d > 0 ? `in ${d}d ${h}h` : h > 0 ? `in ${h}h ${m}m` : `in ${m}m`;
  return <span className={`tabular-nums ${className}`}>{text}</span>;
}
