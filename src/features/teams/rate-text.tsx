import type { Rate } from "@/server/services/esports/team-service";

/** 比率＋樣本數；沒有樣本時顯示「無資料」，不顯示 0%。 */
export function RateText({ value, className = "" }: { value: Rate; className?: string }) {
  if (value.rate === null) return <span className="text-muted">無資料</span>;
  return (
    <span className={className}>
      <span className="tabular-nums">{Math.round(value.rate * 1000) / 10}%</span>
      <span className="ml-1 text-xs text-muted tabular-nums">
        （{value.wins}/{value.games}）
      </span>
    </span>
  );
}
