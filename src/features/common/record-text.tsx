/**
 * 勝負數字的顏色（使用者 2026-11-28 選 E「白灰微染」，取代 UI 原則 37 的「W 白、L 灰不上紅綠」）：
 * 勝場仍是白、敗場仍是灰，只各混進一點綠／紅，乍看和白灰一樣、細看分得出勝負；勝率百分比才用正式的紅綠。
 * 全站顯示「勝-敗」的地方共用這兩個 class，之後要調濃淡只改這裡。
 */
export const WIN_TINT = "text-[color-mix(in_oklch,var(--color-foreground)_82%,var(--color-win))]";
// 敗場不經過灰色：白（前景色）混紅再降透明度壓暗（使用者 2026-11-28 選「2 白混色」；灰混紅會發土）。
export const LOSS_TINT =
  "text-[color-mix(in_oklch,var(--color-foreground)_72%,var(--color-loss))]/62";
/** 中間的「-」：比敗場再暗一點，讓兩個數字分開。 */
export const DASH_TINT = "text-muted/70";

export function RecordText({
  wins,
  losses,
  className = "",
  tint = true,
}: {
  wins: number;
  losses: number;
  className?: string;
  /** 對戰紀錄（兩隊各自的勝場）不是一方的勝敗，不染色。 */
  tint?: boolean;
}) {
  return (
    // 勝負與「-」緊貼（使用者 2026-11-28：X-X 不要空格），後面接的勝率由使用處留間距。
    <span className={`inline-flex items-center tabular-nums ${className}`}>
      <span className={tint ? WIN_TINT : ""}>{wins}</span>
      <span aria-hidden="true" className={DASH_TINT}>
        -
      </span>
      <span className="sr-only">勝，</span>
      <span className={tint ? LOSS_TINT : ""}>{losses}</span>
    </span>
  );
}
