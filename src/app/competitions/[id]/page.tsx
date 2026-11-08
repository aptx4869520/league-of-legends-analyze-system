import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameImage } from "@/features/catalog/game-image";
import { ChampionHover } from "@/features/catalog/champion-icon";
import { formatPct, MiniBar, RateValue, RoleBadge, rateTone } from "@/features/common/viz";
import { FilterMenu } from "@/features/common/filter-menu";
import { LogoGlow } from "@/features/common/logo-glow";
import { DistributionStrip } from "@/features/common/charts";
import { Bracket, StageBoard } from "@/features/schedule/bracket";
import { MatchLine } from "@/features/schedule/match-row";
import { buildBracket, knockoutColumns, phaseColumns } from "@/lib/esports/bracket";
import { buildSwiss } from "@/lib/esports/stage-graph";
import { STAGE_PHASES, stagePhase } from "@/lib/esports/tournament";
import { FlowBoard, SwissBoard } from "@/features/schedule/stage-graph";
import { computeStandings } from "@/server/services/esports/schedule-service";
import { StandingsTable } from "@/features/schedule/standings-table";
import { TeamLogoLink, TeamMark } from "@/features/schedule/team-mark";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { ROLES, type Role, type SeriesView, type Team } from "@/lib/domain/esports";
import { formatFullDate } from "@/lib/format";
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
import {
  Asterisk,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  CircleCheck,
  Crown,
  IconText,
  MapPin,
  Radio,
  Swords,
  Network,
  Trophy,
  UserRound,
  Users,
  Award,
  ListOrdered,
  LayoutDashboard,
} from "@/features/common/icons";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";

type Tab = "overview" | "matches" | "stats";
type StatView = "players" | "teams" | "champions";

interface Query {
  year: number | null;
  tab: Tab;
  /** 總覽的階段（國際賽）；null＝預設。 */
  phase: string | null;
  list: "schedule" | "results";
  view: StatView;
  role: Role | null;
  sort: string | null;
}

/**
 * 國際賽有哪些階段可切換，依 stage 名稱判斷（2025 年以前的資料沒有 stage，回傳空陣列）。
 * 預設停在下一場所在的階段，全部打完則是最後一個階段。「小組／瑞士輪」依這屆實際賽制顯示。
 */
function phasesOf(d: CompetitionDetail) {
  if (d.competition.kind !== "international") return { phases: [], current: null };
  const all = [...d.results, ...d.upcoming];
  const present = new Set(all.map((s) => stagePhase(s.stage)));
  const isGroup = all.some(
    // 舊制小組賽標成 Day N、Tiebreakers；只有 Round N 才是瑞士輪。
    (s) => stagePhase(s.stage) === "groups" && !!s.stage && /group|day \d|tiebreak/i.test(s.stage),
  );
  const phases = STAGE_PHASES.filter((p) => present.has(p.key)).map((p) => ({
    key: p.key,
    label: p.key === "groups" ? (isGroup ? "Groups" : "Swiss") : p.label,
  }));
  const next = d.upcoming.map((s) => stagePhase(s.stage)).find((p) => p !== null) ?? null;
  return { phases, current: next ?? phases.at(-1)?.key ?? null };
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;

export default function CompetitionPage(props: PageProps<"/competitions/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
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
  const { phases, current: defaultPhase } = phasesOf(d);
  const q: Query = {
    year: d.year,
    phase:
      typeof sp.phase === "string" && phases.some((p) => p.key === sp.phase)
        ? sp.phase
        : defaultPhase,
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
    if (m.tab === "overview" && m.phase && m.phase !== defaultPhase) p.set("phase", m.phase);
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
  // 右欄戰績跟著階段（瑞士輪的戰績才看得出誰晉級）。
  const phaseSeries =
    q.tab === "overview" && q.phase
      ? [...d.results, ...d.upcoming].filter((s) => stagePhase(s.stage) === q.phase)
      : null;
  const phaseLabel = phaseSeries ? phases.find((p) => p.key === q.phase)?.label : null;

  return (
    <PageShell
      right={
        <Panel
          label={`Record · ${phaseLabel ?? `${d.competition.code} ${d.year ?? ""}`}`}
          sub="戰績"
          id="standings-heading"
          icon={ListOrdered}
        >
          <StandingsTable rows={phaseSeries ? computeStandings(phaseSeries) : d.standings} />
          <InfoTip className="mt-3" label="依已匯入的系列賽勝敗計算，非官方積分榜。" />
        </Panel>
      }
    >
      {/* 賽事切換比照排行頁的賽區導覽（使用者 2026-11-06）：只放 Logo、名稱懸停展開，把左欄的寬度還給主畫面。 */}
      <nav aria-label="賽事" className="flex flex-wrap items-center gap-1">
        <Link
          href="/competitions"
          className="mr-2 inline-flex h-9 items-center text-sm text-muted hover:text-foreground"
        >
          ← Events
        </Link>
        {others.map((c) => {
          const on = c.competition.id === d.competition.id;
          return (
            <Link
              key={c.competition.id}
              href={`/competitions/${c.competition.id}`}
              aria-current={on ? "page" : undefined}
              aria-label={c.ongoing ? `${c.competition.code}（Live）` : c.competition.code}
              className={`inline-flex h-9 items-center rounded-full px-2.5 ${on ? "glow-on" : "hover-glow"}`}
            >
              <CompetitionMark competition={c.competition} size={20} />
              {c.ongoing && (
                <Radio size={12} aria-hidden="true" className="glow-live ml-1 text-loss" />
              )}
              <span aria-hidden="true" className="tip-label">
                <span>{c.competition.code}</span>
              </span>
            </Link>
          );
        })}
      </nav>
      {/* 比照系列賽頁看板：賽事 Logo 主色從左側暈開（使用者 2026-11-06）。 */}
      <header className="group relative isolate mt-3 overflow-hidden rounded-xl bg-surface p-5">
        <LogoGlow
          src={competitionLogoSrc(d.competition.id)}
          at="0% 50%"
          strength={45}
          reach={60}
          tone="dark"
          dim="opacity-60"
          className="-z-10"
        />
        <div className="flex items-center gap-5">
          <CompetitionMark competition={d.competition} size={64} />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {d.competition.code}{" "}
              <span className="font-semibold text-muted tabular-nums">{d.year ?? ""}</span>
            </h1>
            <p className="mt-0.5 truncate text-sm text-muted">{d.competition.name}</p>
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {d.firstAt && d.lastAt && (
                <IconText icon={CalendarRange} className="tabular-nums">
                  {formatFullDate(d.firstAt)} – {formatFullDate(d.lastAt)}
                </IconText>
              )}
              {d.competition.region && <IconText icon={MapPin}>{d.competition.region}</IconText>}
              <IconText icon={Swords} className="tabular-nums">
                {(d.upcoming.length + d.results.length).toLocaleString("en-US")} Series
              </IconText>
            </p>
          </div>
        </div>
      </header>

      {/* 年份比照隊伍頁、排行頁改選單，放在看板外（看板會裁切超出的內容）。 */}
      <div className="mt-4 flex items-center justify-between gap-3">
        <nav aria-label="分頁" className="flex gap-1">
          {(
            [
              ["overview", "Overview", LayoutDashboard],
              ["matches", "Matches", Swords],
              ["stats", "Stats", ChartColumn],
            ] as const
          ).map(([t, label, Icon]) => (
            <Link
              key={t}
              href={href({ tab: t, sort: null })}
              aria-current={q.tab === t ? "page" : undefined}
              aria-label={label}
              className={`inline-flex h-8 items-center rounded-full px-2.5 ${
                q.tab === t
                  ? "glow-on text-foreground"
                  : "hover-glow text-muted hover:text-foreground"
              }`}
            >
              <Icon size={16} aria-hidden="true" />
              <span aria-hidden="true" className="tip-label">
                <span>{label}</span>
              </span>
            </Link>
          ))}
        </nav>
        {d.years.length > 1 && (
          <FilterMenu
            label="Year"
            icon={<CalendarDays size={13} aria-hidden="true" />}
            align="right"
            plain
            items={d.years.map((y) => ({
              key: String(y),
              label: String(y),
              href: href({ year: y, sort: null, phase: null }),
              active: y === d.year,
            }))}
          />
        )}
      </div>

      <div className="mt-4">
        {d.year === null ? (
          <p className="rounded-xl bg-surface p-8 text-center text-sm text-muted">
            這個賽事尚未匯入任何比賽。
          </p>
        ) : q.tab === "overview" ? (
          <Overview d={d} phases={phases} q={q} href={href} />
        ) : q.tab === "matches" ? (
          <Matches d={d} q={q} href={href} />
        ) : (
          <Stats d={d} q={q} href={href} />
        )}
      </div>
    </PageShell>
  );
}

/** 區塊小標：英文主標＋淡色中文副標（UI_DESIGN 第 36 條）。 */
function SectionTitle({
  id,
  label,
  sub,
  icon: Icon,
}: {
  id: string;
  label: string;
  sub: string;
  icon: typeof Trophy;
}) {
  return (
    <h2 id={id} className="section-label mb-3 flex items-center gap-1.5 text-sm text-muted">
      <Icon size={14} aria-hidden="true" />
      {label}
      <span className="section-sub">{sub}</span>
    </h2>
  );
}

/**
 * 總覽（使用者 2026-11-06 改版）：先看這一年誰奪冠，再看對戰樹與各分段的隊伍。
 * 聯賽每個分段的隊伍幾乎相同，所以隊伍改成一分段一列小 Logo，不再重複大格子。
 */
function Overview({
  d,
  phases,
  q,
  href,
}: {
  d: CompetitionDetail;
  phases: Array<{ key: string; label: string }>;
  q: Query;
  href: (n: Partial<Query>) => string;
}) {
  const total = new Set(d.stages.flatMap((s) => s.teams.map((t) => t.id))).size;
  const bracket = knockoutColumns(buildBracket([...d.results, ...d.upcoming]));
  const inPhase: SeriesView[] = [...d.results, ...d.upcoming].filter(
    (s) => stagePhase(s.stage) === q.phase,
  );
  const columns = phaseColumns(inPhase);
  // 國際賽的隊伍依階段合併（來源的 Play-In Day 1～4 是同一個階段）；其他賽事依分段。
  const teamRows = phases.length
    ? phases.map((p) => {
        const teams = new Map<string, Team>();
        for (const s of [...d.results, ...d.upcoming])
          if (stagePhase(s.stage) === p.key)
            for (const t of [s.team1, s.team2]) if (t) teams.set(t.id, t);
        return {
          stage: p.label,
          teams: [...teams.values()].sort((a, b) => a.code.localeCompare(b.code)),
        };
      })
    : d.stages;
  const swiss = q.phase === "groups" ? buildSwiss(inPhase) : null;
  const teamsById = new Map(
    inPhase.flatMap((s) => [s.team1, s.team2]).flatMap((t) => (t ? [[t.id, t] as const] : [])),
  );
  // 單淘汰用對戰樹；入圍賽與雙敗賽（沒有 2→1 的賽段）畫實際路徑。
  const hasChain = columns.some((c) => c.feedsNext);
  const useFlow = q.phase === "play-in" || (q.phase === "knockout" && !hasChain);
  return (
    <div className="space-y-8">
      {d.titles.length > 0 && (
        <section aria-labelledby="titles-heading">
          <SectionTitle id="titles-heading" label="Champions" sub="冠軍" icon={Award} />
          <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
            {d.titles.map((t) => (
              <li key={`${t.split ?? ""}-${t.name}`} className="flex min-w-0 items-center gap-3">
                <TeamLogoLink team={t.team} size={36} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{t.team?.name ?? t.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {t.split ?? d.competition.code}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {phases.length > 0 ? (
        <section aria-labelledby="phase-heading">
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2
              id="phase-heading"
              className="section-label flex flex-auto items-center gap-1.5 text-sm text-muted"
            >
              <Network size={14} aria-hidden="true" />
              Stages<span className="section-sub">賽程階段</span>
            </h2>
            <nav aria-label="階段" className="flex gap-1">
              {phases.map((p) => (
                <Link
                  key={p.key}
                  href={href({ phase: p.key })}
                  scroll={false}
                  aria-current={q.phase === p.key ? "page" : undefined}
                  className={`inline-flex h-7 items-center rounded-full px-2.5 text-xs ${
                    q.phase === p.key
                      ? "glow-on text-foreground"
                      : "hover-glow text-muted hover:text-foreground"
                  }`}
                >
                  {p.label}
                </Link>
              ))}
            </nav>
          </div>
          {swiss ? (
            <SwissBoard columns={swiss} teams={teamsById} />
          ) : useFlow ? (
            (FlowBoard({ series: inPhase }) ?? <StageBoard columns={columns} />)
          ) : q.phase === "knockout" ? (
            <Bracket columns={columns} />
          ) : (
            <StageBoard columns={columns} />
          )}
        </section>
      ) : bracket.length >= 2 ? (
        <section aria-labelledby="bracket-heading">
          <SectionTitle id="bracket-heading" label="Bracket" sub="對戰樹" icon={Network} />
          <Bracket columns={bracket} />
        </section>
      ) : null}
      <section aria-labelledby="participants-heading">
        <SectionTitle id="participants-heading" label="Teams" sub="參賽隊伍" icon={Users} />
        {d.stages.every((s) => s.stage === "其他") && d.competition.kind === "international" && (
          <NoteTip
            className="mb-2"
            label="這一屆的資料來源沒有階段名稱，無法分成入圍賽、小組賽與淘汰賽。"
          />
        )}
        <ul>
          {teamRows.map((s) => (
            <li
              key={s.stage}
              className="grid gap-x-4 gap-y-2 border-t border-border/60 py-2.5 sm:grid-cols-[7.5rem_minmax(0,1fr)_1.5rem] sm:items-center"
            >
              <span className="truncate text-sm" title={s.stage}>
                {s.stage === "其他" ? "All" : s.stage}
              </span>
              {s.teams.length === 0 ? (
                <span className="text-xs text-muted">TBD</span>
              ) : (
                <span className="flex flex-wrap items-center gap-2 sm:grid sm:grid-cols-16 sm:gap-0">
                  {s.teams.map((t) => (
                    <Tip key={t.id} label={t.name} mode="float" nowrap>
                      <TeamLogoLink team={t} size={26} />
                    </Tip>
                  ))}
                </span>
              )}
              <span className="hidden text-right text-xs text-muted tabular-nums sm:block">
                {s.teams.length}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-right text-xs text-muted tabular-nums">{total} Teams</p>
      </section>
    </div>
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
        <div role="group" aria-label="檢視" className="flex rounded-full p-0.5">
          {(["schedule", "results"] as const).map((v) => (
            <Link
              key={v}
              href={href({ list: v })}
              aria-current={q.list === v ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 text-sm ${
                q.list === v ? "glow-on" : "text-muted hover:text-foreground"
              }`}
            >
              <Tip label={v === "schedule" ? "Schedule" : "Results"}>
                {v === "schedule" ? <CalendarDays size={16} /> : <CircleCheck size={16} />}
              </Tip>
            </Link>
          ))}
        </div>
        <span className="text-xs text-muted tabular-nums">{list.length} Series</span>
      </div>
      {list.length === 0 ? (
        <div className="mt-4 rounded-xl bg-surface p-6 text-center">
          <NoteTip label={q.list === "schedule" ? "沒有尚未開打的比賽" : "尚無已結束的比賽"} />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {list.map((s) => {
            const p = predictions.get(s.id);
            return (
              <li key={s.id}>
                <MatchLine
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

/** 選手數據分佈帶（KDA、DPM、CS/m）；只畫數值已知的選手。 */
function PlayerDistributions({ rows }: { rows: PlayerStatRow[] }) {
  const strip = (value: (r: PlayerStatRow) => number | null) =>
    rows.flatMap((r) => {
      const v = value(r);
      return v === null || !Number.isFinite(v)
        ? []
        : [{ id: r.playerId, label: r.handle, value: v }];
    });
  const kda = strip((r) => (r.kda.ratio === "perfect" ? null : r.kda.ratio));
  if (kda.length < 3) return null;
  return (
    <div className="mb-6 grid gap-4 md:grid-cols-3">
      <DistributionStrip title="KDA" points={kda} format={(v) => v.toFixed(1)} />
      <DistributionStrip
        title="DPM"
        points={strip((r) => r.damagePerMin.value)}
        format={(v) => v.toFixed(0)}
      />
      <DistributionStrip
        title="CS/m"
        points={strip((r) => r.csPerMin.value)}
        format={(v) => v.toFixed(1)}
      />
    </div>
  );
}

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
              ["players", "Players", UserRound],
              ["teams", "Teams", Users],
              ["champions", "Champions", Crown],
            ] as const
          ).map(([v, label, Icon]) => (
            <Link
              key={v}
              href={href({ view: v, sort: null, role: v === "teams" ? null : q.role })}
              aria-current={q.view === v ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm ${
                q.view === v ? "glow-on" : "text-muted hover:text-foreground"
              }`}
            >
              <Tip label={label}>
                <Icon size={16} />
              </Tip>
            </Link>
          ))}
        </div>
        {q.view !== "teams" && (
          <div role="group" aria-label="路線" className="flex">
            <Link
              href={href({ role: null })}
              aria-current={q.role === null ? "page" : undefined}
              className={`flex items-center px-2.5 py-1.5 ${q.role === null ? "glow-on" : "text-muted hover:text-foreground"}`}
            >
              <Tip label="All Roles">
                <Asterisk size={16} />
              </Tip>
            </Link>
            {ROLES.map((r) => (
              <Link
                key={r}
                href={href({ role: r })}
                aria-current={q.role === r ? "page" : undefined}
                className={`flex items-center px-2.5 py-1.5 ${q.role === r ? "glow-on" : "text-muted hover:text-foreground"}`}
              >
                <RoleBadge role={r} className="" mode="expand" />
              </Link>
            ))}
          </div>
        )}
      </div>
      <div className="mt-4">
        {q.view === "players" ? (
          <>
            <PlayerDistributions rows={d.players.filter((p) => !q.role || p.role === q.role)} />
            <PlayerTable
              rows={d.players.filter((p) => !q.role || p.role === q.role)}
              q={q}
              href={href}
            />
          </>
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
      <InfoTip
        className="mt-2"
        label="點欄位標題可排序（由大到小）。勝率未滿 10 局以灰色表示樣本不足；KDA、分均等只計入有賽後統計的局，「–」表示無資料。"
      />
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
      <p className="rounded-xl bg-surface p-6 text-center text-sm text-muted">沒有符合的資料</p>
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
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted">
            <th scope="col" className="w-8 py-2 pr-2 text-left font-normal">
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
              <td className="py-2 pr-2 text-muted tabular-nums">{i + 1}</td>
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
      <MiniBar ratio={max > 0 ? a.value / max : null} className="fade-win" width="w-14" />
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
  return r.rate === null ? (
    dash
  ) : (
    <span className={rateTone(r.rate, r.games)}>{formatPct(r.rate, 0)}</span>
  );
}

function kdaCell(k: KdaSummary) {
  return k.ratio === null ? dash : <span className="font-semibold">{formatKda(k.ratio)}</span>;
}

function ChampionIcons({ champions }: { champions: ChampionRef[] }) {
  return (
    <span className="flex justify-end gap-1">
      {champions.map((c) =>
        c.image ? (
          <ChampionHover key={c.id} src={c.image}>
            <GameImage src={c.image} alt={c.name ?? c.id} label={c.name ?? "?"} size={24} />
          </ChampionHover>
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
    { key: "games", label: "Games", value: (r) => r.games, render: (r) => r.games },
    {
      key: "wr",
      label: "WR",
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
      label: "Champs",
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
      leadLabel="Player"
      href={href}
      lead={(r) => (
        <span className="flex items-center gap-2">
          <TeamMark team={r.team} size={20} />
          <RoleBadge role={r.role} />
          <Link href={`/players/${r.playerId}`} className="font-semibold hover:text-warn">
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
    { key: "games", label: "Games", value: (r) => r.games, render: (r) => r.games },
    {
      key: "wr",
      label: "WR",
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
      label: "FB%",
      value: (r) => rateValue(r.firstBlood),
      render: (r) => rateCell(r.firstBlood),
    },
    {
      key: "ft",
      label: "FT%",
      value: (r) => rateValue(r.firstTower),
      render: (r) => rateCell(r.firstTower),
    },
    {
      key: "drakes",
      label: "Drakes",
      title: "平均小龍數",
      value: (r) => avgValue(r.dragons),
      render: (r) => avgCell(r.dragons, (v) => v.toFixed(1)),
    },
    {
      key: "grubs",
      label: "Grubs",
      title: "平均虛空幼蟲數",
      value: (r) => avgValue(r.grubs),
      render: (r) => avgCell(r.grubs, (v) => v.toFixed(1)),
    },
    {
      key: "herald",
      label: "Herald%",
      value: (r) => rateValue(r.herald),
      render: (r) => rateCell(r.herald),
    },
    {
      key: "time",
      label: "Time",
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
      leadLabel="Team"
      href={href}
      lead={(r) => (
        <span className="flex items-center gap-2">
          <TeamMark team={r.team} size={22} />
          <Link href={`/teams/${r.team.id}`} className="font-semibold hover:text-warn">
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
      label: "Picks",
      value: (r) => r.picks,
      render: (r, max) => (
        <span className="inline-flex flex-col items-end gap-1">
          {r.picks}
          <MiniBar ratio={max > 0 ? r.picks / max : null} className="fade-win" width="w-14" />
        </span>
      ),
    },
    {
      key: "wr",
      label: "WR",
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
    { key: "players", label: "Players", value: (r) => r.players, render: (r) => r.players },
  ];
  return (
    <StatTable
      rows={rows}
      columns={columns}
      sort={q.sort}
      defaultSort="picks"
      rowKey={(r) => r.champion.id}
      leadLabel="Champion"
      href={href}
      lead={(r) => (
        <span className="flex items-center gap-2">
          {r.champion.image ? (
            <ChampionHover src={r.champion.image}>
              <GameImage src={r.champion.image} alt="" label={r.champion.name ?? "?"} size={28} />
            </ChampionHover>
          ) : (
            <span className="h-7 w-7 shrink-0 rounded bg-surface-raised" />
          )}
          {r.champion.slug ? (
            <Link href={`/champions/${r.champion.slug}`} className="font-semibold hover:text-warn">
              {r.champion.name}
            </Link>
          ) : (
            <span className="text-muted">英雄 #{r.champion.id}</span>
          )}
          <span className="flex gap-1">
            {r.roles.slice(0, 2).map((x) => (
              <RoleBadge key={x} role={x} size={14} />
            ))}
          </span>
        </span>
      )}
    />
  );
}
