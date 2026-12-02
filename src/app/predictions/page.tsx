import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CalibrationChart } from "@/features/common/charts";
import { FilterMenu } from "@/features/common/filter-menu";
import { CalendarDays, ChartLine, Flag, FileText, Swords, Target } from "@/features/common/icons";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { MiniBar, gamesLabel } from "@/features/common/viz";
import { EloBoard, type EloBoardTeam } from "@/features/predict/elo-board";
import { SelfEvalSection } from "@/features/predict/self-eval-section";
import { AllRegionsMark } from "@/features/schedule/all-regions-mark";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell } from "@/features/shell/page-shell";
import { competitionLabel, SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import type { Score } from "@/lib/predict/elo";
import { draftModelReport } from "@/server/services/draft/draft-analysis";
import { getTeamService } from "@/server/services/esports/team-service";
import {
  getPredictionService,
  MIN_SEGMENT,
  type Segment,
} from "@/server/services/predict/prediction-service";
import { Missing, orMissing } from "@/features/common/missing";

export const metadata: Metadata = { title: "Analysis · Wardlight" };

const LEAGUES = SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league");

const fmt = (x: number | null, d = 3) => (x === null ? "–" : x.toFixed(d));
const pctText = (x: number | null) => (x === null ? "–" : `${(x * 100).toFixed(1)}%`);
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n))}`;

export default function PredictionsPage(props: PageProps<"/predictions">) {
  return (
    <PageShell>
      <h1 className="sr-only">Analysis：Elo 評分與模型回測</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Analysis {...props} />
      </Suspense>
    </PageShell>
  );
}

function SectionTitle({
  id,
  label,
  sub,
  icon: Icon,
  mark,
}: {
  id: string;
  label: string;
  sub: string;
  icon?: typeof ChartLine;
  /** 不是線條圖示時（例如全部賽區的 Logo 疊圖）改傳現成的節點。 */
  mark?: React.ReactNode;
}) {
  return (
    <h2 id={id} className="section-label flex items-center gap-1.5 text-sm text-muted">
      {mark ?? (Icon && <Icon size={14} aria-hidden="true" />)}
      {label}
      <span className="section-sub">{sub}</span>
    </h2>
  );
}

/**
 * Analysis 頁（使用者 2026-11-06 改版）：
 * 先回答「模型準不準」（指標列），再看「現在誰最強」（Elo 排行＋走勢），最後才是回測細節與模型說明。
 */
async function Analysis({ searchParams }: PageProps<"/predictions">) {
  await connection();
  const sp = await searchParams;
  const service = getPredictionService();
  const card = service.modelCard();
  const segments = service.segments();
  const level = sp.level === "game" ? "game" : "series";
  const league = LEAGUES.some((l) => l.id === sp.league) ? String(sp.league) : null;
  const board = service.eloBoard({
    year: typeof sp.year === "string" ? sp.year : undefined,
    league,
  });
  const teamsById = new Map(
    getTeamService()
      .teams()
      .map((t) => [t.id, t]),
  );
  const teams: EloBoardTeam[] = board.rows.map((r) => {
    const team = teamsById.get(r.teamId) ?? null;
    return {
      id: r.teamId,
      code: team?.code ?? r.teamId,
      name: team?.name ?? r.teamId,
      logo: <TeamMark team={team} size={20} />,
      rating: r.rating,
      delta: r.delta,
      games: r.games,
      recentWins: r.recentWins,
      recentGames: r.recentGames,
      points: r.points,
    };
  });

  const href = (next: { year?: string | null; league?: string | null; level?: string }) => {
    const p = new URLSearchParams();
    const y = next.year !== undefined ? next.year : (board.year ?? "all");
    const l = next.league !== undefined ? next.league : league;
    const lv = next.level ?? level;
    if (y && y !== board.years[0]) p.set("year", y);
    if (l) p.set("league", l);
    if (lv !== "series") p.set("level", lv);
    const q = p.toString();
    return q ? `/predictions?${q}` : "/predictions";
  };

  return (
    <div className="mt-6 space-y-10">
      <Metrics
        card={card}
        seriesOverall={segments.series.overall}
        gameOverall={segments.game.overall}
      />

      <section aria-labelledby="elo-heading" className="motion-rise">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <SectionTitle id="elo-heading" label="Elo Rating" sub="各隊評分" icon={ChartLine} />
            <InfoTip
              label={`每局結束後更新，${board.year ? "一天" : "一個月"}取一點；列出這段期間打滿 10 局、評分最高的 8 隊。評分含賽區加成，每年開季會往 1500 回歸。懸停排行列突顯該隊，點圓點開關線條。`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ul className="flex flex-wrap gap-1" aria-label="賽區篩選">
              {[null, ...LEAGUES.map((l) => l.id)].map((id) => {
                const label = id ? competitionLabel(id) : "All Regions";
                return (
                  <li key={id ?? "all"}>
                    <Tip label={label}>
                      <Link
                        href={href({ league: id })}
                        scroll={false}
                        aria-current={league === id ? "page" : undefined}
                        aria-label={label}
                        className={`inline-flex h-8 items-center rounded-full px-2 ${
                          league === id
                            ? "glow-on"
                            : "text-muted opacity-70 hover:text-foreground hover:opacity-100"
                        }`}
                      >
                        {id ? (
                          <CompetitionMark competition={{ id }} size={18} />
                        ) : (
                          <AllRegionsMark size={16} />
                        )}
                      </Link>
                    </Tip>
                  </li>
                );
              })}
            </ul>
            <FilterMenu
              label="Year"
              icon={<CalendarDays size={13} aria-hidden="true" />}
              align="right"
              plain
              items={[
                ...board.years.map((y) => ({
                  key: y,
                  label: y,
                  href: href({ year: y }),
                  active: y === board.year,
                })),
                {
                  key: "all",
                  label: "All Years",
                  href: href({ year: "all" }),
                  active: board.year === null,
                },
              ]}
            />
          </div>
        </div>
        {teams.length > 0 ? (
          <EloBoard
            key={`${board.year ?? "all"}-${league ?? "all"}`}
            teams={teams}
            year={board.year}
          />
        ) : (
          <NoteTip label="這段期間這個賽區沒有打滿 10 局的隊伍。" />
        )}
      </section>

      <section aria-labelledby="bt-heading">
        <div className="mb-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <SectionTitle id="bt-heading" label="Backtest" sub="時間序列回測" icon={Target} />
            <InfoTip
              label={`每局只用該局之前的資料預測；兩隊各需 5 局以上歷史才納入。命中率＝模型看好的一方實際獲勝的比例，高於整體綠色、低於整體紅色；每組至少 ${MIN_SEGMENT} 筆才列出。`}
            />
          </div>
          <ul className="flex gap-1 text-xs" aria-label="回測層級">
            {(
              [
                ["series", "Series"],
                ["game", "Game"],
              ] as const
            ).map(([key, label]) => (
              <li key={key}>
                <Link
                  href={href({ level: key })}
                  scroll={false}
                  aria-current={level === key ? "page" : undefined}
                  className={`inline-flex h-7 items-center rounded-full px-2.5 ${
                    level === key ? "glow-on" : "text-muted hover:text-foreground"
                  }`}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)_minmax(0,1fr)]">
          <Calibration bins={card.backtest.calibration} />
          <SegmentTable
            caption="By Event"
            rows={segments[level].byCompetition}
            overall={segments[level].overall}
            unit={level === "series" ? "Series" : "Games"}
            logos
          />
          <SegmentTable
            caption="By Year"
            rows={segments[level].byYear}
            overall={segments[level].overall}
            unit={level === "series" ? "Series" : "Games"}
          />
        </div>
      </section>

      <DraftModelSection />

      <SelfEvalSection />

      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <section aria-labelledby="region-heading">
          <div className="mb-3 flex items-center gap-2">
            <SectionTitle
              id="region-heading"
              label="Regions"
              sub="賽區評分"
              mark={<AllRegionsMark size={14} />}
            />
            <InfoTip label="加在隊伍評分上的相對值，只在跨賽區對局更新。「其他」是本機未匯入的小賽區。" />
          </div>
          <RegionBars regions={card.regions} />
        </section>
        <section aria-labelledby="card-heading" className="text-sm">
          <div className="mb-3">
            <SectionTitle id="card-heading" label="Model Card" sub="模型說明" icon={FileText} />
          </div>
          <p className="text-muted">{card.description}</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-muted">
            {card.knownBias.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** BP 勝率模型（ADR-109）：每個階段是否贏過 Elo，以及賽前存下的預測賽後對得如何。 */
function DraftModelSection() {
  const report = draftModelReport();
  const { stages, from, to } = report.evaluation;
  const top = Math.max(...stages.map((s) => s.baselineLogLoss - s.logLoss), 0.0001);
  const final = stages.at(-1);
  return (
    <section aria-labelledby="draft-model-heading">
      <div className="mb-3 flex items-center gap-2">
        <SectionTitle id="draft-model-heading" label="Draft Model" sub="BP 勝率" icon={Swords} />
        <InfoTip
          label={`${report.version}：Elo 加上選角因素，每個 BP 階段各一組權重，每週用新比賽重新訓練。時間前推回測 ${from}～${to}，只有改善的 95% 區間完全大於 0 的階段才顯示模型勝率，其餘只顯示 Elo。`}
        />
      </div>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <ol className="grid grid-cols-[3rem_minmax(0,1fr)_4rem_4rem_2.5rem] items-center gap-x-3 gap-y-1 text-xs tabular-nums">
          <li className="contents text-muted">
            <span>Picks</span>
            <span>Lift</span>
            <span className="text-right">Model</span>
            <span className="text-right">Elo</span>
            <span className="text-right">On</span>
          </li>
          {stages.map((s) => {
            const lift = s.baselineLogLoss - s.logLoss;
            return (
              <li key={s.stage} className={`contents ${s.enabled ? "" : "text-muted"}`}>
                <span>{s.stage}</span>
                <MiniBar
                  ratio={Math.max(lift, 0) / top}
                  width="w-full"
                  className={s.enabled ? "bg-linear-to-r from-win/40 to-win" : "bg-foreground/30"}
                />
                <span className="text-right">{orMissing(pctText(s.accuracy))}</span>
                <span className="text-right text-muted">
                  {orMissing(pctText(s.baselineAccuracy))}
                </span>
                <span className={`text-right ${s.enabled ? "text-win" : ""}`}>
                  {s.enabled ? "On" : <Missing />}
                </span>
              </li>
            );
          })}
        </ol>
        <dl className="space-y-3 text-sm">
          {final && (
            <div>
              <dt className="flex items-center gap-1.5 text-xs text-muted">
                Backtest
                <InfoTip
                  label={`第 10 階段（選完），${final.n.toLocaleString()} 局。區間是 Log Loss 改善的 95% 信賴區間。`}
                />
              </dt>
              <dd className="tabular-nums">
                <span className="text-foreground">{final.logLoss.toFixed(4)}</span>
                <span className="text-muted"> / Elo {final.baselineLogLoss.toFixed(4)}</span>
                <span className="block text-xs text-muted">
                  Lift {final.liftLow.toFixed(4)}～{final.liftHigh.toFixed(4)}
                </span>
              </dd>
            </div>
          )}
          <div>
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              Live
              <InfoTip label="賽前在 LIVE 頁讀取轉播、10 手選完時存下的預測，賽後比對的實際表現（不是回測）。樣本少時波動很大。" />
            </dt>
            <dd className="tabular-nums">
              {report.live.n > 0 ? (
                <>
                  <span className="text-foreground">
                    {orMissing(pctText(report.live.accuracy), true)}
                  </span>
                  <span className="text-muted">
                    {" "}
                    / Elo {orMissing(pctText(report.live.eloAccuracy), true)}
                  </span>
                  <span className="block text-xs text-muted">
                    {gamesLabel(report.live.n)} · Log Loss {report.live.logLoss.toFixed(3)} / Elo{" "}
                    {report.live.eloLogLoss.toFixed(3)}
                  </span>
                </>
              ) : (
                <span className="text-muted">0 Games</span>
              )}
              {report.pending > 0 && (
                <span className="block text-xs text-muted">{report.pending} pending</span>
              )}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

type Card = ReturnType<ReturnType<typeof getPredictionService>["modelCard"]>;

/** 指標列：一眼看出模型有沒有比「一律 50%」好。 */
function Metrics({
  card,
  seriesOverall,
  gameOverall,
}: {
  card: Card;
  seriesOverall: Score;
  gameOverall: Score;
}) {
  const bt = card.backtest;
  const gain = (value: number | null, base: number) =>
    value === null ? null : ((base - value) / base) * 100;
  const logLossGain = gain(bt.logLoss, bt.baseline.logLoss);
  const brierGain = gain(bt.brier, bt.baseline.brier);
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-5 lg:grid-cols-5 lg:gap-x-0 lg:divide-v-rule">
      <Metric label="Series Accuracy" note="系列賽命中率：模型看好的一方實際勝出的比例">
        <span className="text-2xl font-bold tabular-nums">
          {orMissing(pctText(seriesOverall.accuracy))}
        </span>
        <span className="flex items-center gap-2 text-xs text-muted tabular-nums">
          <MiniBar ratio={seriesOverall.accuracy} className="fade-win" />
          {seriesOverall.n.toLocaleString("en-US")} S
        </span>
      </Metric>
      <Metric label="Game Accuracy" note="單局命中率">
        <span className="text-2xl font-bold tabular-nums">
          {orMissing(pctText(gameOverall.accuracy))}
        </span>
        <span className="flex items-center gap-2 text-xs text-muted tabular-nums">
          <MiniBar ratio={gameOverall.accuracy} className="fade-win" />
          {gameOverall.n.toLocaleString("en-US")} Games
        </span>
      </Metric>
      <Metric label="Log Loss" note="單局機率誤差，越低越好；百分比是相對「一律 50%」的改善幅度">
        <span className="text-2xl font-bold tabular-nums">{orMissing(fmt(bt.logLoss))}</span>
        <Gain value={logLossGain} base={bt.baseline.logLoss} />
      </Metric>
      <Metric label="Brier" note="單局機率誤差平方，越低越好；百分比是相對「一律 50%」的改善幅度">
        <span className="text-2xl font-bold tabular-nums">{orMissing(fmt(bt.brier))}</span>
        <Gain value={brierGain} base={bt.baseline.brier} />
      </Metric>
      <Metric label="Data" note={`模型版本 ${card.modelVersion}`}>
        <span className="text-2xl font-bold tabular-nums">
          {card.games.toLocaleString("en-US")}
          <span className="ml-1 text-sm font-normal text-muted">Games</span>
        </span>
        <span className="text-xs text-muted tabular-nums">
          {card.teams} Teams · {card.trainedRange.from?.slice(0, 4)}–
          {card.trainedRange.to?.slice(0, 4)}
        </span>
      </Metric>
    </dl>
  );
}

/** 相對「一律 50%」基準的改善幅度。 */
function Gain({ value, base }: { value: number | null; base: number }) {
  return (
    <span className="text-xs text-muted tabular-nums">
      vs 50% {orMissing(fmt(base), true)}
      {value !== null && (
        <span className={`ml-1.5 ${value > 0 ? "text-win" : "text-loss"}`}>
          {value > 0 ? "+" : "−"}
          {Math.abs(value).toFixed(1)}%
        </span>
      )}
    </span>
  );
}

function Metric({
  label,
  note,
  children,
}: {
  label: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 lg:px-6 lg:first:pl-0">
      <dt className="text-xs text-muted">
        <Tip label={note} mode="float" side="bottom" focusable>
          {label}
        </Tip>
      </dt>
      <dd className="flex flex-col gap-1">{children}</dd>
    </div>
  );
}

function Calibration({ bins }: { bins: Card["backtest"]["calibration"] }) {
  if (bins.length === 0) return <NoteTip label="尚無足夠資料回測。" />;
  return (
    <div>
      <h3 className="mb-1 flex items-center gap-1.5 text-xs text-muted">
        Calibration<span className="section-sub">校準</span>
        <InfoTip label="校準（單局）：點落在虛線上代表預測機率與實際勝率一致；點越大局數越多。" />
      </h3>
      <CalibrationChart bins={bins} />
      <table className="data-table mt-2 w-full text-xs tabular-nums">
        <thead>
          <tr className="text-muted">
            <th scope="col" className="text-left">
              Bin
            </th>
            <th scope="col" className="text-center">
              Predicted
            </th>
            <th scope="col" className="text-center">
              Actual
            </th>
            <th scope="col" className="text-center">
              <Tip label="局數" mode="float" align="right">
                <span>G</span>
              </Tip>
            </th>
          </tr>
        </thead>
        <tbody>
          {bins.map((c) => (
            <tr key={c.bin} className="hover-glow">
              <th scope="row" className="text-left font-normal text-muted">
                {c.bin}
              </th>
              <td className="text-center">{(c.predicted * 100).toFixed(0)}%</td>
              <td className="text-center">{(c.actual * 100).toFixed(0)}%</td>
              <td className="text-center text-muted">{c.n.toLocaleString("en-US")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 依賽事或年份的命中率與 Brier。 */
function SegmentTable({
  caption,
  rows,
  overall,
  unit,
  logos = false,
}: {
  caption: string;
  rows: Segment[];
  overall: Score;
  unit: string;
  logos?: boolean;
}) {
  const tone = (x: number | null, ref: number | null, higherBetter: boolean) => {
    if (x === null || ref === null || Math.abs(x - ref) < 0.005) return "";
    return x > ref === higherBetter ? "text-win" : "text-loss";
  };
  return (
    <table className="data-table w-full self-start text-sm tabular-nums">
      <caption className="mb-2 text-left text-xs text-muted">{caption}</caption>
      <thead>
        <tr className="text-muted">
          <th scope="col" className="text-left">
            <span className="sr-only">組別</span>
          </th>
          <th scope="col" className="text-center">
            {unit}
          </th>
          <th scope="col" className="text-center">
            Accuracy
          </th>
          <th scope="col" className="text-center">
            <Tip label="Brier：機率誤差平方的平均，越低越好" mode="float" align="right">
              <span>Brier</span>
            </Tip>
          </th>
        </tr>
      </thead>
      <tbody>
        {/* 整體列：淡底與各組區隔，是上色的比較基準。 */}
        <tr className="bg-foreground/[0.03] text-muted">
          <th scope="row" className="text-left font-normal">
            Overall
          </th>
          <td className="text-center">{overall.n.toLocaleString("en-US")}</td>
          <td className="text-center">
            <span className="inline-grid grid-cols-[2.5rem_3.25rem] items-center gap-2">
              <span aria-hidden="true" />
              <span className="text-right">{orMissing(pctText(overall.accuracy))}</span>
            </span>
          </td>
          <td className="text-center">{orMissing(fmt(overall.brier))}</td>
        </tr>
        {rows.map((r) => (
          <tr key={r.key} className="hover-glow">
            <th scope="row" className="text-left font-normal">
              <span className="inline-flex items-center gap-2">
                {logos && <CompetitionMark competition={{ id: r.key }} size={16} />}
                {r.label}
              </span>
            </th>
            <td className="text-center text-muted">{r.n.toLocaleString("en-US")}</td>
            <td className={`text-center ${tone(r.accuracy, overall.accuracy, true)}`}>
              {/* 比例條與百分比固定寬度並排，整欄對齊。 */}
              <span className="inline-grid grid-cols-[2.5rem_3.25rem] items-center gap-2">
                <MiniBar
                  ratio={r.accuracy}
                  width="w-10"
                  className={
                    r.accuracy !== null &&
                    overall.accuracy !== null &&
                    r.accuracy < overall.accuracy
                      ? "fade-loss"
                      : "fade-win"
                  }
                />
                <span className="text-right">{orMissing(pctText(r.accuracy))}</span>
              </span>
            </td>
            <td className={`text-center ${tone(r.brier, overall.brier, false)}`}>
              {orMissing(fmt(r.brier))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 賽區評分：以 0 為中線左右長（正綠負紅），賽區用 Logo。 */
function RegionBars({ regions }: { regions: Card["regions"] }) {
  const max = Math.max(...regions.map((r) => Math.abs(r.rating)), 1);
  const leagueOf = (region: string) => LEAGUES.find((l) => l.region === region);
  return (
    <ul className="grid grid-cols-[1.5rem_minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-3 text-sm tabular-nums">
      {regions.map((r) => {
        const league = leagueOf(r.region);
        const label = league ? competitionLabel(league.id) : "Others";
        const width = (Math.abs(r.rating) / max) * 50;
        return (
          <li key={r.region} className="contents">
            <Tip label={label} mode="float">
              {league ? (
                <CompetitionMark competition={{ id: league.id }} size={18} />
              ) : (
                <Flag size={15} aria-label={label} className="text-muted" />
              )}
            </Tip>
            <span
              aria-hidden="true"
              className="relative block h-0.5 rounded-full bg-surface-raised"
            >
              <span
                className={`absolute inset-y-0 rounded-full ${r.rating >= 0 ? "fade-win" : "fade-loss"}`}
                style={
                  r.rating >= 0
                    ? { left: "50%", width: `${width}%` }
                    : { right: "50%", width: `${width}%` }
                }
              />
            </span>
            <span className={`text-right ${r.rating >= 0 ? "text-win" : "text-loss"}`}>
              {signed(r.rating)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
