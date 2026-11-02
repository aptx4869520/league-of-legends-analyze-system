import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { DATA_MODE_LABELS } from "@/lib/domain/data-mode";
import { ROLE_LABELS, type Team } from "@/lib/domain/esports";
import { formatDateTime } from "@/lib/format";
import { getScheduleService, type GameDetail } from "@/server/services/esports/schedule-service";
import { startNextGameAction } from "./actions";
import { GameStats, hasPostGameStats } from "@/features/match/game-stats";
import { PredictionPanel } from "@/features/predict/prediction-panel";
import { getPredictionService } from "@/server/services/predict/prediction-service";
import { ResultChip, RoleIcon, SplitBar, formatPct } from "@/features/common/viz";
import { getTeamService, type FormEntry } from "@/server/services/esports/team-service";

export default function SeriesPage(props: PageProps<"/series/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <p className="text-sm text-muted">載入中…</p>
        </PageShell>
      }
    >
      <SeriesDetail {...props} />
    </Suspense>
  );
}

async function SeriesDetail({ params, searchParams }: PageProps<"/series/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const actionError = typeof sp.error === "string" ? sp.error : null;
  const detail = getScheduleService().seriesDetail(id);
  if (!detail) notFound();
  const { series: s, games, updatedAt } = detail;
  const teams = new Map([s.team1, s.team2].filter((t): t is Team => !!t).map((t) => [t.id, t]));
  const prediction =
    s.status !== "completed" && s.team1 && s.team2
      ? getPredictionService().predictSeries(s.id)
      : null;
  const teamService = getTeamService();
  // 交手與近況只看本場開賽前，避免洩漏本場結果。
  const h2h =
    s.team1 && s.team2 ? teamService.headToHead(s.team1.id, s.team2.id, s.scheduledAt) : null;
  const form1 = s.team1 ? teamService.form(s.team1.id, s.scheduledAt) : [];
  const form2 = s.team2 ? teamService.form(s.team2.id, s.scheduledAt) : [];

  return (
    <PageShell
      right={
        <>
          {prediction && s.team1 && s.team2 && (
            <Panel label="勝率估計" id="prediction-heading">
              <PredictionPanel prediction={prediction} team1={s.team1.code} team2={s.team2.code} />
            </Panel>
          )}
          <Panel label="資料來源" id="provenance-heading">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted">模式</dt>
              <dd>{DATA_MODE_LABELS[s.dataMode]}</dd>
              <dt className="text-muted">更新</dt>
              <dd className="tabular-nums">{formatDateTime(updatedAt)}</dd>
              <dt className="text-muted">延遲</dt>
              <dd>未知</dd>
            </dl>
            {s.dataMode === "simulated" && (
              <p className="mt-3 text-xs text-muted">此為模擬資料，不代表真實比賽。</p>
            )}
          </Panel>
        </>
      }
    >
      <Link href="/" className="text-sm text-muted hover:text-foreground">
        ← 賽程
      </Link>
      <header className="mt-4 rounded-lg border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
          <span>
            {s.competition.code}
            {s.stage && ` · ${s.stage}`} · BO{s.bestOf} · {formatDateTime(s.scheduledAt)}
          </span>
          <StatusBadge status={s.status} dataMode={s.dataMode} />
        </div>
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <TeamHeader team={s.team1} align="left" />
          <p className="text-3xl font-bold tabular-nums">
            {s.team1Score ?? "–"} <span className="text-muted">:</span> {s.team2Score ?? "–"}
          </p>
          <TeamHeader team={s.team2} align="right" />
        </div>
        {prediction?.sufficient && s.team1 && s.team2 && (
          <div className="mt-5 border-t border-border pt-4">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
              <p
                className={`text-3xl font-bold tabular-nums ${prediction.team1SeriesProbability > 0.5 ? "" : "text-muted"}`}
              >
                {formatPct(prediction.team1SeriesProbability, 0)}
              </p>
              <p className="text-center text-xs text-muted">模型估計勝率</p>
              <p
                className={`text-right text-3xl font-bold tabular-nums ${prediction.team1SeriesProbability < 0.5 ? "" : "text-muted"}`}
              >
                {formatPct(1 - prediction.team1SeriesProbability, 0)}
              </p>
            </div>
            <div className="mt-2">
              <SplitBar
                left={prediction.team1SeriesProbability}
                right={1 - prediction.team1SeriesProbability}
                leftClass="bg-blue-side"
                rightClass="bg-red-side"
              />
            </div>
            <p className="mt-2 text-center text-xs text-muted">非預言，詳見右欄說明與比分分布。</p>
          </div>
        )}
      </header>

      {h2h && s.team1 && s.team2 && (
        <section aria-labelledby="h2h-heading" className="mt-6">
          <h2 id="h2h-heading" className="mb-2 text-sm text-muted">
            交手紀錄（本場之前）
          </h2>
          <div className="rounded-lg border border-border bg-surface p-5">
            {h2h.meetings.length === 0 ? (
              <p className="text-sm text-muted">已匯入的資料中兩隊尚未交手。</p>
            ) : (
              <>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                  <div>
                    <p className="font-semibold">{s.team1.name}</p>
                    <p className="text-xs text-muted tabular-nums">{h2h.games.team1} 局勝</p>
                  </div>
                  <div className="text-center">
                    <p className="text-3xl font-bold tabular-nums">
                      <span className={h2h.games.team1 >= h2h.games.team2 ? "text-win" : ""}>
                        {h2h.games.team1}
                      </span>
                      <span className="mx-2 text-muted">–</span>
                      <span className={h2h.games.team2 >= h2h.games.team1 ? "text-loss" : ""}>
                        {h2h.games.team2}
                      </span>
                    </p>
                    <p className="text-xs text-muted tabular-nums">
                      {h2h.games.team1 + h2h.games.team2} 局 · 系列賽 {h2h.series.team1}–
                      {h2h.series.team2}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{s.team2.name}</p>
                    <p className="text-xs text-muted tabular-nums">{h2h.games.team2} 局勝</p>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-3 text-xs text-muted tabular-nums">
                  <span>
                    {formatPct(h2h.games.team1 / Math.max(1, h2h.games.team1 + h2h.games.team2), 0)}
                  </span>
                  <div className="flex-1">
                    <SplitBar left={h2h.games.team1} right={h2h.games.team2} />
                  </div>
                  <span>
                    {formatPct(h2h.games.team2 / Math.max(1, h2h.games.team1 + h2h.games.team2), 0)}
                  </span>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {s.team1 && s.team2 && (form1.length > 0 || form2.length > 0) && (
        <section aria-labelledby="form-heading" className="mt-6">
          <h2 id="form-heading" className="mb-2 text-sm text-muted">
            近期戰績（本場之前）
          </h2>
          <div className="overflow-hidden rounded-lg border border-border bg-surface">
            <div className="flex justify-between border-b border-border px-4 py-2 text-sm font-semibold">
              <span>{s.team1.name}</span>
              <span>{s.team2.name}</span>
            </div>
            <ol className="divide-y divide-border text-sm">
              {Array.from({ length: Math.max(form1.length, form2.length) }, (_, i) => (
                <li key={i} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-2">
                  <FormCell entry={form1[i]} align="right" />
                  <span className="flex gap-1">
                    <ResultChip result={form1[i]?.result ?? null} />
                    <ResultChip result={form2[i]?.result ?? null} />
                  </span>
                  <FormCell entry={form2[i]} align="left" />
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {canStartNextGame(s, games) && s.team1 && s.team2 && (
        <form
          action={startNextGameAction}
          className="mt-6 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-4 text-sm"
        >
          <input type="hidden" name="seriesId" value={s.id} />
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">第 {games.length + 1} 局藍方</span>
            <select
              name="blueTeamId"
              className="h-9 rounded-md border border-border bg-background px-2"
            >
              <option value={s.team1.id}>{s.team1.code}</option>
              <option value={s.team2.id}>{s.team2.code}</option>
            </select>
          </label>
          <button type="submit" className="h-9 rounded-md bg-foreground px-4 text-background">
            開始第 {games.length + 1} 局（手動記錄）
          </button>
        </form>
      )}
      {actionError && (
        <p role="alert" className="mt-3 text-sm text-loss">
          {actionError}
        </p>
      )}

      <section aria-labelledby="games-heading" className="mt-6">
        <h2 id="games-heading" className="mb-2 text-sm text-muted">
          對局
        </h2>
        {games.length === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-6 text-center text-sm text-muted">
            尚未開始
          </p>
        ) : (
          <ol className="space-y-3">
            {games.map((g) => (
              <GameCard key={g.id} game={g} teams={teams} />
            ))}
          </ol>
        )}
      </section>
    </PageShell>
  );
}

function TeamHeader({ team, align }: { team: Team | null; align: "left" | "right" }) {
  const className = `flex min-w-0 items-center gap-3 ${align === "right" ? "flex-row-reverse text-right" : ""}`;
  const body = (
    <>
      <TeamMark team={team} size={48} />
      <div className="min-w-0">
        <p className="truncate text-lg font-semibold">{team?.name ?? "待定"}</p>
        <p className="text-sm text-muted">{team?.code ?? ""}</p>
      </div>
    </>
  );
  return team ? (
    <Link href={`/teams/${team.id}`} className={`${className} hover:opacity-80`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function GameCard({ game, teams }: { game: GameDetail; teams: Map<string, Team> }) {
  const code = (id: string | null) => (id ? (teams.get(id)?.code ?? id) : "待定");
  const minutes =
    game.startedAt && game.endedAt
      ? Math.round((Date.parse(game.endedAt) - Date.parse(game.startedAt)) / 60000)
      : null;
  const sides = [
    { label: "藍方", teamId: game.blueTeamId, color: "border-blue-side" },
    { label: "紅方", teamId: game.redTeamId, color: "border-red-side" },
  ];
  return (
    <li className="rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          第 {game.ordinal} 局
          <Link
            href={`/series/${game.seriesId}/games/${game.ordinal}`}
            className="ml-3 text-sm font-normal text-accent hover:underline"
          >
            開啟控制台 →
          </Link>
          <Link
            href={`/series/${game.seriesId}/games/${game.ordinal}/draft`}
            className="ml-3 text-sm font-normal text-accent hover:underline"
          >
            BP 看板 →
          </Link>
        </p>
        <StatusBadge status={game.status} dataMode={game.dataMode} />
      </div>
      <p className="mt-1 text-sm text-muted">
        <span className="text-blue-side">{code(game.blueTeamId)}</span> vs{" "}
        <span className="text-red-side">{code(game.redTeamId)}</span>
        {game.winnerTeamId && (
          <>
            {" "}
            · 勝方 <span className="text-foreground">{code(game.winnerTeamId)}</span>
          </>
        )}
        {minutes !== null && <> · {minutes} 分鐘</>}
        {game.patchVersion && <> · 版本 {game.patchVersion}</>}
      </p>
      {hasPostGameStats(game) ? (
        <GameStats game={game} teams={teams} />
      ) : (
        game.participants.length > 0 && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {sides.map((side) => (
              <ul key={side.label} className={`space-y-1 border-l-2 pl-3 text-sm ${side.color}`}>
                {game.participants
                  .filter((p) => p.teamId === side.teamId)
                  .map((p) => (
                    <li key={p.playerId} className="flex items-center gap-2">
                      <span className="flex w-6 justify-center" title={ROLE_LABELS[p.role]}>
                        <RoleIcon role={p.role} />
                        <span className="sr-only">{ROLE_LABELS[p.role]}</span>
                      </span>
                      <span className="font-medium">{p.handle}</span>
                      <span className="ml-auto text-muted">
                        {p.championSlug ? (
                          <Link
                            href={`/champions/${p.championSlug}`}
                            className="hover:text-foreground"
                          >
                            {p.championName}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </span>
                    </li>
                  ))}
              </ul>
            ))}
          </div>
        )
      )}
    </li>
  );
}

function FormCell({ entry, align }: { entry?: FormEntry; align: "left" | "right" }) {
  if (!entry) return <span />;
  const score = entry.score ? `${entry.score[0]}–${entry.score[1]}` : "–";
  const name = (
    <Link
      href={`/series/${entry.series.id}`}
      className="min-w-0 truncate text-muted hover:text-foreground"
    >
      {entry.opponent?.name ?? "待定"}
    </Link>
  );
  const scoreEl = <span className="shrink-0 tabular-nums">{score}</span>;
  return (
    <span className={`flex min-w-0 items-center gap-2 ${align === "right" ? "justify-end" : ""}`}>
      {align === "right" ? (
        <>
          {name}
          {scoreEl}
        </>
      ) : (
        <>
          {scoreEl}
          {name}
        </>
      )}
    </span>
  );
}

function canStartNextGame(s: { status: string; bestOf: number }, games: GameDetail[]): boolean {
  return (
    s.status !== "completed" &&
    s.status !== "cancelled" &&
    games.length < s.bestOf &&
    games.every((g) => g.status === "completed")
  );
}
