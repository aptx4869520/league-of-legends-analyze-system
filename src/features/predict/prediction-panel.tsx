import type { MatchupContext, WinLoss } from "@/lib/predict/context";
import { pct } from "@/lib/stats/rates";
import type { SeriesPrediction } from "@/server/services/predict/prediction-service";
import { NoteTip } from "@/features/common/tip";

/** 系列賽勝率估計（AI_ANALYSIS §2.4）：附樣本、模型版本與「非預言」說明。 */
export function PredictionPanel({
  prediction,
  context = null,
  team1,
  team2,
}: {
  prediction: SeriesPrediction;
  context?: MatchupContext | null;
  team1: string;
  team2: string;
}) {
  if (!prediction.sufficient) {
    return (
      <div className="text-sm">
        <NoteTip
          label={`樣本不足：比賽前 ${team1} ${prediction.gamesBefore.team1} 局、${team2} ${prediction.gamesBefore.team2} 局，需各 ${prediction.required} 局以上才顯示估計。`}
        />
        {context && <Factors context={context} team1={team1} team2={team2} />}
      </div>
    );
  }
  const p1 = prediction.team1SeriesProbability;
  const maxP = Math.max(...prediction.distribution.map((o) => o.probability));
  return (
    <div className="text-sm">
      <div className="flex items-baseline justify-between tabular-nums">
        <span className="text-lg font-semibold text-blue-side">
          {team1} {pct(p1, 0)}
        </span>
        <span className="text-lg font-semibold text-red-side">
          {pct(1 - p1, 0)} {team2}
        </span>
      </div>
      <div className="mt-1 flex h-1 overflow-hidden rounded-full" aria-hidden="true">
        <span className="motion-grow-x bg-blue-side" style={{ width: `${p1 * 100}%` }} />
        <span className="flex-1 bg-red-side" />
      </div>
      <p className="mt-2 text-xs text-muted tabular-nums">
        單局估計 {team1} {pct(prediction.team1GameProbability)}；Elo{" "}
        {Math.round(prediction.ratings.team1)} vs {Math.round(prediction.ratings.team2)}
      </p>
      <h3 className="mt-3 text-xs text-muted">比分分布</h3>
      <ul className="mt-1 space-y-1">
        {prediction.distribution.map((o) => (
          <li
            key={o.score}
            className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2 tabular-nums"
          >
            <span>{o.score}</span>
            <span className="h-1 rounded bg-surface-raised" aria-hidden="true">
              <span
                className={`motion-grow-x block h-1 rounded ${o.team1Wins > o.team2Wins ? "bg-blue-side" : "bg-red-side"}`}
                style={{ width: `${(o.probability / maxP) * 100}%` }}
              />
            </span>
            <span className="text-right">{pct(o.probability, 0)}</span>
          </li>
        ))}
      </ul>
      {context && <Factors context={context} team1={team1} team2={team2} />}
      <p className="mt-3 text-xs text-muted">
        模型估計，非預言。{prediction.modelVersion}，只用比賽前的已匯入對局（{team1}{" "}
        {prediction.gamesBefore.team1} 局、
        {team2} {prediction.gamesBefore.team2} 局）。
      </p>
    </div>
  );
}

const rate = (w: WinLoss) => (w.games ? w.wins / w.games : null);
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n))}`;

/**
 * 勝率背後的因素：只用開賽前的對局，作為背景說明；模型仍只用 Elo，這些數字不混入勝率。
 * 每列較好的一方綠色、較差的一方紅色。
 */
function Factors({
  context,
  team1,
  team2,
}: {
  context: MatchupContext;
  team1: string;
  team2: string;
}) {
  const { team1: a, team2: b, headToHead: h } = context;
  const wl = (w: WinLoss) => (w.games ? `${pct(w.wins / w.games, 0)}（${w.games}）` : "—");
  const rows: Array<{
    label: string;
    left: string;
    right: string;
    l: number | null;
    r: number | null;
  }> = [
    {
      label: "Elo",
      left: String(Math.round(a.rating)),
      right: String(Math.round(b.rating)),
      l: a.rating,
      r: b.rating,
    },
    {
      label: "Last 10 G 走勢",
      left: signed(a.momentum),
      right: signed(b.momentum),
      l: a.momentum,
      r: b.momentum,
    },
    {
      label: "Last 10 G",
      left: `${a.recent.wins}-${a.recent.games - a.recent.wins}`,
      right: `${b.recent.wins}-${b.recent.games - b.recent.wins}`,
      l: rate(a.recent),
      r: rate(b.recent),
    },
    {
      label: "Blue (this year)",
      left: wl(a.blue),
      right: wl(b.blue),
      l: rate(a.blue),
      r: rate(b.blue),
    },
    { label: "Red (this year)", left: wl(a.red), right: wl(b.red), l: rate(a.red), r: rate(b.red) },
    {
      label: "近兩年交手",
      left: `${h.team1Wins} W`,
      right: `${h.team2Wins} W`,
      l: h.team1Wins + h.team2Wins ? h.team1Wins : null,
      r: h.team1Wins + h.team2Wins ? h.team2Wins : null,
    },
  ];
  const tone = (x: number | null, y: number | null) =>
    x === null || y === null || Math.abs(x - y) < 1e-9
      ? "text-muted"
      : x > y
        ? "text-win"
        : "text-loss";
  return (
    <section aria-label="勝率背後的因素" className="mt-4">
      <h3 className="flex justify-between text-xs text-muted">
        <span>{team1}</span>
        <span>勝率背後的因素</span>
        <span>{team2}</span>
      </h3>
      <div className="mt-1 grid grid-cols-[1fr_auto_1fr] gap-x-3 gap-y-1 tabular-nums">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <span className={tone(row.l, row.r)}>{row.left}</span>
            <span className="text-center text-xs text-muted">{row.label}</span>
            <span className={`text-right ${tone(row.r, row.l)}`}>{row.right}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">
        只用開賽前的對局；括號為局數。背景參考，不納入模型勝率。
      </p>
    </section>
  );
}
