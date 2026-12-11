"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import type { BuildPath } from "@/lib/stats/build-paths";
import { BuildPathLabel, PATH_COLOR } from "./build-path-label";

export interface BuildPathTab {
  path: BuildPath;
  /** 使用率文字（例如 1.7%）。 */
  share: string;
  /** 分頁列右側的摘要（路線、勝率、場數）。 */
  summary: ReactNode;
  panel: ReactNode;
}

/**
 * 出裝流派分頁（使用者 2026-12-11 從五種樣張選 A，ADR-518）：點了之後整個出裝區換成該流派。
 * 內容由伺服器先算好一起送來，切換不必重新載入。
 */
export function BuildPathTabs({ tabs, initial }: { tabs: BuildPathTab[]; initial?: BuildPath }) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<BuildPath>(initial ?? tabs[0].path);
  // 換時間範圍後，原本選的流派可能場數不足而消失，退回主流。
  const index = Math.max(
    0,
    tabs.findIndex((t) => t.path === picked),
  );
  const current = tabs[index];

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : e.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    setPicked(tabs[next].path);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div
          ref={list}
          role="tablist"
          aria-label="Build paths"
          onKeyDown={onKeyDown}
          className="flex flex-wrap gap-x-5 gap-y-1"
        >
          {tabs.map((t, i) => {
            const on = i === index;
            return (
              <button
                key={t.path}
                type="button"
                role="tab"
                id={`${id}-tab-${t.path}`}
                aria-selected={on}
                aria-controls={`${id}-panel`}
                tabIndex={on ? 0 : -1}
                onClick={() => setPicked(t.path)}
                className={`inline-flex h-8 cursor-pointer items-center gap-2 transition-opacity duration-200 ${
                  on ? "" : "opacity-55 hover:opacity-100"
                }`}
                style={
                  on
                    ? {
                        textShadow: `0 0 14px color-mix(in oklab, ${PATH_COLOR[t.path]} 55%, transparent)`,
                      }
                    : undefined
                }
              >
                <BuildPathLabel path={t.path} />
                <span className="text-xs text-muted tabular-nums">{t.share}</span>
              </button>
            );
          })}
        </div>
        {current.summary}
      </div>
      <div
        key={current.path}
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${current.path}`}
        className="build-path-in"
      >
        {current.panel}
      </div>
    </div>
  );
}
