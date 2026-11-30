/**
 * 隊伍頁的戰隊評分（使用者 2026-11-25 選 A：和選手頁 Rating 卡同款）：
 * 上面一行大字戰隊評分、賽區名次、和賽區平均的差距，下面點圖看這隊在賽區的位置。
 * 數字沿用轉會看板（五個先發的「選手評分＋近期成就加分」加總），只有今年（看板的 prevYear）。
 */
import { Users } from "@/features/common/icons";
import { InfoTip } from "@/features/common/tip";
import { topRankTone } from "@/lib/stats/metric-tone";

const NOTE =
  "戰隊評分：五個先發的選手評分（0～100）加上近期成就加分（近三屆國際賽）後加總，和轉會頁同一套數字。名次與平均是同賽區今年各隊相比；點圖每一點是一支隊伍，金色是這隊。";

const LABEL = "text-[11px] font-medium tracking-[0.14em] text-muted uppercase";

export interface TeamScoreView {
  year: number;
  score: number;
  rank: { rank: number; of: number } | null;
  avg: number | null;
  leagueCode: string;
  leagueLogo: string | null;
  field: Array<{ teamId: string; code: string; score: number }>;
}

export function TeamScoreCard({ s, teamId }: { s: TeamScoreView; teamId: string }) {
  const vsAvg = s.avg === null ? null : Math.round(s.score - s.avg);
  const scores = s.field.map((f) => f.score);
  // 兩端往外取到 50 的倍數、且至少留 10 分，同轉會頁（使用者 2026-11-25：最高、最低的隊伍不要壓在端點上）。
  const STEP = 50;
  const lo = Math.floor((Math.min(...scores, s.score) - 10) / STEP) * STEP;
  const hi = Math.ceil((Math.max(...scores, s.score) + 10) / STEP) * STEP;
  const x = (v: number) => 3 + ((v - lo) / (hi - lo || 1)) * 94;
  return (
    <section aria-labelledby="team-score-heading" className="mt-6">
      <h2
        id="team-score-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <Users size={14} aria-hidden="true" />
        Roster Score
        {/* 年份已在卡片右邊，副標不重複（使用者 2026-11-25）。 */}
        <span className="section-sub">戰隊評分</span>
        <InfoTip label={NOTE} />
      </h2>
      <div className="rounded-xl bg-surface px-4 py-3.5">
        <div className="flex flex-wrap items-end gap-x-9 gap-y-2">
          <span className="flex flex-col">
            <span className={LABEL}>Roster score</span>
            <span className="mt-2 text-4xl leading-none font-bold tracking-tight text-accent tabular-nums">
              {s.score.toFixed(0)}
            </span>
          </span>
          {/* Rank、vs Avg 的數字在小標下方置中（使用者 2026-11-25）。 */}
          {s.rank && (
            <span className="flex flex-col items-center">
              <span className={`${LABEL} flex items-center gap-1.5`}>
                {s.leagueLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽區 Logo，小圖
                  <img
                    src={s.leagueLogo}
                    alt={s.leagueCode}
                    className="h-3 w-auto object-contain"
                  />
                ) : (
                  s.leagueCode
                )}
                Rank
              </span>
              <span className="mt-2 text-2xl leading-none font-bold tabular-nums">
                <span className={topRankTone(s.rank.rank, "text-foreground")}>{s.rank.rank}</span>
                <span className="text-xs font-normal text-muted">/{s.rank.of}</span>
              </span>
            </span>
          )}
          {vsAvg !== null && (
            <span className="flex flex-col items-center">
              <span className={LABEL}>vs Avg</span>
              <span
                className={`mt-2 text-2xl leading-none font-bold tabular-nums ${vsAvg >= 0 ? "text-win" : "text-loss"}`}
              >
                {vsAvg >= 0 ? "+" : ""}
                {vsAvg}
              </span>
            </span>
          )}
          {/* 和旁邊的大字垂直置中（使用者 2026-11-25：原本貼底太低）。只留年份（使用者 2026-11-26：
              「5 starters」是寫死的，卡片只在五個先發都有分數時才出現，永遠是 5，說明已在標題懸停）。 */}
          <span className="ml-auto self-center text-xs text-muted tabular-nums">{s.year}</span>
        </div>
        {/* 點圖：線的兩端是賽區最低與最高分，三角是賽區平均，淡點是其他隊伍，金球是這隊（同轉會頁）。 */}
        {s.field.length > 1 && (
          <span className="relative mt-6 mb-1 block h-4">
            <span
              aria-hidden="true"
              className="absolute top-1/2 h-px bg-foreground/25"
              style={{ left: `${x(lo)}%`, right: `${100 - x(hi)}%` }}
            />
            {[lo, hi].map((v, i) => (
              <span
                key={i}
                aria-hidden="true"
                className="absolute top-1/2 flex flex-col items-center"
                style={{ left: `${x(v)}%`, transform: "translate(-50%, -50%)" }}
              >
                <span className="absolute bottom-full mb-1 text-[9px] leading-none text-muted tabular-nums">
                  {v.toFixed(0)}
                </span>
                <span className="block h-3 w-[2px] bg-foreground/60 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" />
              </span>
            ))}
            {s.avg !== null && (
              <span
                aria-hidden="true"
                className="absolute -top-3 flex -translate-x-1/2 flex-col items-center text-[9px] leading-none text-muted"
                style={{ left: `${x(s.avg)}%` }}
              >
                <span className="tabular-nums">Avg {s.avg.toFixed(0)}</span>
                <span className="mt-0.5 size-0 border-x-[3px] border-t-[4px] border-x-transparent border-t-muted" />
              </span>
            )}
            {s.field
              .filter((f) => f.teamId !== teamId)
              .map((f) => (
                <span
                  key={f.teamId}
                  title={`${f.code} ${f.score.toFixed(0)}`}
                  className="absolute top-1/2 size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted/40"
                  style={{ left: `${x(f.score)}%` }}
                />
              ))}
            <span
              aria-hidden="true"
              className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[inset_-1px_-1px_1.5px_rgb(0_0_0/0.45),0_1px_2px_rgb(0_0_0/0.5),0_0_5px_color-mix(in_oklab,var(--accent)_45%,transparent)]"
              style={{
                left: `${x(s.score)}%`,
                background:
                  "radial-gradient(circle at 34% 30%, #fffbe8 0%, #f6dc8c 18%, var(--accent) 48%, color-mix(in oklab, var(--accent) 60%, #2e2006) 88%, #2e2006 100%)",
              }}
            />
          </span>
        )}
      </div>
    </section>
  );
}

/**
 * 下季陣容還算不出戰隊評分時（使用者 2026-11-26：HLE 上路、輔助未定，整塊消失沒有說明）：保留同一個標題，
 * 說明為什麼沒有分數——還有位置待定（幾人已確認），或有先發沒有選手評分（沒打過一級聯賽的新人）。
 */
export function TeamScorePending({
  year,
  confirmed,
  unrated,
}: {
  year: number;
  /** 已確認的先發人數（0～5）。 */
  confirmed: number;
  /** 已確認但沒有選手評分的先發名字。 */
  unrated: string[];
}) {
  return (
    <section aria-labelledby="team-score-heading" className="mt-6">
      <h2
        id="team-score-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <Users size={14} aria-hidden="true" />
        Roster Score
        <span className="section-sub">戰隊評分</span>
        <InfoTip label={NOTE} />
      </h2>
      <div className="flex items-center gap-3 rounded-xl bg-surface px-4 py-3.5 text-sm">
        {confirmed < 5 ? (
          <span className="text-muted">
            陣容未齊（
            <span className="font-semibold text-foreground tabular-nums">{confirmed}</span>
            <span className="tabular-nums">/5</span> 已確認），待定位置補齊後才算戰隊評分
          </span>
        ) : (
          <span className="text-muted">
            {unrated.join("、")} 沒有選手評分（沒打過一級聯賽），無法算戰隊評分
          </span>
        )}
        <span className="ml-auto text-xs text-muted tabular-nums">{year}</span>
      </div>
    </section>
  );
}
