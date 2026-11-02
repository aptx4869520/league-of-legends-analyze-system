import type { GoldPoint } from "@/lib/match/events";

const W = 640;
const H = 220;
const PAD = { left: 48, right: 12, top: 12, bottom: 24 };

function formatK(v: number): string {
  if (v === 0) return "0";
  return `${v > 0 ? "+" : "−"}${(Math.abs(v) / 1000).toFixed(1)}k`;
}

/**
 * 經濟差折線（藍 − 紅）：零線以上為藍方領先、以下為紅方領先（Sheep Gold Difference）。
 * 純 SVG、伺服器端繪製；同時附上可讀的文字摘要與資料表給螢幕閱讀器。
 */
export function GoldDiffChart({
  points,
  blueName,
  redName,
}: {
  points: GoldPoint[];
  blueName: string;
  redName: string;
}) {
  if (points.length < 2) {
    return (
      <p className="text-sm text-muted">
        尚無足夠的經濟差紀錄（需至少一筆有遊戲時間的經濟差事件）。
      </p>
    );
  }
  const maxT = Math.max(...points.map((p) => p.gameTimeMs), 60_000);
  const peak = Math.max(...points.map((p) => Math.abs(p.diff)), 1000);
  const step = peak <= 3000 ? 1000 : peak <= 6000 ? 2000 : 5000;
  const bound = Math.ceil(peak / step) * step;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + (t / maxT) * innerW;
  const y = (d: number) => PAD.top + ((bound - d) / (2 * bound)) * innerH;
  const zero = y(0);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.gameTimeMs)},${y(p.diff)}`).join("");
  const area = `${line}L${x(points.at(-1)!.gameTimeMs)},${zero}L${x(0)},${zero}Z`;
  const ticks: number[] = [];
  for (let v = -bound; v <= bound; v += step) ticks.push(v);
  const minuteStep = maxT > 30 * 60_000 ? 10 : 5;
  const minutes: number[] = [];
  for (let m = 0; m * 60_000 <= maxT; m += minuteStep) minutes.push(m);
  const last = points.at(-1)!;
  const peakBlue = Math.max(...points.map((p) => p.diff));
  const peakRed = Math.min(...points.map((p) => p.diff));
  const id = `gold-${points.length}-${last.gameTimeMs}`;

  return (
    <figure>
      <div className="mb-2 flex flex-wrap justify-end gap-4 text-xs">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-blue-side" />
          {blueName} 領先
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-red-side" />
          {redName} 領先
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" aria-hidden="true">
        <defs>
          <clipPath id={`${id}-above`}>
            <rect x="0" y="0" width={W} height={zero} />
          </clipPath>
          <clipPath id={`${id}-below`}>
            <rect x="0" y={zero} width={W} height={H - zero} />
          </clipPath>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
              strokeDasharray={v === 0 ? undefined : "3 4"}
            />
            <text x={PAD.left - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="var(--muted)">
              {formatK(v)}
            </text>
          </g>
        ))}
        {minutes.map((m) => (
          <text
            key={m}
            x={x(m * 60_000)}
            y={H - 6}
            textAnchor="middle"
            fontSize="10"
            fill="var(--muted)"
          >
            {m}
          </text>
        ))}
        <path d={area} fill="var(--blue-side)" opacity=".18" clipPath={`url(#${id}-above)`} />
        <path d={area} fill="var(--red-side)" opacity=".18" clipPath={`url(#${id}-below)`} />
        <path
          d={line}
          fill="none"
          stroke="var(--blue-side)"
          strokeWidth="2"
          clipPath={`url(#${id}-above)`}
        />
        <path
          d={line}
          fill="none"
          stroke="var(--red-side)"
          strokeWidth="2"
          clipPath={`url(#${id}-below)`}
        />
        {points.map((p) => (
          <circle
            key={p.gameTimeMs}
            cx={x(p.gameTimeMs)}
            cy={y(p.diff)}
            r="2.5"
            fill={p.diff >= 0 ? "var(--blue-side)" : "var(--red-side)"}
          />
        ))}
      </svg>
      <figcaption className="mt-2 text-xs text-muted tabular-nums">
        最高領先：{blueName} {peakBlue > 0 ? formatK(peakBlue) : "無"}、{redName}{" "}
        {peakRed < 0 ? formatK(-peakRed) : "無"}；最新 {Math.round(last.gameTimeMs / 60_000)} 分{" "}
        {last.diff === 0
          ? "持平"
          : `${last.diff > 0 ? blueName : redName} ${formatK(Math.abs(last.diff))}`}
        。橫軸為分鐘。
      </figcaption>
    </figure>
  );
}
