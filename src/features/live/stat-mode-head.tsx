"use client";

import { useState, useSyncExternalStore } from "react";
import { Tip } from "@/features/common/tip";
import {
  availableModes,
  STAT_COLUMNS,
  type StatColumn,
  type StatContext,
  type StatMode,
} from "@/lib/live/stat-modes";

/** 這台瀏覽器選的算法（欄位 → 算法 id）：換局、換比賽都維持，藍紅兩張表共用。 */
const STORAGE_KEY = "lolas.live-stat-modes.v1";
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "{}";
  } catch {
    return "{}";
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function parse(raw: string): Partial<Record<StatColumn, string>> {
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === "object" ? (v as Partial<Record<StatColumn, string>>) : {};
  } catch {
    return {};
  }
}

export interface ColumnMode {
  mode: StatMode;
  all: StatMode[];
}

/**
 * 每個可切換欄位目前的算法。選過的算法這局資料不足時退回第一個可用的；伺服器端一律用預設，
 * 水合後才讀瀏覽器紀錄（切換過的欄位載入時可能閃一下）。
 */
export function useStatModes(ctx: StatContext) {
  const raw = useSyncExternalStore(subscribe, read, () => "{}");
  const chosen = parse(raw);
  // 只有使用者剛點過的欄位播動畫，載入頁面與切換局數不播。
  const [rolled, setRolled] = useState<StatColumn | null>(null);
  // 每點一次加一：小點用它當 key 重播「亮起再淡出」。
  const [rollCount, setRollCount] = useState(0);
  // 切換前的算法：動畫 B 要同時畫出舊值往下滑出（ADR-276）。
  const [rolledFrom, setRolledFrom] = useState<string | null>(null);
  const modes = {} as Partial<Record<StatColumn, ColumnMode>>;
  for (const col of STAT_COLUMNS) {
    const all = availableModes(col, ctx);
    if (all.length === 0) continue;
    modes[col] = { all, mode: all.find((m) => m.id === chosen[col]) ?? all[0] };
  }
  const cycle = (col: StatColumn) => {
    const c = modes[col];
    if (!c || c.all.length < 2) return;
    const next = c.all[(c.all.indexOf(c.mode) + 1) % c.all.length];
    setRolled(col);
    setRolledFrom(c.mode.id);
    setRollCount((n) => n + 1);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parse(read()), [col]: next.id }));
    } catch {
      // 無法儲存時這次不生效。
    }
    listeners.forEach((l) => l());
  };
  return { modes, cycle, rolled, rollCount, rolledFrom };
}

/**
 * 可切換的表頭：點一下換下一種算法，右側小點（點擊時才短暫出現）是目前第幾種；只有一種算法時就是一般表頭。
 * 按鈕不畫框，懸停用文字微光，說明按下即隱藏（UI_DESIGN 原則 10、34）。
 */
export function StatModeHead({
  column,
  onCycle,
  flash = 0,
  align = "left",
  className = "",
}: {
  column: ColumnMode | undefined;
  onCycle: () => void;
  /** 這一欄剛被點的次數（0＝沒點過）：變了就重播小點的亮起與淡出。 */
  flash?: number;
  align?: "left" | "right";
  className?: string;
}) {
  if (!column) return null;
  const { mode, all } = column;
  if (all.length < 2) {
    return (
      <th className={`font-normal ${className}`}>
        <Tip label={mode.tip} mode="float" align={align}>
          {mode.head}
        </Tip>
      </th>
    );
  }
  const label = `${mode.tip}。點標題切換：${all.map((m) => (m === mode ? `【${m.name}】` : m.name)).join(" → ")}`;
  return (
    <th className={`font-normal ${className}`}>
      <button
        type="button"
        onClick={onCycle}
        aria-label={label}
        className="hover-glow relative inline-flex cursor-pointer items-center"
      >
        <Tip label={label} mode="float" align={align}>
          {mode.head}
        </Tip>
        {/* 小點直排在標題右側、不佔版面（使用者 2026-11-09：放下面太擠）：表頭高度與一般欄相同，標題仍對齊下方數字。
            平常隱藏，點標題才亮起、幾秒後淡出（ADR-272）。 */}
        <span
          key={flash}
          aria-hidden="true"
          className={`absolute top-1/2 left-full ml-1 flex -translate-y-1/2 flex-col gap-0.5 opacity-0 ${flash ? "stat-dots-flash" : ""}`}
        >
          {all.map((m) => (
            <span
              key={m.id}
              className={`size-[3px] rounded-full ${m === mode ? "bg-foreground/70" : "bg-foreground/20"}`}
            />
          ))}
        </span>
      </button>
    </th>
  );
}
