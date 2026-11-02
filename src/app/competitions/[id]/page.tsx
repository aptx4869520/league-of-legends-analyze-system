import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameImage } from "@/features/catalog/game-image";
import { MiniBar, RateValue, RoleIcon, formatPct, roleShort } from "@/features/common/viz";
import { MatchRow } from "@/features/schedule/match-row";
import { StandingsTable } from "@/features/schedule/standings-table";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/domain/esports";
import { formatDateTime } from "@/lib/format";
import { formatKda, formatSigned, type Average } from "@/lib/stats/kda";
import {
  getCompetitionService,
  type ChampionStatRow,
  type CompetitionDetail,
  type PlayerStatRow,
  type TeamStatRow,
} from "@/server/services/esports/competition-service";
import type { ChampionRef } from "@/server/services/esports/schedule-service";
import type { KdaSummary, Rate } from "@/server/services/esports/team-service";
import { getPredictionService } from "@/server/services/predict/prediction-service";

type Tab = "overview" | "matches" | "stats";
type StatView = "players" | "teams" | "champions";

interface Query {
  year: number | null;
  tab: Tab;
  list: "schedule" | "results";
  view: StatView;
  role: Role | null;
  sort: string | null;
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;

export default function CompetitionPage(props: PageProps<"/competitions/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <p className="text-sm text-muted">載入中…</p>
        </PageShell>
      }
    >
      <CompetitionView {...props} />
    </Suspense>
  );
}

async function CompetitionView({ params, searchParams }: PageProps<"/competitions/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const yearParam = typeof sp.year === "string" ? Number(sp.year) : null;
  const service = getCompetitionService();
  const d = service.detail(id, Number.isInteger(yearParam) ? yearParam : null);
  if (!d) notFound();
  const q: Query = {
    year: d.year,
    tab: pick(sp.tab, ["overview", "matches", "stats"] as const, "overview"),
    list: pick(
      sp.list,
      ["schedule", "results"] as const,
      d.upcoming.length ? "schedule" : "results",
    ),
    view: pick(sp.view, ["players", "teams", "champions"] as const, "players"),
    role:
      typeof sp.role === "string" && (ROLES as readonly string[]).includes(sp.role)
        ? (sp.role as Role)
        : null,
    sort: typeof sp.sort === "string" ? sp.sort : null,
  };
  const href = (next: Partial<Query>) => {
    const m = { ...q, ...next };
    const p = new URLSearchParams();
    if (m.year !== null && m.year !== d.years[0]) p.set("year", String(m.year));
    if (m.tab !== "overview") p.set("tab", m.tab);
    if (m.tab === "matches") p.set("list", m.list);
    if (m.tab === "stats") {
      if (m.view !== "players") p.set("view", m.view);
      if (m.role) p.set("role", m.role);
      if (m.sort) p.set("sort", m.sort);
    }
    const s = p.toString();
    return `/competitions/${d.competition.id}${s ? `?${s}` : ""}`;
  };
  const others = service.list();

  return (
    <PageShell
      left={
        <Panel label="賽事" id="competitions-heading">
          <ul className="space-y-1">
            {others.map((c) => (
              <li key={c.competition.id}>
                <Link
                  href={`/competitions/${c.competition.id}`}
                  aria-current={c.competition.id === d.competition.id ? "page" : undefined}
                  className={`flex items-center justify-between rounded px-2 py-1.5 text-sm hover:bg-surface-raised ${
                    c.competition.id === d.competition.id ? "bg-surface-raised font-semibold" : ""
                  }`}
                >
                  <span>{c.competition.code}</span>
                  {c.ongoing ? (
                    <span className="text-xs text-win">● 進行中</span>
                  ) : (
                    <span className="text-xs text-muted">{c.years[0] ?? ""}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      }
      right={
        <Panel label={`戰績 · ${d.competition.code} ${d.year ?? ""}`} id="standings-heading">
          <StandingsTable rows={d.standings} />
          <p className="mt-3 text-xs text-muted">依已匯入的系列賽勝敗計算，非官方積分榜。</p>
        </Panel>
      }
    >
      <Link href="/competitions" className="text-sm text-muted hover:text-foreground">
        ← 賽事
      </Link>
      <header className="mt-4 rounded-lg border border-border bg-surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {d.competition.code} {d.year ?? ""}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {d.competition.name}
              {d.firstAt && (
                <span className="tabular-nums">
                  {" "}
                  · {formatDateTime(d.firstAt)} – {formatDateTime(d.lastAt)}
                </span>
              )}
              {d.competition.region && ` · ${d.competition.region}`}
            </p>
          </div>
          {d.years.length > 1 && (
            <nav aria-label="年度" className="flex flex-wrap gap-1">
              {d.years.map((y) => (
                <Link
                  key={y}
                  href={href({ year: y, sort: null })}
                  aria-current={y === d.year ? "page" : undefined}
                  className={`rounded-md border px-3 py-1.5 text-sm tabular-nums ${
                    y === d.year
                      ? "border-foreground font-semibold"
                      : "border-border text-muted hover:text-foreground"
                  }`}
                >
                  {y}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </header>

      <nav aria-label="分頁" className="mt-4 flex gap-1 border-b border-border">
        {(
          [
            ["overview", "總覽"],
            ["matches", "比賽"],
            ["stats", "統計"],
          ] as const
        ).map(([t, label]) => (
          <Link
            key={t}
            href={href({ tab: t, sort: null })}
            aria-current={q.tab === t ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2 text-sm ${
              q.tab === t
                ? "border-foreground font-semibold"
                : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="mt-4">
        {d.year === null ? (
          <p className="rounded-lg border border-border bg-surface p-8 text-center text-sm text-muted">
            這個賽事尚未匯入任何比賽。
          </p>
        ) : q.tab === "overview" ? (
          <Overview d={d} />
        ) : q.tab === "matches" ? (
          <Matches d={d} q={q} href={href} />
        ) : (
          <Stats d={d} q={q} href={href} />
        )}
      </div>
    </PageShell>
  );
}

function Overview({ d }: { d: CompetitionDetail }) {
  const total = new Set(d.stages.flatMap((s) => s.teams.map((t) => t.id))).size;
  return (
    <section aria-labelledby="participants-heading">
      <h2 id="participants-heading" className="mb-2 flex items-baseline gap-2 text-sm text-muted">
        參賽隊伍 <span className="tabular-nums">{total} 隊</span>
      </h2>
      <div className="space-y-4">
        {d.stages.map((s) => (
          <div key={s.stage} className="overflow-hidden rounded-lg border border-border bg-surface">
            <p className="border-b border-border px-4 py-2 text-xs tracking-wide text-muted">
              {s.stage.toUpperCase()} <span className="tabular-nums">· {s.teams.length} 隊</span>
            </p>
            {s.teams.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">隊伍待定</p>
            ) : (
              <ul className="grid grid-cols-2 divide-x divide-y divide-border sm:grid-cols-4 lg:grid-cols-5">
                {s.teams.map((t) => (
                  <li key={t.id}>
                    <Link
                      href={`/teams/${t.id}`}
                      className="flex flex-col items-center gap-3 px-4 py-6 hover:bg-surface-raised"
                    >
                      <TeamMark team={t} size={56} />
                      <span className="font-semibold">{t.code}</span>
                      <span className="w-full truncate text-center text-xs text-muted">
                        {t.name}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function Matches({
  d,
  q,
  href,
}: {
  d: CompetitionDetail;
  q: Query;
  href: (n: Partial<Query>) => string;
}) {
  const list = q.list === "schedule" ? d.upcoming : d.results;
  const predictions = q.list === "schedule" ? getPredictionService().predictMany(list) : new Map();
  return (
    <section aria-label="比賽">
      <div className="flex items-center justify-between">
        <div
          role="group"
          aria-label="檢視"
          className="flex rounded-full border border-border p-0.5"
        >
          {(["schedule", "results"] as const).map((v) => (
            <Link
              key={v}
              href={href({ list: v })}
              aria-current={q.list === v ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 text-sm ${
                q.list === v ? "bg-foreground text-background" : "text-muted hover:text-foreground"
              }`}
            >
              {v === "schedule" ? "賽程" : "結果"}
            </Link>
          ))}
        </div>
        <span className="text-xs text-muted tabular-nums">{list.length} 場</span>
      </div>
      {list.length === 0 ? (
        <p className="mt-4 rounded-lg border border-border bg-surface p-6 text-center text-sm text-muted">
          {q.list === "schedule" ? "沒有尚未開打的比賽" : "尚無已結束的比賽"}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
          {list.map((s) => {
            const p = predictions.get(s.id);
            return (
              <li key={s.id}>
                <MatchRow
                  series={s}
                  team1Probability={p?.sufficient ? p.team1SeriesProbability : null}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ---------- 統計 ---------- */

const avgValue = (a: Average) => a.value;
const rateValue = (r: Rate) => r.rate;
const kdaValue = (k: KdaSummary) => (k.ratio === "perfect" ? Number.POSITIVE_INFINITY : k.ratio);

/** 由大到小；null 一律排最後。 */
function sortRows<T>(rows: T[], key: (r: T) => number | null, tie: (r: T) => number): T[] {
  return [...rows].sort((a, b) => {
    const va = key(a);
    const vb = key(b);
    if (va === null && vb === null) return tie(b) - tie(a);
    if (va === null) return 1;
    if (vb === null) return -1;
    return vb - va || tie(b) - tie(a);
  });
}

interface Column<T> {
  key: string;
  label: string;
  title?: string;
  value: (r: T) => number | null;
  render: (r: T, max: number) => React.ReactNode;
}

function Stats({
  d,
  q,
  href,
}: {
  d: CompetitionDetail;
  q: Query;
  href: (n: Partial<Query>) => string;
}) {
  return (
    <section aria-label="統計">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="統計類別" className="flex gap-1">
          {(
            [
              ["players", "選手"],
              ["teams", "隊伍"],
              ["champions", "英雄"],
            ] as const
          ).map(([v, label]) => (
            <Link
              key={v}
              href={href({ view: v, sort: null, role: v === "teams" ? null : q.role })}
              aria-current={q.view === v ? "page" : undefined}
              className={`rounded-md border px-3 py-1.5 text-sm ${
                q.view === v
                  ? "border-foreground font-semibold"
                  : "border-border text-muted hover:text-foreground"
              }`}
            >
              {label}
            </Link>
          ))}
        </div>
        {q.view !== "teams" && (
          <div role="group" aria-label="路線" className="flex rounded-md border border-border">
            <Link
              href={href({ role: null })}
              aria-current={q.role === null ? "page" : undefined}
              className={`px-3 py-1.5 text-xs ${q.role === null ? "bg-surface-raised font-semibold" : "text-muted"}`}
            >
              全部
            </Link>
            {ROLES.map((r) => (
              <Link
                key={r}
                href={href({ role: r })}
                aria-current={q.role === r ? "page" : undefined}
                title={ROLE_LABELS[r]}
                className={`flex items-center px-2.5 py-1.5 ${q.role === r ? "bg-surface-raised" : ""}`}
              >
                <RoleIcon role={r} className={q.role === r ? "text-foreground" : "text-muted"} />
                <span className="sr-only">{ROLE_LABELS[r]}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
      <div className="mt-4">
        {q.view === "players" ? (
          <PlayerTable
            rows={d.players.filter((p) => !q.role || p.role === q.role)}
            q={q}
            href={href}
          />
        ) : q.view === "teams" ? (
          <TeamTable rows={d.teams} q={q} href={href} />
        ) : (
          <ChampionTable
            rows={d.champions.filter((c) => !q.role || c.roles[0] === q.role)}
            q={q}
            href={href}
          />
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        點欄位標題可排序（由大到小）。勝率未滿 10
        局以灰色表示樣本不足；KDA、分均等只計入有賽後統計的局，「–」表示無資料。
      </p>
    </section>
  );
}

function StatTable<T>({
  rows,
  columns,
  sort,
  defaultSort,
  rowKey,
  lead,
  leadLabel,
  href,
}: {
  rows: T[];
  columns: Column<T>[];
  sort: string | null;
  defaultSort: string;
  rowKey: (r: T) => string;
  lead: (r: T) => React.ReactNode;
  leadLabel: string;
  href: (n: Partial<Query>) => string;
}) {
  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-border bg-surface p-6 text-center text-sm text-muted">
        沒有符合的資料
      </p>
    );
  }
  const active = columns.find((c) => c.key === sort) ?? columns.find((c) => c.key === defaultSort)!;
  const sorted = sortRows(rows, active.value, (r) => columns[0].value(r) ?? 0);
  const maxOf = new Map(
    columns.map((c) => [
      c.key,
      Math.max(
        0,
        ...rows.map((r) => c.value(r)).filter((v): v is number => v !== null && Number.isFinite(v)),
      ),
    ]),
  );
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full min-w-[44rem] text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted">
            <th scope="col" className="w-10 px-3 py-2 text-left font-normal">
              #
            </th>
            <th scope="col" className="px-2 py-2 text-left font-normal">
              {leadLabel}
            </th>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className="px-2 py-2 text-right font-normal"
                aria-sort={c.key === active.key ? "descending" : undefined}
              >
                <Link
                  href={href({ sort: c.key })}
                  title={c.title}
                  className={
                    c.key === active.key ? "font-semibold text-foreground" : "hover:text-foreground"
                  }
                >
                  {c.label}
                  {c.key === active.key && <span aria-hidden="true"> ↓</span>}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={rowKey(r)} className="border-t border-border">
              <td className="px-3 py-2 text-muted tabular-nums">{i + 1}</td>
              <td className="px-2 py-2">{lead(r)}</td>
              {columns.map((c) => (
                <td key={c.key} className="px-2 py-2 text-right tabular-nums">
                  {c.render(r, maxOf.get(c.key) ?? 0)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const dash = <span className="text-muted">–</span>;

function avgCell(a: Average, fmt: (v: number) => string) {
  return a.value === null ? dash : fmt(a.value);
}

function barCell(a: Average, max: number, fmt: (v: number) => string) {
  if (a.value === null) return dash;
  return (
    <span className="inline-flex flex-col items-end gap-1">
      {fmt(a.value)}
      <MiniBar ratio={max > 0 ? a.value / max : null} className="bg-win" width="w-14" />
    </span>
  );
}

function signedCell(a: Average, digits = 0) {
  if (a.value === null) return dash;
  return (
    <span className={a.value > 0 ? "text-win" : a.value < 0 ? "text-loss" : ""}>
      {formatSigned(a.value, digits)}
    </span>
  );
}

function rateCell(r: Rate) {
  return r.rate === null ? dash : formatPct(r.rate, 0);
}

function kdaCell(k: KdaSummary) {
  return k.ratio === null ? dash : <span className="font-semibold">{formatKda(k.ratio)}</span>;
}

function ChampionIcons({ champions }: { champions: ChampionRef[] }) {
  return (
    <span className="flex justify-end gap-1">
      {champions.map((c) =>
        c.image ? (
          <GameImage
            key={c.id}
            src={c.image}
            alt={c.name ?? c.id}
            label={c.name ?? "?"}
            size={24}
          />
        ) : (
          <span key={c.id} className="text-xs text-muted">
            {c.name ?? c.id}
          </span>
        ),
      )}
    </span>
  );
}

function PlayerTable({
  rows,
  q,
  href,
}: {
  rows: PlayerStatRow[];
  q: Query;
  href: (n: Partial<Query>) => string;
}) {
  const columns: Column<PlayerStatRow>[] = [
    { key: "games", label: "場數", value: (r) => r.games, render: (r) => r.games },
    {
      key: "wr",
      label: "勝率",
      value: (r) => r.rate,
      render: (r) => <RateValue rate={r.rate} games={r.games} />,
    },
    { key: "kda", label: "KDA", value: (r) => kdaValue(r.kda), render: (r) => kdaCell(r.kda) },
    {
      key: "dpm",
      label: "DPM",
      title: "分均傷害",
      value: (r) => avgValue(r.damagePerMin),
      render: (r, max) => barCell(r.damagePerMin, max, (v) => Math.round(v).toString()),
    },
    {
      key: "csm",
      label: "CSM",
      title: "分均補刀",
      value: (r) => avgValue(r.csPerMin),
      render: (r) => avgCell(r.csPerMin, (v) => v.toFixed(1)),
    },
    {
      key: "gd15",
      label: "GD@15",
      title: "15 分鐘經濟差",
      value: (r) => avgValue(r.goldDiff15),
      render: (r) => signedCell(r.goldDiff15),
    },
    {
      key: "csd15",
      label: "CSD@15",
      title: "15 分鐘補刀差",
      value: (r) => avgValue(r.csDiff15),
      render: (r) => signedCell(r.csDiff15, 1),
    },
    {
      key: "kp",
      label: "KP%",
      title: "參團率",
      value: (r) => avgValue(r.killParticipation),
      render: (r) => avgCell(r.killParticipation, (v) => formatPct(v, 0)),
    },
    {
      key: "champs",
      label: "英雄",
      value: (r) => r.champions.length,
      render: (r) => <ChampionIcons champions={r.champions} />,
    },
  ];
  return (
    <StatTable
      rows={rows}
      columns={columns}
      sort={q.sort}
      defaultSort="kda"
      rowKey={(r) => `${r.playerId}|${r.team?.id ?? ""}`}
      leadLabel="選手"
      href={href}
      lead={(r) => (
        <span className="flex items-center gap-2">
          <TeamMark team={r.team} size={20} />
          <span title={ROLE_LABELS[r.role]}>
            <RoleIcon role={r.role} />
          </span>
          <Link href={`/players/${r.playerId}`} className="font-semibold hover:underline">
            {r.handle}
          </Link>
        </span>
      )}
    />
  );
}

function TeamTable({
  rows,
  q,
  href,
}: {
  rows: TeamStatRow[];
  q: Query;
  href: (n: Partial<Query>) => string;
}) {
  const columns: Column<TeamStatRow>[] = [
    { key: "games", label: "場數", value: (r) => r.games, render: (r) => r.games },
    {
      key: "wr",
      label: "勝率",
      value: (r) => r.rate,
      render: (r) => <RateValue rate={r.rate} games={r.games} />,
    },
    {
      key: "gd15",
      label: "GD@15",
      title: "15 分鐘經濟差",
      value: (r) => avgValue(r.goldDiff15),
      render: (r) => signedCell(r.goldDiff15),
    },
    {
      key: "fb",
      label: "首殺%",
      value: (r) => rateValue(r.firstBlood),
      render: (r) => rateCell(r.firstBlood),
    },
    {
      key: "ft",
      label: "首塔%",
      value: (r) => rateValue(r.firstTower),
      render: (r) => rateCell(r.firstTower),
    },
    {
      key: "drakes",
      label: "小龍",
      title: "平均小龍數",
      value: (r) => avgValue(r.dragons),
      render: (r) => avgCell(r.dragons, (v) => v.toFixed(1)),
    },
    {
      key: "grubs",
      label: "幼蟲",
      title: "平均虛空幼蟲數",
      value: (r) => avgValue(r.grubs),
      render: (r) => avgCell(r.grubs, (v) => v.toFixed(1)),
    },
    {
      key: "herald",
      label: "預示者%",
      value: (r) => rateValue(r.herald),
      render: (r) => rateCell(r.herald),
    },
    {
      key: "time",
      label: "時長",
      title: "平均遊戲時長",
      value: (r) => avgValue(r.gameMinutes),
      render: (r) =>
        avgCell(r.gameMinutes, (v) => {
          const m = Math.floor(v);
          return `${m}:${String(Math.round((v - m) * 60)).padStart(2, "0")}`;
        }),
    },
  ];
  return (
    <StatTable
      rows={rows}
      columns={columns}
      sort={q.sort}
      defaultSort="wr"
      rowKey={(r) => r.team.id}
      leadLabel="隊伍"
      href={href}
      lead={(r) => (
        <span className="flex items-center gap-2">
          <TeamMark team={r.team} size={22} />
          <Link href={`/teams/${r.team.id}`} className="font-semibold hover:underline">
            {r.team.code}
          </Link>
          <span className="text-xs text-muted tabular-nums">
            {r.wins}W – {r.games - r.wins}L
          </span>
        </span>
      )}
    />
  );
}

function ChampionTable({
  rows,
  q,
  href,
}: {
  rows: ChampionStatRow[];
  q: Query;
  href: (n: Partial<Query>) => string;
}) {
  const columns: Column<ChampionStatRow>[] = [
    {
      key: "picks",
      label: "選用",
      value: (r) => r.picks,
      render: (r, max) => (
        <span className="inline-flex flex-col items-end gap-1">
          {r.picks}
          <MiniBar ratio={max > 0 ? r.picks / max : null} className="bg-win" width="w-14" />
        </span>
      ),
    },
    {
      key: "wr",
      label: "勝率",
      value: (r) => r.rate,
      render: (r) => <RateValue rate={r.rate} games={r.picks} />,
    },
    { key: "kda", label: "KDA", value: (r) => kdaValue(r.kda), render: (r) => kdaCell(r.kda) },
    {
      key: "dpm",
      label: "DPM",
      title: "分均傷害",
      value: (r) => avgValue(r.damagePerMin),
      render: (r, max) => barCell(r.damagePerMin, max, (v) => Math.round(v).toString()),
    },
    {
      key: "csm",
      label: "CSM",
      title: "分均補刀",
      value: (r) => avgValue(r.csPerMin),
      render: (r) => avgCell(r.csPerMin, (v) => v.toFixed(1)),
    },
    { key: "players", label: "選手數", value: (r) => r.players, render: (r) => r.players },
  ];
  return (
    <StatTable
      rows={rows}
      columns={columns}
      sort={q.sort}
      defaultSort="picks"
      rowKey={(r) => r.champion.id}
      leadLabel="英雄"
      href={href}
      lead={(r) => (
        <span className="flex items-center gap-2">
          {r.champion.image ? (
            <GameImage src={r.champion.image} alt="" label={r.champion.name ?? "?"} size={28} />
          ) : (
            <span className="h-7 w-7 shrink-0 rounded bg-surface-raised" />
          )}
          {r.champion.slug ? (
            <Link href={`/champions/${r.champion.slug}`} className="font-semibold hover:underline">
              {r.champion.name}
            </Link>
          ) : (
            <span className="text-muted">英雄 #{r.champion.id}</span>
          )}
          <span className="flex gap-0.5" title={r.roles.map((x) => ROLE_LABELS[x]).join("、")}>
            {r.roles.slice(0, 2).map((x) => (
              <span key={x} className="text-xs text-muted">
                {roleShort(x)}
              </span>
            ))}
          </span>
        </span>
      )}
    />
  );
}
