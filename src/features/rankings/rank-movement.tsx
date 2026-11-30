import { Tip } from "@/features/common/tip";

/**
 * 名次升降的三角形（使用者 2026-11-08：箭頭要三角一點，再改成略扁一點）：寬 9px、高 6px（高寬比 2/3，比正三角扁），
 * 文字符號 ▲▼ 在各字型裡偏小偏圓，改用 SVG 畫。顏色跟著文字（text-win／text-loss）。
 */
export function MoveTriangle({ up, width = 9 }: { up: boolean; width?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 9 6"
      width={width}
      height={(width * 2) / 3}
      className="shrink-0"
      fill="currentColor"
    >
      <path d={up ? "M4.5 0 L9 6 L0 6 Z" : "M0 0 L9 0 L4.5 6 Z"} />
    </svg>
  );
}

/**
 * 名次升降（▲ 綠／▼ 紅／— 持平或沒有上一期）；Team Rankings 與 Pro SoloQ 共用。
 * 有箭頭與「–」放在同一個固定寬度、置中的框裡，整欄才會對齊（使用者 2026-11-08：懸停元件包住時置中基準不同）。
 */
export function RankMovement({
  rank,
  previous,
  label = "Previous",
}: {
  rank: number;
  previous: number | null;
  /** 懸停說明的前綴（例如「Yesterday」）。 */
  label?: string;
}) {
  const d = previous === null ? 0 : previous - rank;
  // 改小（使用者 2026-11-26：排行的升降標示太搶眼）：字 10px、三角 7px 寬。
  const box =
    "flex w-8 items-center justify-center gap-0.5 text-[0.625rem] leading-none tabular-nums";
  if (d === 0)
    return (
      <span className="flex justify-center">
        <span className={`${box} text-muted`}>–</span>
      </span>
    );
  return (
    <span className="flex justify-center">
      <Tip label={`${label}: #${previous}`} mode="float">
        <span className={`${box} ${d > 0 ? "text-win" : "text-loss"}`}>
          <MoveTriangle up={d > 0} width={7} />
          <span className="sr-only">{d > 0 ? "上升" : "下降"}</span>
          {Math.abs(d)}
        </span>
      </Tip>
    </span>
  );
}
