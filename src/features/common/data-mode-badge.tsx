import { dataModeDescription, type DataMode } from "@/lib/domain/data-mode";
import { DATA_MODE_ICONS, SERIES_STATUS_ICONS } from "./icons";
import { Tip } from "./tip";

const STATUS_LABELS = {
  scheduled: "Upcoming",
  in_progress: "Live",
  completed: "Final",
  cancelled: "Cancelled",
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
    <span className={`inline-flex items-center gap-2 text-xs ${live ? "text-loss" : "text-muted"}`}>
      <StatusIcon status={status} />
      <DataModeIcon status={status} dataMode={dataMode} />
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

/**
 * 資料模式只顯示圖示，名稱與說明懸停出現（使用者 2026-11-08：文字 Delayed 放在開賽時間旁，
 * 容易被讀成比賽延期）。圖示一直看得到（ADR-001），螢幕閱讀器由 Tip 的 sr-only 名稱讀到。
 */
function DataModeIcon({
  status,
  dataMode,
}: {
  status: keyof typeof STATUS_LABELS;
  dataMode: DataMode;
}) {
  const Icon = DATA_MODE_ICONS[dataMode];
  return (
    <Tip label={dataModeDescription(dataMode, status)} mode="float">
      <Icon size={12} className="text-muted" />
    </Tip>
  );
}
