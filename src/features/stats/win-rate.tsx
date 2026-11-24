import { probabilityTone } from "@/features/common/viz";
import { pct, type RateWithInterval } from "@/lib/stats/rates";

/** 勝率：樣本不足時只顯示勝敗場數（AI_ANALYSIS §2.4）。 */
export function WinRate({ value }: { value: RateWithInterval }) {
  if (value.n === 0) return <span className="text-muted">無資料</span>;
  const record = `${value.successes}勝 ${value.n - value.successes}敗`;
  if (!value.sufficient) {
    return (
      <span>
        <span className="text-muted">樣本不足</span>
        <span className="ml-1 text-xs text-muted tabular-nums">（{record}）</span>
      </span>
    );
  }
  return (
    <span className="tabular-nums">
      <span className={probabilityTone(value.rate!)}>{pct(value.rate!)}</span>
      <span className="ml-1 text-xs text-muted">
        （{record}，95% 區間 {pct(value.interval!.low, 0)}–{pct(value.interval!.high, 0)}）
      </span>
    </span>
  );
}
