import type { DataMode } from "@/lib/domain/data-mode";
import { SERIES_STATUS_ICONS } from "./icons";
import { Tip } from "./tip";

const STATUS_LABELS = {
  scheduled: "Upcoming",
  in_progress: "Live",
  completed: "Final",
  cancelled: "Cancelled",
} as const;

/** 比賽狀態圖示（進行中、已結束、取消）；dataMode 參數保留給呼叫端，畫面不顯示（使用者 2026-11-25）。 */
export function StatusBadge({
  status,
  dataMode,
}: {
  status: keyof typeof STATUS_LABELS;
  dataMode: DataMode;
}) {
  const live = status === "in_progress";
  // 使用者 2026-11-25（修訂 ADR-001）：畫面不再顯示資料模式；尚未開始時狀態和倒數重複，也不顯示。
  void dataMode;
  if (status === "scheduled") return null;
  return (
    <span className={`inline-flex items-center gap-2 text-xs ${live ? "text-loss" : "text-muted"}`}>
      <StatusIcon status={status} />
    </span>
  );
}

/** 比賽狀態只顯示圖示，名稱懸停出現；進行中帶紅色微光呼吸。 */
function StatusIcon({ status }: { status: keyof typeof STATUS_LABELS }) {
  const Icon = SERIES_STATUS_ICONS[status];
  return (
    <Tip label={STATUS_LABELS[status]} mode="float">
      <Icon size={13} className={status === "in_progress" ? "glow-live" : undefined} />
    </Tip>
  );
}
