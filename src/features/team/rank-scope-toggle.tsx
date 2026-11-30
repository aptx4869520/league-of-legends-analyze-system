"use client";

/**
 * 隊伍頁名單的名次切換（使用者 2026-11-25）：全球同路名次 ↔ 只算聯賽內的同路名次。
 * 一個開關控制整個名單：在目標區塊設 data-scope（卡片用 group-data 顯示對應的名次），
 * 切換時數字從舊值跳動計數到新值（使用者 2026-11-25 選 E）。
 */
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Tip } from "@/features/common/tip";

type Scope = "global" | "league";

const STORAGE_KEY = "lol.rankScope";
const EVENT = "lol-rank-scope";

function readScope(): Scope {
  try {
    return localStorage.getItem(STORAGE_KEY) === "league" ? "league" : "global";
  } catch {
    return "global";
  }
}
function writeScope(next: Scope) {
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}
function subscribeScope(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
const running = new WeakMap<HTMLElement, number>();

/** 把 node 的數字從 from 跑到它的最終值（記在 data-value，保留小數位數）；任一端不是數字就不動。 */
function countUp(node: HTMLElement, from: number) {
  const target = (node.dataset.value ??= node.textContent ?? "");
  const to = Number(target);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return;
  const decimals = target.includes(".") ? target.split(".")[1].length : 0;
  cancelAnimationFrame(running.get(node) ?? 0);
  const start = performance.now();
  const tick = (t: number) => {
    const p = Math.min(1, (t - start) / 500);
    const e = 1 - (1 - p) ** 3;
    node.textContent = p < 1 ? (from + (to - from) * e).toFixed(decimals) : target;
    if (p < 1) running.set(node, requestAnimationFrame(tick));
  };
  running.set(node, requestAnimationFrame(tick));
}

export function RankScopeToggle({
  targetId,
  globalIcon,
  leagueIcon,
  leagueLabel,
}: {
  targetId: string;
  globalIcon: ReactNode;
  leagueIcon: ReactNode;
  leagueLabel: string;
}) {
  // 記住上次的選擇（使用者 2026-11-25：選手頁隊友預設跟隨隊伍頁名單，也能各自再改）：存在 localStorage，
  // 伺服器端與讀不到時用全球；目標區塊的 data-scope 跟著它。
  const scope = useSyncExternalStore(subscribeScope, readScope, () => "global" as Scope);
  useEffect(() => {
    const el = document.getElementById(targetId);
    if (el) el.dataset.scope = scope;
  }, [scope, targetId]);
  const choose = (next: Scope) => {
    if (next === scope) return;
    writeScope(next);
    const el = document.getElementById(targetId);
    if (!el) return;
    el.dataset.scope = next;
    // 數字跳動計數（使用者 2026-11-25 選 E）：每張卡的同一項數字（data-num），從切換前看得到的值
    // 跑到切換後的值，0.5 秒 ease-out；「–」或 Perfect 這類非數字直接換。
    el.querySelectorAll<HTMLElement>("[data-rank-card]").forEach((card) => {
      const all = [...card.querySelectorAll<HTMLElement>("[data-num]")];
      for (const key of new Set(all.map((n) => n.dataset.num!))) {
        const pair = all.filter((n) => n.dataset.num === key);
        const shown = pair.find((n) => n.offsetParent !== null);
        const hidden = pair.find((n) => n !== shown);
        if (!shown || !hidden) continue;
        countUp(shown, Number(hidden.dataset.value ?? hidden.textContent));
      }
    });
  };
  // 說明改成懸停浮出（使用者 2026-11-25：不要按鈕旁展開文字），按下即隱藏由 Tip 處理。
  const item = (s: Scope, icon: ReactNode, label: string) => (
    <Tip key={s} label={label} mode="float" nowrap align="right">
      <button
        type="button"
        onClick={() => choose(s)}
        aria-pressed={scope === s}
        aria-label={label}
        className={`inline-flex h-7 items-center rounded-full px-2 ${scope === s ? "glow-on" : "text-muted hover-glow hover:text-foreground"}`}
      >
        {icon}
      </button>
    </Tip>
  );
  return (
    // order-1 排到標題細線（section-label::after）後面，切換鈕靠右（使用者 2026-11-25）。
    <span role="group" aria-label="Rank scope" className="order-1 ml-2 flex items-center gap-0.5">
      {/* 標籤用英文（使用者 2026-11-25）。 */}
      {item("global", globalIcon, "Global Rank")}
      {item("league", leagueIcon, `${leagueLabel} Rank`)}
    </span>
  );
}
