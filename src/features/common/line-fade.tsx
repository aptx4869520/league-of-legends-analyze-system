/**
 * 折線的水平漸層（使用者 2026-11-06：全站圖表線條比照 BP 預測條）：起點淡、往最新的資料變亮。
 * 放在 svg 的 defs 裡，用 stroke="url(#id)" 套用。用 userSpaceOnUse，水平的直線也畫得出來
 * （objectBoundingBox 遇到高度 0 的線會整條消失）。
 */
export function LineFade({
  id,
  color,
  x1,
  x2,
}: {
  id: string;
  color: string;
  x1: number;
  x2: number;
}) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} x2={x2} y1={0} y2={0}>
      <stop offset="0" style={{ stopColor: color, stopOpacity: 0.35 }} />
      <stop offset="0.9" style={{ stopColor: color, stopOpacity: 1 }} />
    </linearGradient>
  );
}
