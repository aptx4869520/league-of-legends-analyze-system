import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { MatchRow } from "@/features/schedule/match-row";
import { StandingsTable } from "@/features/schedule/standings-table";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell, Panel } from "@/features/shell/page-shell";
import {
  BarRow,
  MiniBar,
  ObjectiveIcon,
  type ObjectiveKind,
  RateValue,
  ResultMark,
  RoleIcon,
  SplitBar,
  formatPct,
  rateTone,
  resultBorder,
} from "@/features/common/viz";
import { formatKda, formatSigned, type Average } from "@/lib/stats/kda";
import type { Rate } from "@/server/services/esports/team-service";
import { ROLE_LABELS, type Role } from "@/lib/domain/esports";
import { getTeamService } from "@/server/services/esports/team-service";

export default function TeamPage(props: PageProps<"/teams/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <p className="text-sm text-muted">載入中…</p>
        </PageShell>
      }
    >
      <TeamProfileView {...props} />
    </Suspense>
  );
}

async function TeamProfileView({ params }: PageProps<"/teams/[id]">) {
  await connection();
  const { id } = await params;
  const p = getTeamService().profile(id);
  if (!p) notFound();
  const roleLabel = (r: string) =>
    r in ROLE_LABELS ? ROLE_LABELS[r as Role] : r === "sub" ? "替補" : "教練";

  return (
    <PageShell
      left={
        <>
          <Panel label="即將開賽" id="upcoming-heading">
            {p.upcoming ? (
              <div className="-m-4 overflow-hidden rounded-lg">
                <MatchRow series={p.upcoming} />
              </div>
            ) : (
              <p className="text-sm text-muted">目前沒有已排定的比賽</p>
            )}
          </Panel>
          <Panel label="近期戰績" id="recent-heading">
            {p.recent.length === 0 ? (
              <p className="text-sm text-muted">尚無已結束的系列賽</p>
            ) : (
              <ul className="-my-1 divide-y divide-border">
                {p.recent.map((r) => (
                  <li key={r.series.id}>
                    <Link
                      href={`/series/${r.series.id}`}
                      className={`flex items-center gap-2 border-l-2 py-2 pl-2 text-sm hover:bg-surface-raised ${resultBorder(r.result)}`}
                    >
                      <ResultMark result={r.result} />
                      <span className="text-xs text-muted">vs</span>
                      <TeamMark team={r.opponent} size={18} />
                      <span className="min-w-0 flex-1 truncate">{r.opponent?.name ?? "待定"}</span>
                      <span className="tabular-nums">
                        {r.score ? `${r.score[0]} – ${r.score[1]}` : "–"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      }
      right={
        p.standings && (
          <Panel label={`戰績 · ${p.standings.competitionCode}`} id="standings-heading">
            <StandingsTable rows={p.standings.rows} highlightTeamId={p.team.id} />
            <p className="mt-3 text-xs text-muted">依已匯入的系列賽勝敗計算，非官方積分榜。</p>
          </Panel>
        )
      }
    >
      <Link href="/teams" className="text-sm text-muted hover:text-foreground">
        ← 隊伍
      </Link>
      <header className="mt-4 flex items-center gap-5 rounded-lg border border-border bg-surface p-6">
        <TeamMark team={p.team} size={88} />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-bold tracking-tight">{p.team.name}</h1>
          {p.record.games === 0 ? (
            <p className="mt-1 text-muted">尚無已結束的對局</p>
          ) : (
            <>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-lg text-muted">
                <span className="tabular-nums text-foreground">
                  {p.record.wins}W – {p.record.losses}L
                </span>
                <span aria-hidden="true">·</span>
                <RateValue rate={p.record.rate} games={p.record.games} className="font-semibold" />
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{p.record.games} 局</span>
              </p>
              <div className="mt-2 max-w-xs">
                <SplitBar left={p.record.wins} right={p.record.losses} />
              </div>
            </>
          )}
        </div>
      </header>

      <section aria-labelledby="roster-heading" className="mt-6">
        <h2 id="roster-heading" className="mb-2 text-sm text-muted">
          現役名單
        </h2>
        {p.roster.length === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
            尚無名單資料
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {p.roster.map((r) => (
              <li key={`${r.playerId}-${r.startDate}`}>
                <Link
                  href={`/players/${r.playerId}`}
                  className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface p-4 text-center hover:border-muted"
                >
                  <span className="flex items-center gap-1 self-start text-xs text-muted">
                    <RoleIcon role={r.role} />
                    {roleLabel(r.role)}
                  </span>
                  {/* 未取得授權的選手照片一律以剪影替代（ADR-014）。 */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 48 48"
                    className="h-14 w-14 text-surface-raised"
                    fill="currentColor"
                  >
                    <circle cx="24" cy="17" r="9" />
                    <path d="M6 44c0-10 8-16 18-16s18 6 18 16z" />
                  </svg>
                  <span className="font-semibold">{r.player.handle}</span>
                  <span className="flex gap-3 text-xs text-muted tabular-nums">
                    <span>{r.games} 局</span>
                    {r.kda.ratio !== null && (
                      <span>
                        <span className="font-semibold text-foreground">
                          {formatKda(r.kda.ratio, 2)}
                        </span>{" "}
                        KDA
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="team-stats-heading" className="mt-6">
        <h2 id="team-stats-heading" className="mb-2 text-sm text-muted">
          隊伍數據
        </h2>
        <dl className="grid grid-cols-1 divide-y divide-border rounded-lg border border-border bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Stat
            label="平均遊戲時長"
            sub={p.avgGameMinutes.value === null ? null : `${p.avgGameMinutes.games} 局`}
          >
            {p.avgGameMinutes.value === null ? (
              <span className="text-muted">無資料</span>
            ) : (
              <span className="tabular-nums">{p.avgGameMinutes.value.toFixed(1)}m</span>
            )}
          </Stat>
          <SideStat label="藍方勝率" value={p.blueSide} bar="bg-blue-side" />
          <SideStat label="紅方勝率" value={p.redSide} bar="bg-red-side" />
        </dl>
        {p.objectives.games === 0 ? (
          <p className="mt-2 text-xs text-muted">
            小龍、巴龍、首塔等物件數據需匯入賽後統計後才會顯示。
          </p>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-2 divide-x divide-y divide-border rounded-lg border border-border bg-surface sm:grid-cols-4 sm:divide-y-0">
              <AvgStat label="平均擊殺" value={p.objectives.kills} kind="kill" />
              <AvgStat label="平均推塔" value={p.objectives.towers} kind="tower" />
              <AvgStat label="平均小龍" value={p.objectives.dragons} kind="dragon" />
              <AvgStat label="平均巴龍" value={p.objectives.barons} kind="baron" />
            </dl>
            <dl className="mt-3 grid grid-cols-2 divide-x divide-y divide-border rounded-lg border border-border bg-surface sm:grid-cols-4 sm:divide-y-0">
              <SideStat label="首殺率" value={p.objectives.firstBlood} bar="bg-win" />
              <SideStat label="首塔率" value={p.objectives.firstTower} bar="bg-win" />
              <SideStat label="首龍率" value={p.objectives.firstDragon} bar="bg-win" />
              <SideStat label="首巴龍率" value={p.objectives.firstBaron} bar="bg-win" />
            </dl>
            <p className="mt-2 text-xs text-muted tabular-nums">
              物件數據來自 {p.objectives.games} 局有賽後統計的對局；15 分鐘平均經濟差{" "}
              {p.objectives.goldDiff15.value === null
                ? "無資料"
                : formatSigned(p.objectives.goldDiff15.value)}
              。
            </p>
          </>
        )}
      </section>

      <section aria-labelledby="history-heading" className="mt-6">
        <h2 id="history-heading" className="mb-2 text-sm text-muted">
          賽事歷程
        </h2>
        {p.competitions.length === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
            尚無已結束的對局
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
            {p.competitions.map((c) => (
              <li key={c.competition.id}>
                <BarRow ratio={c.rate ?? 0} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <span className="w-16 font-semibold">{c.competition.code}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">
                    {c.competition.season ?? ""}
                  </span>
                  <span className="text-xs text-muted tabular-nums">
                    {c.wins}W–{c.games - c.wins}L
                  </span>
                  <span className="w-10 text-right text-muted tabular-nums">{c.games}局</span>
                  <span className="w-14 text-right">
                    <RateValue rate={c.rate} games={c.games} />
                  </span>
                </BarRow>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted">
          底色長度代表勝率；高於 50% 以綠色標示，未滿 10 局以灰色表示樣本不足。
        </p>
      </section>
    </PageShell>
  );
}

function Stat({
  label,
  sub,
  children,
}: {
  label: string;
  sub?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center p-5 text-center">
      <dd className="text-2xl font-semibold">{children}</dd>
      <dt className="mt-1 text-xs tracking-wide text-muted">{label}</dt>
      {sub && <dd className="text-xs text-muted tabular-nums">{sub}</dd>}
    </div>
  );
}

function SideStat({ label, value, bar }: { label: string; value: Rate; bar: string }) {
  return (
    <Stat label={label} sub={value.games > 0 ? `${value.wins}/${value.games} 局` : null}>
      {value.rate === null ? (
        <span className="text-muted">無資料</span>
      ) : (
        <span className="flex flex-col items-center gap-2">
          <span className={`tabular-nums ${rateTone(value.rate, value.games)}`}>
            {formatPct(value.rate)}
          </span>
          <MiniBar ratio={value.rate} className={bar} width="w-20" />
        </span>
      )}
    </Stat>
  );
}

function AvgStat({ label, value, kind }: { label: string; value: Average; kind: ObjectiveKind }) {
  return (
    <Stat label={label} sub={value.games > 0 ? `${value.games} 局` : null}>
      {value.value === null ? (
        <span className="text-muted">無資料</span>
      ) : (
        <span className="inline-flex items-center gap-2 tabular-nums">
          <ObjectiveIcon kind={kind} size={20} />
          {value.value.toFixed(1)}
        </span>
      )}
    </Stat>
  );
}
