"use client";

import { useSeriesGame } from "@/features/live/series-game-context";

/**
 * 精簡列的局數切換（使用者 2026-11-06）：總覽分頁捲到該局並展開，BP 分頁切換到該局。
 * 只有一局時沒有切換的必要，不顯示。
 */
export function SeriesGameJump({ numbers, tab }: { numbers: number[]; tab: "overview" | "bp" }) {
  const series = useSeriesGame();
  if (numbers.length < 2) return null;
  const active = tab === "bp" ? series?.game : series?.picked;
  const jump = (n: number) => {
    series?.pick(n);
    if (tab !== "overview") return;
    const row = document.getElementById(`game-${n}`);
    const details = row?.querySelector("details");
    if (details) details.open = true;
    row?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  return (
    <nav aria-label="局數" className="flex shrink-0 items-center gap-0.5">
      {numbers.map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`Game ${n}`}
          aria-current={n === active ? "true" : undefined}
          onClick={() => jump(n)}
          className={`h-7 rounded-full px-1.5 text-xs tabular-nums ${n === active ? "glow-on text-foreground" : "hover-glow text-muted hover:text-foreground"}`}
        >
          G{n}
        </button>
      ))}
    </nav>
  );
}
