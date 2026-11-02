import { DATA_MODE_LABELS, type DataMode } from "@/lib/domain/data-mode";

const STATUS_LABELS = {
  scheduled: "未開始",
  in_progress: "進行中",
  completed: "已結束",
  cancelled: "取消",
} as const;

/** 狀態＋資料模式（ADR-001：dataMode 不得隱藏）。 */
export function StatusBadge({
  status,
  dataMode,
}: {
  status: keyof typeof STATUS_LABELS;
  dataMode: DataMode;
}) {
  const live = status === "in_progress";
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${live ? "text-win" : "text-muted"}`}>
      {live && <span aria-hidden="true">●</span>}
      {STATUS_LABELS[status]}
      <span className="text-muted">· {DATA_MODE_LABELS[dataMode]}</span>
    </span>
  );
}
