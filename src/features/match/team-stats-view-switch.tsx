"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeftRight, Table2 } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

type View = "mirror" | "table";
const KEY = "series-team-stats-view";

/**
 * Team Stats 的檢視切換（使用者 2026-11-10，ADR-331）：左右鏡像比例條，或每隊一列的數字表。
 * 兩種內容都由伺服器先算好，這裡只切換顯示；選擇記在這台瀏覽器（localStorage）。
 */
export function TeamStatsViewSwitch({
  scope,
  left,
  right,
  mirror,
  table,
}: {
  /** 範圍文字與完整比對連結，放在切換按鈕旁。 */
  scope: ReactNode;
  /** 兩隊標頭（隊名、Logo）：鏡像檢視才顯示，表格裡每列已有隊名。 */
  left: ReactNode;
  right: ReactNode;
  mirror: ReactNode;
  table: ReactNode;
}) {
  const [view, setView] = useState<View>("mirror");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === "table" || saved === "mirror") setView(saved);
    } catch {
      // 私密模式等讀不到時維持預設。
    }
  }, []);
  const pick = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      // 寫不進去也不影響切換。
    }
  };
  const button = (v: View, label: string, icon: ReactNode) => (
    <Tip label={label} mode="float">
      <button
        type="button"
        onClick={() => pick(v)}
        aria-pressed={view === v}
        aria-label={label}
        className={`flex h-7 items-center rounded-full px-1.5 ${view === v ? "glow-on" : "text-muted hover:text-foreground"}`}
      >
        {icon}
      </button>
    </Tip>
  );
  const center = (
    <span className="flex items-center gap-2 text-xs text-muted">
      {scope}
      <span role="group" aria-label="檢視" className="flex items-center gap-0.5">
        {button("mirror", "Mirror", <ArrowLeftRight size={14} aria-hidden="true" />)}
        {button("table", "Table", <Table2 size={14} aria-hidden="true" />)}
      </span>
    </span>
  );
  return (
    <div>
      {view === "mirror" ? (
        <>
          <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-sm">
            {left}
            {center}
            {right}
          </div>
          {mirror}
        </>
      ) : (
        <>
          <div className="mb-4 flex justify-center">{center}</div>
          {table}
        </>
      )}
    </div>
  );
}
