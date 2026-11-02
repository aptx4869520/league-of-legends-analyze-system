import { pct } from "@/lib/stats/rates";
import type { SeriesPrediction } from "@/server/services/predict/prediction-service";

/** 系列賽勝率估計（AI_ANALYSIS §2.4）：附樣本、模型版本與「非預言」說明。 */
export function PredictionPanel({
  prediction,
  team1,
  team2,
}: {
  prediction: SeriesPrediction;
  team1: string;
  team2: string;
}) {
  if (!prediction.sufficient) {
    return (
      <p className="text-sm text-muted">
        樣本不足：比賽前 {team1} {prediction.gamesBefore.team1} 局、{team2}{" "}
        {prediction.gamesBefore.team2} 局，需各
        {prediction.required} 局以上才顯示估計。
      </p>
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
      <div className="mt-1 flex h-2 overflow-hidden rounded-full" aria-hidden="true">
        <span className="bg-blue-side" style={{ width: `${p1 * 100}%` }} />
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
            <span className="h-2 rounded bg-surface-raised" aria-hidden="true">
              <span
                className={`block h-2 rounded ${o.team1Wins > o.team2Wins ? "bg-blue-side" : "bg-red-side"}`}
                style={{ width: `${(o.probability / maxP) * 100}%` }}
              />
            </span>
            <span className="text-right">{pct(o.probability, 0)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">
        模型估計，非預言。{prediction.modelVersion}，只用比賽前的已匯入對局（{team1}{" "}
        {prediction.gamesBefore.team1} 局、
        {team2} {prediction.gamesBefore.team2} 局）。
      </p>
    </div>
  );
}
