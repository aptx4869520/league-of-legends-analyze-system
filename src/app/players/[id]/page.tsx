import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameImage } from "@/features/catalog/game-image";
import {
  BarRow,
  RateValue,
  ResultMark,
  RoleIcon,
  SplitBar,
  StatTile,
  resultBorder,
} from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { formatDateTime } from "@/lib/format";
import { formatKda, formatSigned, kdaRatio } from "@/lib/stats/kda";
import { ROLE_LABELS, type Role } from "@/lib/domain/esports";
import { getTeamService } from "@/server/services/esports/team-service";

export default function PlayerPage(props: PageProps<"/players/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <p className="text-sm text-muted">載入中…</p>
        </PageShell>
      }
    >
      <PlayerView {...props} />
    </Suspense>
  );
}

async function PlayerView({ params }: PageProps<"/players/[id]">) {
  await connection();
  const { id } = await params;
  const p = getTeamService().player(id);
  if (!p) notFound();
  const roleName = p.role && (p.role in ROLE_LABELS ? ROLE_LABELS[p.role as Role] : p.role);
  const maxGames = Math.max(1, ...p.champions.map((c) => c.games));

  return (
    <PageShell
      left={
        <Panel label="近期對局" id="recent-games-heading">
          {p.recentGames.length === 0 ? (
            <p className="text-sm text-muted">尚無出賽紀錄</p>
          ) : (
            <ul className="-m-4 divide-y divide-border">
              {p.recentGames.map((g) => (
                <li key={g.gameId}>
                  <Link
                    href={`/series/${g.seriesId}`}
                    className={`flex items-center gap-2.5 border-l-2 px-3 py-2 hover:bg-surface-raised ${resultBorder(g.result)}`}
                  >
                    {g.championImage ? (
                      <GameImage
                        src={g.championImage}
                        alt=""
                        label={g.championName ?? "?"}
                        size={32}
                      />
                    ) : (
                      <span className="h-8 w-8 shrink-0 rounded bg-surface-raised" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm">
                        <ResultMark result={g.result} />
                        <span className="text-xs text-muted">vs</span>
                        <span className="truncate">{g.opponent?.name ?? "待定"}</span>
                      </span>
                      <span className="block text-xs text-muted tabular-nums">
                        {formatDateTime(g.scheduledAt)}
                        {g.minutes !== null && ` · ${g.minutes}min`}
                        {g.championName && ` · ${g.championName}`}
                      </span>
                    </span>
                    {g.kills !== null && g.deaths !== null && g.assists !== null && (
                      <span className="shrink-0 text-right text-sm tabular-nums">
                        <span className="block">
                          {g.kills}/<span className="text-loss">{g.deaths}</span>/{g.assists}
                        </span>
                        <span className="block text-xs text-muted">
                          {formatKda(kdaRatio(g.kills, g.deaths, g.assists))} KDA
                        </span>
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      }
    >
      {p.team && (
        <Link href={`/teams/${p.team.id}`} className="text-sm text-muted hover:text-foreground">
          ← {p.team.name}
        </Link>
      )}
      <header className="mt-4 rounded-lg border border-border bg-surface p-6">
        {p.team && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <TeamMark team={p.team} size={20} />
            {p.team.code}
          </p>
        )}
        <h1 className="mt-1 flex items-center gap-3 text-4xl font-bold tracking-tight">
          {p.role && <RoleIcon role={p.role} size={28} />}
          {p.player.handle}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {[roleName, p.player.realName, p.player.nationality].filter(Boolean).join(" · ") ||
            "無其他資料"}
        </p>
      </header>

      <section aria-labelledby="highlights-heading" className="mt-6">
        <h2 id="highlights-heading" className="mb-2 text-sm text-muted">
          概覽（已匯入的比賽）
        </h2>
        <dl className="grid grid-cols-2 divide-x divide-y divide-border rounded-lg border border-border bg-surface sm:grid-cols-4 sm:divide-y-0">
          <StatTile
            label="出賽局數"
            value={p.record.games}
            sub={
              p.record.games > 0 ? (
                <span className="flex flex-col gap-1.5">
                  <span className="tabular-nums">
                    {p.record.wins}W – {p.record.games - p.record.wins}L
                  </span>
                  <SplitBar left={p.record.wins} right={p.record.games - p.record.wins} />
                </span>
              ) : (
                "無資料"
              )
            }
          />
          <StatTile
            label="勝率"
            value={<RateValue rate={p.record.rate} games={p.record.games} />}
            sub={p.record.games > 0 && p.record.games < 10 ? "樣本不足（未滿 10 局）" : null}
          />
          <StatTile
            label="KDA"
            value={formatKda(p.kda.ratio, 2)}
            tone={p.kda.ratio === null ? "text-muted" : ""}
            sub={
              p.kda.games > 0
                ? `平均 ${(p.kda.kills / p.kda.games).toFixed(1)} / ${(p.kda.deaths / p.kda.games).toFixed(1)} / ${(p.kda.assists / p.kda.games).toFixed(1)}（${p.kda.games} 局）`
                : "需賽後統計"
            }
          />
          <StatTile
            label="使用英雄數"
            value={p.champions.length}
            sub={
              p.champions[0]?.name
                ? `最常用：${p.champions[0].name}（${p.champions[0].games} 局）`
                : null
            }
          />
        </dl>
      </section>

      <section aria-labelledby="averages-heading" className="mt-6">
        <h2 id="averages-heading" className="mb-2 text-sm text-muted">
          分均與對線數據
        </h2>
        {p.averages.csPerMin.games === 0 && p.averages.goldDiff15.games === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
            需匯入賽後統計（補刀、經濟、傷害、15 分鐘差距）後才會顯示。
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface text-sm">
            {(
              [
                ["分均補刀", p.averages.csPerMin, (v: number) => v.toFixed(1)],
                ["分均經濟", p.averages.goldPerMin, (v: number) => Math.round(v).toString()],
                ["分均傷害", p.averages.damagePerMin, (v: number) => Math.round(v).toString()],
                ["視野分數", p.averages.visionScore, (v: number) => v.toFixed(1)],
                ["15 分經濟差", p.averages.goldDiff15, (v: number) => formatSigned(v)],
                ["15 分補刀差", p.averages.csDiff15, (v: number) => formatSigned(v, 1)],
                ["15 分經驗差", p.averages.xpDiff15, (v: number) => formatSigned(v)],
              ] as const
            ).map(([label, avg, fmt]) => (
              <li key={label} className="flex items-center gap-3 px-4 py-2.5">
                <span className="flex-1">{label}</span>
                <span className="text-xs text-muted tabular-nums">{avg.games} 局</span>
                <span
                  className={`w-16 text-right font-semibold tabular-nums ${
                    avg.value === null
                      ? "text-muted"
                      : label.startsWith("15") && avg.value > 0
                        ? "text-win"
                        : label.startsWith("15") && avg.value < 0
                          ? "text-loss"
                          : ""
                  }`}
                >
                  {avg.value === null ? "–" : fmt(avg.value)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted">
          15 分鐘差距為與對位選手相比；正值綠色、負值紅色。排名需更多選手樣本，暫不提供。
        </p>
      </section>

      <section aria-labelledby="history-heading" className="mt-6">
        <h2 id="history-heading" className="mb-2 text-sm text-muted">
          出賽歷程
        </h2>
        {p.competitions.length === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
            尚無出賽紀錄
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
            {p.competitions.map((c) => (
              <li key={`${c.competition.id}-${c.teamCode}`}>
                <BarRow ratio={c.rate ?? 0} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <span className="w-16 font-semibold">{c.competition.code}</span>
                  <span className="text-muted">{c.competition.season ?? ""}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">· {c.teamCode ?? "—"}</span>
                  <span className="w-10 text-right text-muted tabular-nums">{c.games}局</span>
                  <span className="w-14 text-right">
                    <RateValue rate={c.rate} games={c.games} />
                  </span>
                  <span className="w-20 text-right text-muted tabular-nums">
                    {c.kda && c.kda.ratio !== null ? `${formatKda(c.kda.ratio)} KDA` : "–"}
                  </span>
                </BarRow>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="pool-heading" className="mt-6">
        <h2 id="pool-heading" className="mb-2 text-sm text-muted">
          英雄池
        </h2>
        {p.champions.length === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
            尚無出賽英雄資料
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-surface text-sm">
            <div className="flex justify-between px-4 py-2 text-xs text-muted">
              <span>英雄</span>
              <span className="flex gap-6">
                <span className="w-16 text-right">KDA</span>
                <span>場數</span>
                <span className="w-14 text-right">勝率</span>
              </span>
            </div>
            <ul className="divide-y divide-border border-t border-border">
              {p.champions.map((c) => (
                <li key={c.championId}>
                  <BarRow ratio={c.games / maxGames} className="flex items-center gap-3 px-4 py-2">
                    {c.image ? (
                      <GameImage src={c.image} alt="" label={c.name ?? "?"} size={28} />
                    ) : (
                      <span className="h-7 w-7 shrink-0 rounded bg-surface-raised" />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {c.slug ? (
                        <Link href={`/champions/${c.slug}`} className="hover:underline">
                          {c.name}
                        </Link>
                      ) : (
                        <span className="text-muted">英雄 #{c.championId}</span>
                      )}
                    </span>
                    <span className="w-16 text-right text-xs text-muted tabular-nums">
                      {c.kda.ratio !== null ? `${formatKda(c.kda.ratio)} KDA` : ""}
                    </span>
                    <span className="text-muted tabular-nums">{c.games}</span>
                    <span className="w-14 text-right">
                      <RateValue rate={c.rate} games={c.games} />
                    </span>
                  </BarRow>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-2 text-xs text-muted">
          底色長度代表使用場數；KDA 只計入有賽後統計的局。單排資料待 Riot key（ADR-015）。
        </p>
      </section>
    </PageShell>
  );
}
