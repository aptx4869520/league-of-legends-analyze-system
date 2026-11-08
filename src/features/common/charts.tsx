/**
 * 圖表元件（伺服器端 SVG）：雷達、分佈、校準。
 * 原則同 viz.tsx：數字以文字呈現，圖形 aria-hidden 或附 <title>；每張圖旁有可讀的數值列表或表格。
 * <title> 內一律只放一段組好的字串：React 19 對 title 有特殊處理，多段文字節點會造成 hydration 不一致。
 * 配色依 dataviz 規範：單一序列用 --accent，分類用 --series-N（固定順序），文字一律用文字色。
 */

/** 雷達圖已改為互動元件（吸附最近的軸、跟隨的資訊卡），見 radar-chart.tsx。 */
export { RadarChart } from "./radar-chart";

export interface StripPoint {
  id: string;
  label: string;
  value: number;
  /** 高亮（例如目前選手）。 */
  highlight?: boolean;
}

/**
 * 分佈帶（dot strip）：一條數線上的每個點是一位選手／隊伍，標出中位數。
 * 重疊的點以垂直錯開（簡化 beeswarm）。
 */
export function DistributionStrip({
  title,
  points,
  format,
  width = 260,
}: {
  title: string;
  points: StripPoint[];
  format: (v: number) => string;
  width?: number;
}) {
  if (points.length === 0) return null;
  const pad = 16;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (v: number) => pad + ((v - min) / span) * (width - pad * 2);
  const sorted = [...values].sort((a, b) => a - b);
  const median =
    sorted.length % 2
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  // 簡化 beeswarm：同一像素區間內的點往上下交錯。
  const lanes = new Map<number, number>();
  const placed = [...points]
    .sort((a, b) => a.value - b.value)
    .map((p) => {
      const bucket = Math.round(x(p.value) / 10);
      const k = lanes.get(bucket) ?? 0;
      lanes.set(bucket, k + 1);
      const offset = k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 7;
      return { ...p, cx: x(p.value), cy: 34 + offset };
    });
  return (
    <figure className="min-w-0">
      <figcaption className="flex items-baseline justify-between text-xs text-muted">
        <span>{title}</span>
        <span className="tabular-nums">
          中位數 <span className="text-foreground">{format(median)}</span>
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${width} 64`}
        className="mt-1 h-auto w-full"
        role="img"
        aria-label={`${title}分佈，中位數 ${format(median)}，範圍 ${format(min)} 到 ${format(max)}`}
      >
        <line x1={pad} x2={width - pad} y1={34} y2={34} stroke="var(--border)" />
        <line
          x1={x(median)}
          x2={x(median)}
          y1={10}
          y2={58}
          stroke="var(--muted)"
          strokeDasharray="3 3"
        />
        {placed.map((p, i) => (
          <circle
            key={p.id}
            cx={p.cx}
            cy={p.cy}
            r={p.highlight ? 4.5 : 3.25}
            fill={p.highlight ? "var(--accent)" : "var(--series-1)"}
            fillOpacity={p.highlight ? 1 : 0.85}
            stroke="var(--surface)"
            strokeWidth={1.25}
            className="motion-pop"
            style={{ "--i": i } as React.CSSProperties}
          >
            <title>{`${p.label}：${format(p.value)}`}</title>
          </circle>
        ))}
        <text x={pad} y={70} fontSize={11} fill="var(--muted)">
          {format(min)}
        </text>
        <text x={width - pad} y={70} fontSize={11} fill="var(--muted)" textAnchor="end">
          {format(max)}
        </text>
      </svg>
    </figure>
  );
}

/** 校準圖：x＝預測機率、y＝實際勝率；點的大小＝局數，對角線＝完美校準。 */
export function CalibrationChart({
  bins,
}: {
  bins: Array<{ bin: string; predicted: number; actual: number; n: number }>;
}) {
  const size = 240;
  const pad = 36;
  const s = (v: number) => pad + v * size;
  const y = (v: number) => pad + size - v * size;
  const maxN = Math.max(1, ...bins.map((b) => b.n));
  return (
    <svg
      viewBox={`0 0 ${size + pad * 2} ${size + pad * 2}`}
      className="h-auto w-full max-w-xs"
      role="img"
      aria-label="校準圖：各機率區間的預測與實際勝率，數值見下表"
    >
      {[0, 0.25, 0.5, 0.75, 1].map((t) => (
        <g key={t}>
          <line x1={s(0)} x2={s(1)} y1={y(t)} y2={y(t)} stroke="var(--border)" />
          <text x={pad - 6} y={y(t) + 4} fontSize={10} fill="var(--muted)" textAnchor="end">
            {t * 100}%
          </text>
          <text x={s(t)} y={pad + size + 16} fontSize={10} fill="var(--muted)" textAnchor="middle">
            {t * 100}%
          </text>
        </g>
      ))}
      <line x1={s(0)} y1={y(0)} x2={s(1)} y2={y(1)} stroke="var(--muted)" strokeDasharray="4 4" />
      {bins.map((b, i) => (
        <circle
          key={b.bin}
          cx={s(b.predicted)}
          cy={y(b.actual)}
          r={5 + 9 * Math.sqrt(b.n / maxN)}
          fill="var(--series-1)"
          fillOpacity={0.75}
          stroke="var(--surface)"
          strokeWidth={1.25}
          className="motion-pop"
          style={{ "--i": i } as React.CSSProperties}
        >
          <title>{`${b.bin}：預測 ${Math.round(b.predicted * 100)}%、實際 ${Math.round(b.actual * 100)}%（${b.n} 局）`}</title>
        </circle>
      ))}
      <text
        x={pad + size / 2}
        y={pad + size + 32}
        fontSize={11}
        fill="var(--muted)"
        textAnchor="middle"
      >
        Predicted
      </text>
      <text
        x={12}
        y={pad + size / 2}
        fontSize={11}
        fill="var(--muted)"
        textAnchor="middle"
        transform={`rotate(-90 12 ${pad + size / 2})`}
      >
        Actual
      </text>
    </svg>
  );
}
