"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Scale, X } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

/**
 * 排行頁勾選兩列進比對頁（ADR-188）。選擇存在這個分頁的記憶體裡，切換賽區、路線、分類時保留；
 * 隊伍與選手各自計算，換另一種時清掉。最多兩個，選第三個時取代最早的。
 */
type Kind = "team" | "player" | "champion";
interface Picked {
  id: string;
  label: string;
}
let state: { kind: Kind | null; picked: Picked[] } = { kind: null, picked: [] };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => state;
const serverSnapshot = () => state;

function toggle(kind: Kind, item: Picked) {
  const list = state.kind === kind ? state.picked : [];
  const has = list.some((p) => p.id === item.id);
  const picked = has ? list.filter((p) => p.id !== item.id) : [...list, item].slice(-2);
  state = { kind: picked.length ? kind : null, picked };
  emit();
}

/** 每列名稱旁的「加入比對」：滑過列才出現，選中後常駐並亮起。 */
export function CompareToggle({ kind, id, label }: { kind: Kind; id: string; label: string }) {
  const s = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const on = s.kind === kind && s.picked.some((p) => p.id === id);
  return (
    <Tip label={on ? "Remove from compare" : "Add to compare"} mode="float">
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${on ? "Remove" : "Add"} ${label} ${on ? "from" : "to"} compare`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          toggle(kind, { id, label });
        }}
        className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full transition-opacity focus-visible:opacity-100 ${
          on
            ? "glow-on opacity-100"
            : "text-muted opacity-0 group-hover/rank:opacity-100 hover:text-foreground"
        }`}
      >
        <Scale size={14} aria-hidden="true" />
      </button>
    </Tip>
  );
}

/** 頁面底部的比對列：顯示已選的項目，選滿兩個時可前往比對頁。 */
export function CompareTray() {
  const s = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  if (!s.kind || s.picked.length === 0) return null;
  const [a, b] = s.picked;
  const base =
    s.kind === "team"
      ? "/compare/teams"
      : s.kind === "champion"
        ? "/compare/champions"
        : "/compare/players";
  const href = `${base}?a=${encodeURIComponent(a.id)}${b ? `&b=${encodeURIComponent(b.id)}` : ""}`;
  return (
    <div
      role="region"
      aria-label="Compare"
      className="motion-card fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-surface-raised/95 py-1.5 pr-1.5 pl-3 text-sm shadow-xl ring-1 shadow-black/50 ring-border backdrop-blur-sm"
    >
      <Scale size={15} aria-hidden="true" className="text-muted" />
      {[a, b].map((p, i) =>
        p ? (
          <span key={p.id} className="flex items-center gap-1">
            <span className={i === 0 ? "text-blue-side" : "text-red-side"}>{p.label}</span>
            <button
              type="button"
              aria-label={`Remove ${p.label}`}
              onClick={() => toggle(s.kind!, p)}
              className="rounded-full p-0.5 text-muted hover:text-foreground"
            >
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        ) : (
          <span key="empty" className="text-xs text-muted">
            + one more
          </span>
        ),
      )}
      <Link
        href={href}
        className={`rounded-full px-3 py-1 text-xs font-medium ${b ? "glow-on" : "text-muted hover:text-foreground"}`}
      >
        Compare
      </Link>
    </div>
  );
}

/** 隊伍頁／選手頁的比對入口（ADR-188）：只有圖示，懸停展開名稱（UI_DESIGN 第 11 條）。 */
export function CompareLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label="Compare"
      className="hover-glow inline-flex h-8 shrink-0 items-center rounded-full px-2 text-muted hover:text-foreground"
    >
      <Scale size={15} aria-hidden="true" />
      <span aria-hidden="true" className="tip-label">
        <span>Compare</span>
      </span>
    </Link>
  );
}

/**
 * 精簡列上的比對入口（ADR-370／372）：捲動後標頭收起、原本的比對圖示跟著消失，精簡列第一個區塊圖示後面放這個；
 * 樣式與同排的區塊圖示一致（h-7、懸停展開名稱）。
 */
export function CompareJumpLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label="Compare"
      className="inline-flex h-7 items-center rounded-full px-1.5 text-muted hover-glow hover:text-foreground"
    >
      <Scale size={16} aria-hidden="true" />
      <span aria-hidden="true" className="tip-label">
        <span>Compare</span>
      </span>
    </Link>
  );
}
