/**
 * 圖形＋數字的共用元件（UI_DESIGN §9）。
 * 原則：數字永遠以文字呈現（可複製、可被螢幕閱讀器讀出），圖形只是輔助，標記 aria-hidden。
 * 圖示皆為本專案自繪的簡單幾何圖形，不使用 Riot 或他站素材（ADR-014）。
 */
import type { Role } from "@/lib/domain/esports";
import { MIN_SAMPLE } from "@/lib/stats/rates";

/** 勝率色階：>50% 綠、樣本不足或 ≤50% 維持一般文字色。 */
export function rateTone(rate: number | null, games: number, min = MIN_SAMPLE): string {
  if (rate === null || games < min) return "text-muted";
  return rate > 0.5 ? "text-win" : "";
}

export function formatPct(rate: number, digits = 1): string {
  const v = Math.round(rate * 100 * 10 ** digits) / 10 ** digits;
  return `${v}%`;
}

/** 勝率數字（著色）；樣本為 0 顯示「無資料」。 */
export function RateValue({
  rate,
  games,
  min = MIN_SAMPLE,
  className = "",
}: {
  rate: number | null;
  games: number;
  min?: number;
  className?: string;
}) {
  if (rate === null || games === 0) return <span className="text-muted">無資料</span>;
  return (
    <span
      className={`tabular-nums ${rateTone(rate, games, min)} ${className}`}
      title={games < min ? `樣本不足（${games} 局）` : undefined}
    >
      {formatPct(rate)}
    </span>
  );
}

/**
 * 左右對比條（Sheep 的 Gold／Head to head）。
 * 兩邊皆為 0 或未知時只畫中性底線，不畫成 50:50。
 */
export function SplitBar({
  left,
  right,
  leftClass = "bg-win",
  rightClass = "bg-loss",
  height = "h-1.5",
}: {
  left: number | null;
  right: number | null;
  leftClass?: string;
  rightClass?: string;
  height?: string;
}) {
  const total = (left ?? 0) + (right ?? 0);
  if (left === null || right === null || total <= 0) {
    return <div aria-hidden="true" className={`${height} rounded-full bg-surface-raised`} />;
  }
  return (
    <div aria-hidden="true" className={`flex ${height} gap-0.5 overflow-hidden rounded-full`}>
      <span className={leftClass} style={{ width: `${(left / total) * 100}%` }} />
      <span className={`flex-1 ${rightClass}`} />
    </div>
  );
}

/** 以背景長條表示比例的列（Sheep 英雄池／表現排名）。內容疊在長條上方。 */
export function BarRow({
  ratio,
  children,
  className = "",
  barClass = "bg-surface-raised",
}: {
  ratio: number;
  children: React.ReactNode;
  className?: string;
  barClass?: string;
}) {
  const width = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div className={`relative isolate ${className}`}>
      <span
        aria-hidden="true"
        className={`absolute inset-y-0 left-0 -z-10 ${barClass}`}
        style={{ width: `${width}%` }}
      />
      {children}
    </div>
  );
}

/** 小型水平比例條（行內使用）。 */
export function MiniBar({
  ratio,
  className = "bg-foreground/60",
  width = "w-16",
}: {
  ratio: number | null;
  className?: string;
  width?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-1.5 rounded-full bg-surface-raised ${width}`}
    >
      {ratio !== null && (
        <span
          className={`block h-1.5 rounded-full ${className}`}
          style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%` }}
        />
      )}
    </span>
  );
}

type Result = "W" | "L" | null;

/** 戰績列左側色條。 */
export function resultBorder(result: Result): string {
  return result === "W" ? "border-win" : result === "L" ? "border-loss" : "border-border";
}

/** W／L 字樣（含螢幕閱讀器文字）。 */
export function ResultMark({ result }: { result: Result }) {
  if (result === null) return <span className="w-4 text-muted">–</span>;
  return (
    <span className={`w-4 font-semibold ${result === "W" ? "text-win" : "text-loss"}`}>
      <span aria-hidden="true">{result}</span>
      <span className="sr-only">{result === "W" ? "勝" : "敗"}</span>
    </span>
  );
}

/** W／L 方塊（近期戰績並排用）。 */
export function ResultChip({ result }: { result: Result }) {
  const tone =
    result === "W"
      ? "bg-win/15 text-win"
      : result === "L"
        ? "bg-loss/15 text-loss"
        : "bg-surface-raised text-muted";
  return (
    <span
      className={`inline-flex h-6 w-6 items-center justify-center rounded text-xs font-semibold ${tone}`}
    >
      <span aria-hidden="true">{result ?? "–"}</span>
      <span className="sr-only">{result === "W" ? "勝" : result === "L" ? "敗" : "未定"}</span>
    </span>
  );
}

/** 大數字統計格（Sheep Highlights／Team Stats）。 */
export function StatTile({
  label,
  value,
  sub,
  tone = "",
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: string;
}) {
  return (
    <div className="flex flex-col gap-1 p-5">
      <dt className="order-2 text-xs tracking-wide text-muted">{label}</dt>
      <dd className={`order-1 text-3xl font-bold tabular-nums ${tone}`}>{value}</dd>
      {sub && <dd className="order-3 text-xs text-muted">{sub}</dd>}
    </div>
  );
}

const ROLE_SHORT: Record<Role, string> = {
  top: "TOP",
  jungle: "JGL",
  mid: "MID",
  bot: "BOT",
  support: "SUP",
};

/** 位置圖示：以地圖示意（左上＝上路、對角線＝中路、右下＝下路）。 */
export function RoleIcon({
  role,
  size = 16,
  className = "text-muted",
}: {
  role: string;
  size?: number;
  className?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    className,
    "aria-hidden": true as const,
    fill: "currentColor",
  };
  switch (role) {
    case "top":
      return (
        <svg {...common}>
          <path d="M1 1h10l-3 3H4v4L1 11z" />
          <rect x="6" y="6" width="9" height="9" rx="1" opacity=".25" />
        </svg>
      );
    case "mid":
      return (
        <svg {...common}>
          <rect x="1" y="1" width="14" height="14" rx="1" opacity=".25" />
          <path d="M11 1h4v4L5 15H1v-4z" />
        </svg>
      );
    case "bot":
      return (
        <svg {...common}>
          <rect x="1" y="1" width="9" height="9" rx="1" opacity=".25" />
          <path d="M15 15H5l3-3h4V8l3-3z" />
        </svg>
      );
    case "jungle":
      return (
        <svg {...common}>
          <path d="M3 1c2 4 3 8 3 14C4 11 2 7 3 1zm10 0c1 6-1 10-3 14 0-6 1-10 3-14zM8 3c1.2 3 1.2 8 0 12-1.2-4-1.2-9 0-12z" />
        </svg>
      );
    case "support":
      return (
        <svg {...common}>
          <path d="M8 2l2 4h5l-4 3 1.5 5L8 11l-4.5 3L5 9 1 6h5z" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="5" opacity=".4" />
        </svg>
      );
  }
}

export function roleShort(role: string): string {
  return role in ROLE_SHORT ? ROLE_SHORT[role as Role] : role.toUpperCase();
}

export type ObjectiveKind =
  "kill" | "tower" | "inhibitor" | "dragon" | "herald" | "grubs" | "baron";

/** 物件圖示（自繪簡化幾何）。 */
export function ObjectiveIcon({
  kind,
  size = 18,
  className = "text-muted",
}: {
  kind: ObjectiveKind;
  size?: number;
  className?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 20 20",
    className,
    "aria-hidden": true as const,
    fill: "currentColor",
  };
  switch (kind) {
    case "kill":
      return (
        <svg {...common}>
          <path d="M16 2l2 2-9 9-2-2zM5 11l4 4-1.5 1.5-1.5-1-2.5 2.5-1.5-1.5L4.5 14l-1-1.5z" />
        </svg>
      );
    case "tower":
      return (
        <svg {...common}>
          <path d="M5 2h2v2h2V2h2v2h2V2h2v5l-2 2v6h2v3H5v-3h2V9L5 7z" />
        </svg>
      );
    case "inhibitor":
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="10" cy="10" r="4" />
        </svg>
      );
    case "dragon":
      return (
        <svg {...common}>
          <path d="M2 4l4 3 4-5 4 5 4-3-2 8-6 6-6-6z" />
        </svg>
      );
    case "herald":
      return (
        <svg {...common}>
          <path d="M10 2a7 7 0 017 7v8l-2.5-2L12 17l-2-2-2 2-2.5-2L3 17V9a7 7 0 017-7z" />
          <circle cx="10" cy="9" r="2.5" fill="var(--surface)" />
        </svg>
      );
    case "grubs":
      return (
        <svg {...common}>
          <circle cx="5" cy="13" r="3" />
          <circle cx="10" cy="7" r="3" />
          <circle cx="15" cy="13" r="3" />
        </svg>
      );
    case "baron":
      return (
        <svg {...common}>
          <path d="M3 3l3 3 4-4 4 4 3-3v8l-3 2v5h-3l-1-3-1 3H6v-5l-3-2z" />
        </svg>
      );
  }
}

export const OBJECTIVE_LABELS: Record<ObjectiveKind, string> = {
  kill: "擊殺",
  tower: "塔",
  inhibitor: "兵營",
  dragon: "小龍",
  herald: "預示者",
  grubs: "幼蟲",
  baron: "巴龍",
};

/** 圖示＋數字（例如 🗼 9）。 */
export function ObjectiveCount({
  kind,
  value,
  reverse = false,
}: {
  kind: ObjectiveKind;
  value: number | null;
  reverse?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 ${reverse ? "flex-row-reverse" : ""}`}
      title={OBJECTIVE_LABELS[kind]}
    >
      <ObjectiveIcon kind={kind} />
      <span className="text-base font-semibold tabular-nums">
        {value ?? <span className="text-muted">–</span>}
      </span>
      <span className="sr-only">{OBJECTIVE_LABELS[kind]}</span>
    </span>
  );
}
