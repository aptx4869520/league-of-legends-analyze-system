import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { GameImage } from "@/features/catalog/game-image";
import { ChampionHover } from "@/features/catalog/champion-icon";
import {
  RoleIcon,
  formatPct,
  RateValue,
  RoleBadge,
  rateTone,
  roleName,
} from "@/features/common/viz";
import { FilterMenu } from "@/features/common/filter-menu";
import { LogoGlow } from "@/features/common/logo-glow";
import { EventHost } from "@/features/schedule/event-host";
import { Bracket, StageBoard } from "@/features/schedule/bracket";
import { MatchLine } from "@/features/schedule/match-row";
import { outlierPercentileTone, percentileIn, topRankTone } from "@/lib/stats/metric-tone";
import { findTeamSeed, teamSeeds } from "@/server/services/esports/team-seeds";
import { ChampionStatsTable } from "@/features/stats/champion-stats-table";
import { getStatsService } from "@/server/services/stats/stats-service";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { TeamSearch } from "@/features/schedule/team-search";
import { CompareToggle, CompareTray } from "@/features/compare/compare-select";
import { groupByDay } from "@/server/services/esports/schedule-service";

// 例如「Sun, Nov 15」，與首頁賽程的日期標題相同。
const dayLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  weekday: "short",
});
import { getTeamService } from "@/server/services/esports/team-service";
import { buildBracket, knockoutColumns, phaseColumns } from "@/lib/esports/bracket";
import { buildSwiss } from "@/lib/esports/stage-graph";
import { STAGE_PHASES, stagePhase } from "@/lib/esports/tournament";
import { FlowBoard, SwissBoard } from "@/features/schedule/stage-graph";
import { computeStandings } from "@/server/services/esports/schedule-service";
import { StandingsTable } from "@/features/schedule/standings-table";
import { TeamLogoLink, TeamMark } from "@/features/schedule/team-mark";
import { recentShowEvents, showEventShortName } from "@/server/services/esports/show-events";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { ROLES, type Role, type SeriesView, type Team } from "@/lib/domain/esports";
import { formatFullDate } from "@/lib/format";
import { formatKda, formatSigned, type Average } from "@/lib/stats/kda";
import {
  getCompetitionService,
  type CompetitionDetail,
  type PlayerStatRow,
  type TeamStatRow,
} from "@/server/services/esports/competition-service";
import type { ChampionRef } from "@/server/services/esports/schedule-service";
import type { KdaSummary, Rate } from "@/server/services/esports/team-service";
import {
  CalendarDays,
  CalendarRange,
  ChartColumn,
  CircleCheck,
  Crown,
  IconText,
  MapPin,
  Radio,
  TrophyStar,
  Swords,
  Network,
  Trophy,
  UserRound,
  Users,
  Award,
  Podium,
  LayoutDashboard,
  ChartScatter,
  Grid3x3,
  LayoutTemplate,
  MoveHorizontal,
  MoveVertical,
  Table2,
  ArrowLeft,
} from "@/features/common/icons";
import {
  ScatterChart,
  type ScatterFormat,
  type ScatterPoint,
} from "@/features/common/scatter-chart";
import { DraftHeatmap } from "@/features/stats/draft-heatmap";
import { ChampionTreemap } from "@/features/stats/champion-treemap";
import { championRoleUsage } from "@/server/services/stats/champion-tree";
import { championLoadingUrl } from "@/lib/catalog/images";
import centeredFocus from "@/lib/catalog/champion-centered-focus.json";
import { ColumnDist } from "@/features/stats/column-dist";
import { draftSlotHeat } from "@/server/services/draft/draft-slots";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { RankRow } from "@/features/rankings/rank-row";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { Missing } from "@/features/common/missing";

type Tab = "overview" | "matches" | "stats";
type StatView = "players" | "teams" | "champions";

interface Query {
  year: number | null;
  /** 表演賽的活動（show-events slug）。 */
  event: string | null;
  tab: Tab;
  /** 總覽的階段（國際賽）；null＝預設。 */
  phase: string | null;
  list: "schedule" | "results";
  view: StatView;
  role: Role | null;
  sort: string | null;
  /** 統計改看散點圖（ADR-502）；px、py 為兩軸指標 key，null＝預設。 */
  plot: boolean;
  /** 英雄的樹狀圖檢視（ADR-506，`?tree=1`）；只在 Champions 有效。 */
  tree: boolean;
  px: string | null;
  py: string | null;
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
  const d = service.detail(
    id,
    Number.isInteger(yearParam) ? yearParam : null,
    typeof sp.event === "string" ? sp.event : null,
  );
  if (!d) notFound();
  const { phases, current: defaultPhase } = phasesOf(d);
  const q: Query = {
    year: d.year,
    event: d.event?.slug ?? null,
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
    plot: sp.plot === "1",
    tree: sp.tree === "1",
    px: typeof sp.x === "string" ? sp.x : null,
    py: typeof sp.y === "string" ? sp.y : null,
  };
  const href = (next: Partial<Query>) => {
    const m = { ...q, ...next };
    const p = new URLSearchParams();
    if (m.event) p.set("event", m.event);
    else if (m.year !== null && m.year !== d.years[0]) p.set("year", String(m.year));
    if (m.tab !== "overview") p.set("tab", m.tab);
    // 階段在每個分頁都有效：右欄戰績依階段分類（使用者 2026-11-08），總覽的賽程圖也跟著。
    if (m.phase && m.phase !== defaultPhase) p.set("phase", m.phase);
    if (m.tab === "matches") p.set("list", m.list);
    if (m.tab === "stats") {
      if (m.view !== "players") p.set("view", m.view);
      if (m.role) p.set("role", m.role);
      if (m.sort) p.set("sort", m.sort);
      if (m.plot) {
        p.set("plot", "1");
        if (m.px && m.view !== "champions") p.set("x", m.px);
        if (m.py && m.view !== "champions") p.set("y", m.py);
      }
      if (m.tree && !m.plot && m.view === "champions") p.set("tree", "1");
    }
    const s = p.toString();
    return `/competitions/${d.competition.id}${s ? `?${s}` : ""}`;
  };
  const others = service.list();
  // 導覽列的表演賽：還沒結束的活動（紅牛盃等），沒有就顯示星形圖示。
  const active = recentShowEvents().find((e) => !e.finished);
  const activeShow = active
    ? { slug: active.slug, name: active.name, logoId: active.logoId }
    : null;
  // 右欄戰績依階段分類（入圍賽、瑞士輪／小組賽、淘汰賽；使用者 2026-11-08），每個分頁都一樣。
  const phaseSeries = q.phase
    ? [...d.results, ...d.upcoming].filter((s) => stagePhase(s.stage) === q.phase)
    : null;

  return (
    <PageShell
      right={
        <Panel
          label={`Record · ${d.event ? d.event.name : `${d.competition.code} ${d.year ?? ""}`}`}
          sub="戰績"
          id="standings-heading"
          icon={Podium}
        >
          {phases.length > 0 && (
            <nav aria-label="階段" className="mb-3 flex flex-wrap justify-center gap-1">
              {phases.map((ph) => (
                <Link
                  key={ph.key}
                  href={href({ phase: ph.key })}
                  scroll={false}
                  aria-current={q.phase === ph.key ? "page" : undefined}
                  className={`rounded-full px-2.5 py-1 text-xs ${q.phase === ph.key ? "glow-on" : "text-muted hover-glow hover:text-foreground"}`}
                >
                  {ph.label}
                </Link>
              ))}
            </nav>
          )}
          <StandingsTable
            rows={phaseSeries ? computeStandings(phaseSeries) : d.standings}
            knockout={q.phase === "knockout"}
            competitionId={d.competition.id}
          />
          {/* 表格的說明圖示一律放右下角（使用者 2026-11-08）。 */}
          <div className="mt-3 flex justify-end">
            <InfoTip label="依已匯入的系列賽勝敗計算，非官方積分榜。" align="right" />
          </div>
        </Panel>
      }
    >
      {/* 賽事切換比照排行頁的賽區導覽（使用者 2026-11-06）：只放 Logo、名稱懸停展開，把左欄的寬度還給主畫面。 */}
      {/* 勾選兩列後從底部進比對頁（ADR-188）。 */}
      <CompareTray />
      <nav aria-label="賽事" className="flex flex-wrap items-center gap-1">
        {others.map((c) => {
          const on = c.competition.id === d.competition.id;
          // 表演賽用目前活動的 Logo 與名稱、連到那個活動（使用者 2026-11-25：不再顯示通用圖示＋「Show」）。
          const ev = c.competition.id === "showmatch" ? (on ? d.event : activeShow) : null;
          const name = ev?.name ?? c.competition.code;
          return (
            <Link
              key={c.competition.id}
              href={`/competitions/${c.competition.id}${ev ? `?event=${ev.slug}` : ""}`}
              aria-current={on ? "page" : undefined}
              aria-label={c.ongoing ? `${name}（Live）` : name}
              className={`inline-flex h-9 items-center rounded-full px-2.5 ${on ? "glow-on" : "hover-glow"}`}
            >
              {ev?.logoId ? (
                <CompetitionMark competition={{ id: ev.logoId }} size={20} />
              ) : c.competition.id === "showmatch" ? (
                <TrophyStar size={20} aria-hidden="true" />
              ) : (
                <CompetitionMark competition={c.competition} size={20} />
              )}
              {c.ongoing && (
                <Radio size={12} aria-hidden="true" className="glow-live ml-1 text-loss" />
              )}
              <span aria-hidden="true" className="tip-label">
                <span>{name}</span>
              </span>
            </Link>
          );
        })}
      </nav>
      {/* 比照系列賽頁看板：賽事 Logo 主色從左側暈開（使用者 2026-11-06）。上距 8px：切換列 36px＋8px，和側欄第一張卡切齊。 */}
      <header className="group relative isolate mt-2 overflow-hidden rounded-xl bg-surface p-5">
        <LogoGlow
          src={competitionLogoSrc(d.event?.logoId ?? d.competition.id)}
          at="0% 50%"
          strength={45}
          reach={60}
          tone="dark"
          dim="opacity-60"
          className="-z-10"
        />
        {/* 返回：大卡最左上角，同選手頁與隊伍頁（使用者 2026-11-26）。 */}
        <span className="absolute top-1 left-1 z-10">
          <Tip label="Back to Events" mode="float" side="bottom">
            <Link
              href="/competitions"
              aria-label="Back to Events"
              className="flex size-8 items-center justify-center text-muted drop-shadow-[0_1px_3px_rgb(0_0_0/0.8)] hover-glow"
            >
              <ArrowLeft size={16} aria-hidden="true" />
            </Link>
          </Tip>
        </span>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
          <CompetitionMark
            competition={d.event?.logoId ? { id: d.event.logoId } : d.competition}
            size={64}
          />
          {/* 標題區至少 14rem（手機上仍和 Logo 同一行）：放不下時右側主辦國與獎金換到下一行，不擠壓標題。 */}
          <div className="min-w-[14rem] flex-1">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {/* 表演賽標題用活動名稱（使用者 2026-11-25：Show 2026 會把整年的表演賽混在一起）。 */}
              {d.event ? (
                d.event.name
              ) : (
                <>
                  {d.competition.code}{" "}
                  <span className="font-semibold text-muted tabular-nums">{d.year ?? ""}</span>
                </>
              )}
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
          {/* 主辦國與獎金放右側（ADR-311）：下方那行只留賽程（日期、場數），不再四項擠在一起；窄螢幕排到下方。 */}
          <EventHost info={d.info} stacked className="ml-auto" />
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
        {d.events.length > 1 ? (
          <FilterMenu
            label="Event"
            icon={<CalendarDays size={13} aria-hidden="true" />}
            align="right"
            plain
            items={d.events.map((e) => ({
              key: e.slug,
              label: `${e.year} ${showEventShortName(e)}`,
              href: href({ event: e.slug, sort: null, phase: null }),
              active: e.slug === d.event?.slug,
            }))}
          />
        ) : (
          d.years.length > 1 && (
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
          )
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
    <h2 id={id} className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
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
  // 各階段的隊伍依種子序排（使用者 2026-11-08）：Leaguepedia 種子表的順序（賽區＋種子號），
  // 對不到種子的隊伍排最後、依簡稱。沒有種子資料時維持依簡稱排序。
  const seeds = d.year !== null ? teamSeeds(d.competition.id, String(d.year)) : [];
  const seedOf = (t: Team) => {
    const found = findTeamSeed(seeds, t);
    return found ? { index: seeds.indexOf(found), label: `${found.league} #${found.seed}` } : null;
  };
  const bySeed = (a: Team, b: Team) =>
    (seedOf(a)?.index ?? Number.POSITIVE_INFINITY) -
      (seedOf(b)?.index ?? Number.POSITIVE_INFINITY) || a.code.localeCompare(b.code);
  // 國際賽的隊伍依階段合併（來源的 Play-In Day 1～4 是同一個階段）；其他賽事依分段。
  const teamsOf = (list: SeriesView[]) => {
    const teams = new Map<string, Team>();
    for (const s of list) for (const t of [s.team1, s.team2]) if (t) teams.set(t.id, t);
    return [...teams.values()];
  };
  const teamRows = (
    phases.length
      ? phases.flatMap((p) => {
          const list = [...d.results, ...d.upcoming].filter((s) => stagePhase(s.stage) === p.key);
          // 單淘汰的淘汰賽（輪次只有 Quarterfinals／Semifinals／Finals）拆成 8、4、2 隊三列，
          // 和上方對戰樹的欄名一致（使用者 2026-11-10，ADR-326）；雙敗等其他格式維持一列。
          if (p.key === "knockout") {
            const rounds = knockoutRounds(list);
            if (rounds) {
              const rows = rounds.map((r) => ({ stage: r.label, teams: teamsOf(r.series) }));
              // 決賽打完再加一列冠軍（使用者 2026-11-10），接成 8→4→2→1。
              const champion = championOf(rounds.find((r) => r.label === "Finals")?.series ?? []);
              return champion ? [...rows, { stage: CHAMPION_ROW, teams: [champion] }] : rows;
            }
          }
          return [{ stage: p.label, teams: teamsOf(list) }];
        })
      : d.stages
  ).map((r) => ({ ...r, teams: [...r.teams].sort(bySeed) }));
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
                {s.stage === CHAMPION_ROW ? (
                  <span className="flex items-center gap-1.5">
                    <Trophy size={14} aria-hidden="true" className="text-warn" />
                    {CHAMPION_ROW}
                  </span>
                ) : s.stage === "其他" ? (
                  "All"
                ) : (
                  s.stage
                )}
              </span>
              {s.teams.length === 0 ? (
                <span className="text-xs text-muted">TBD</span>
              ) : (
                <span className="flex flex-wrap items-center gap-2 sm:grid sm:grid-cols-16 sm:gap-0">
                  {s.teams.map((t) => (
                    <Tip
                      key={t.id}
                      label={seedOf(t) ? `${t.name} · ${seedOf(t)!.label}` : t.name}
                      mode="float"
                      nowrap
                    >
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
  // 賽程列不顯示模型勝率（使用者 2026-11-08：「可以不要有勝率」）。
  // 未開打的比賽：兩隊開賽前的近 5 場（使用者 2026-11-08）；賽果清單不取，避免每列多查兩次。
  const formOf = (teamId: string | undefined, before: string) =>
    q.list === "schedule" && teamId ? getTeamService().form(teamId, before, 5) : [];
  return (
    <section id="comp-matches" aria-label="比賽">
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
        <span className="flex items-center gap-2">
          <span className="text-xs text-muted tabular-nums">{list.length} Series</span>
          {/* 依隊名搜尋比賽（使用者 2026-11-08）；沒有符合的日期整組隱藏。 */}
          <TeamSearch
            key={q.list}
            rootId="comp-matches"
            label="Search matches"
            placeholder="Search teams"
            emptyText="No matches found"
          />
        </span>
      </div>
      {list.length === 0 ? (
        <div className="mt-4 rounded-xl bg-surface p-6 text-center">
          <NoteTip label={q.list === "schedule" ? "沒有尚未開打的比賽" : "尚無已結束的比賽"} />
        </div>
      ) : (
        // 依日期分組（使用者 2026-11-08）：每天一個標題（同首頁賽程），列表維持無框，以留白與細線分隔。
        <div className="mt-4 space-y-6">
          {groupByDay(list).map((g) => (
            <section key={g.date} data-region aria-labelledby={`day-${g.date}`}>
              <h3
                id={`day-${g.date}`}
                className="mb-1 flex items-center gap-2 px-4 text-sm font-semibold"
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-6 items-center justify-center rounded bg-surface-raised text-muted"
                >
                  <CalendarDays size={14} />
                </span>
                {dayLabel.format(new Date(`${g.date}T00:00:00Z`))}
                <span className="text-xs font-normal text-muted">
                  {g.series.length} {g.series.length === 1 ? "match" : "matches"}
                </span>
              </h3>
              <ul className="divide-y divide-border/60 border-t border-border/60">
                {g.series.map((s) => {
                  return (
                    <li
                      key={s.id}
                      data-team-search={[s.team1?.name, s.team1?.code, s.team2?.name, s.team2?.code]
                        .filter(Boolean)
                        .join(" ")
                        .toLowerCase()}
                    >
                      <MatchLine
                        series={s}
                        showDate={false}
                        form1={formOf(s.team1?.id, s.scheduledAt)}
                        form2={formOf(s.team2?.id, s.scheduledAt)}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------- 統計 ---------- */

/** 「各項數據前 3 名」的最低局數：一兩局的極端值不上榜。 */
const MIN_LEADER_GAMES = 3;

/**
 * 各項數據前 3 名（使用者 2026-11-08：原本的藍色分布圖點太多、看不出誰是誰，改成前 3 名）：
 * KDA、DPM、CS/m、GD@15、KP% 並排，名次＋隊伍 Logo＋選手＋數值，第 1 名加粗；不包卡片，以留白與細線分隔。
 */
function PlayerLeaders({ rows }: { rows: PlayerStatRow[] }) {
  const eligible = rows.filter((r) => r.games >= MIN_LEADER_GAMES);
  if (eligible.length < 3) return null;
  const metrics: Array<{
    key: string;
    label: string;
    value: (r: PlayerStatRow) => number | null;
    format: (r: PlayerStatRow, v: number) => string;
  }> = [
    {
      key: "kda",
      label: "KDA",
      value: (r) => kdaValue(r.kda),
      format: (r) => formatKda(r.kda.ratio),
    },
    {
      key: "dpm",
      label: "DPM",
      value: (r) => r.damagePerMin.value,
      format: (_, v) => Math.round(v).toString(),
    },
    { key: "csm", label: "CS/m", value: (r) => r.csPerMin.value, format: (_, v) => v.toFixed(1) },
    {
      key: "gd15",
      label: "GD@15",
      value: (r) => r.goldDiff15.value,
      format: (_, v) => formatSigned(v, 0),
    },
    {
      key: "kp",
      label: "KP%",
      value: (r) => r.killParticipation.value,
      format: (_, v) => formatPct(v, 0),
    },
  ];
  return (
    <section
      aria-label="各項數據前 3 名"
      className="mb-6 grid gap-x-6 gap-y-5 sm:grid-cols-3 xl:grid-cols-5"
    >
      {metrics.map((m) => {
        const top = eligible
          .flatMap((r) => {
            const v = m.value(r);
            return v === null || Number.isNaN(v) ? [] : [{ r, v }];
          })
          .sort((a, b) => b.v - a.v)
          .slice(0, 3);
        if (top.length === 0) return null;
        return (
          <div key={m.key} className="min-w-0">
            <h3 className="mb-1.5 border-b border-border/60 pb-1.5 text-xs text-muted">
              {m.label}
            </h3>
            <ol className="space-y-1.5">
              {top.map(({ r, v }, i) => (
                <li key={r.playerId} className="flex items-center gap-2 text-sm">
                  <span className={`w-3 text-xs tabular-nums ${topRankTone(i + 1, "text-muted")}`}>
                    {i + 1}
                  </span>
                  <TeamMark team={r.team} size={18} />
                  <Link
                    href={`/players/${r.playerId}`}
                    className={`min-w-0 flex-1 truncate hover:text-accent ${i === 0 ? "font-semibold" : ""}`}
                  >
                    {r.handle}
                  </Link>
                  <span
                    className={`tabular-nums ${i === 0 ? "font-semibold text-foreground" : "text-foreground/80"}`}
                  >
                    {m.format(r, v)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        );
      })}
    </section>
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
  /**
   * 顯示優先級（使用者 2026-11-08：資料量依優先級配置符合版面）：1 一定顯示；
   * 2 表格寬 60rem 以上才顯示；3 表格寬 76rem 以上才顯示（容器查詢，跟著表格實際寬度）。
   */
  priority?: 1 | 2 | 3;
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
  // 圖表檢視（ADR-502／504）：選手、隊伍是散點圖，英雄是 BP 順位熱圖。
  // 英雄有三種檢視，切換鈕依序循環：表格 → 熱圖 → 樹狀圖（ADR-506）→ 表格。
  const treemap = q.tree && !q.plot && q.view === "champions";
  const plotting = q.plot || treemap;
  const heatmap = q.plot && q.view === "champions";
  const nextView: Partial<Query> = treemap
    ? { plot: false, tree: false }
    : heatmap
      ? { plot: false, tree: true }
      : { plot: !plotting, tree: false };
  return (
    <section id="comp-stats" aria-label="統計">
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
              href={href({
                view: v,
                sort: null,
                role: v === "teams" ? null : q.role,
                px: null,
                py: null,
              })}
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
        <span className="ml-auto flex items-center gap-1">
          {q.view !== "teams" && !heatmap && (
            /* 路線收成單一圖示下拉選單（使用者 2026-11-12，比照排名頁；ADR-403）。 */
            <FilterMenu
              label="Role"
              icon={<RoleIcon role="all" size={16} />}
              align="right"
              items={[
                {
                  key: "all",
                  label: "All Roles",
                  href: href({ role: null }),
                  active: q.role === null,
                  icon: <RoleIcon role="all" size={16} />,
                },
                ...ROLES.map((r) => ({
                  key: r,
                  label: roleName(r, "en"),
                  href: href({ role: r }),
                  active: q.role === r,
                  icon: <RoleIcon role={r} size={16} />,
                })),
              ]}
            />
          )}
          {plotting && !heatmap && !treemap && <AxisMenus q={q} href={href} />}
          {/* 搜尋放篩選列最右側（使用者 2026-11-08：各分類都要能搜尋）；換分類或路線時重設。散點圖沒有列可搜尋，不顯示。 */}
          {!plotting && (
            <TeamSearch
              key={`${q.view}-${q.role ?? ""}`}
              rootId="comp-stats"
              label={
                q.view === "teams"
                  ? "Search teams"
                  : q.view === "champions"
                    ? "Search champions"
                    : "Search players"
              }
              placeholder={
                q.view === "teams"
                  ? "Search teams"
                  : q.view === "champions"
                    ? "Search champions"
                    : "Search players"
              }
              emptyText="No results"
            />
          )}
          {/* 表格／散點圖切換（ADR-502）：檢視切換放篩選列最右側（UI_DESIGN：篩選…→搜尋→檢視切換）。 */}
          <Tip
            label={
              treemap || (plotting && q.view !== "champions")
                ? "Table：切換為表格"
                : heatmap
                  ? "Treemap：切換為樹狀圖，看各位置的英雄選用與勝率"
                  : q.view === "champions"
                    ? "Heatmap：切換為 BP 順位熱圖，看英雄在第幾手被禁、被選"
                    : "Scatter：切換為散點圖，看兩個指標的關係"
            }
            mode="float"
            align="right"
          >
            <Link
              href={href({ ...nextView, sort: null })}
              aria-label={
                treemap || (plotting && q.view !== "champions")
                  ? "切換為表格"
                  : heatmap
                    ? "切換為樹狀圖"
                    : q.view === "champions"
                      ? "切換為熱圖"
                      : "切換為散點圖"
              }
              className={`flex h-8 items-center rounded-md px-2 ${plotting ? "glow-on" : "text-muted hover-glow"}`}
            >
              {treemap || (plotting && q.view !== "champions") ? (
                <Table2 size={16} aria-hidden="true" />
              ) : heatmap ? (
                <LayoutTemplate size={16} aria-hidden="true" />
              ) : q.view === "champions" ? (
                <Grid3x3 size={16} aria-hidden="true" />
              ) : (
                <ChartScatter size={16} aria-hidden="true" />
              )}
            </Link>
          </Tip>
        </span>
      </div>
      <div className="mt-4">
        {treemap ? (
          <CompetitionChampionTreemap
            competitionId={d.competition.id}
            year={d.year}
            role={q.role}
          />
        ) : heatmap ? (
          <CompetitionDraftHeatmap competitionId={d.competition.id} year={d.year} />
        ) : plotting ? (
          <StatScatter d={d} q={q} />
        ) : q.view === "players" ? (
          <>
            <PlayerLeaders rows={d.players.filter((p) => !q.role || p.role === q.role)} />
            <PlayerTable
              rows={d.players.filter((p) => !q.role || p.role === q.role)}
              q={q}
              href={href}
            />
          </>
        ) : q.view === "teams" ? (
          <TeamTable rows={d.teams} q={q} href={href} />
        ) : (
          // 英雄改用英雄頁的數據表（使用者 2026-11-08：參考英雄頁的版本），範圍是這屆賽事＋該年＋路線。
          <CompetitionChampionStats competitionId={d.competition.id} year={d.year} role={q.role} />
        )}
      </div>
      <InfoTip
        className="mt-2"
        label={
          treemap
            ? "每個位置一欄，格子面積＝這隻英雄在該位置的選用次數，底邊細條與數字依勝率綠／紅（少於 5 場灰）；格子太小只顯示原畫，懸停看場數與勝率，點擊進入英雄頁。可用路線選單只看單一位置。"
            : heatmap
              ? "每格是這隻英雄在該順位被禁或被選的次數，越亮越多；禁用灰階、選角金色。只算有 BP 順序紀錄的局，依 BP 次數取前 20 隻；熱圖不分路線。"
              : plotting
                ? `用右上角的 X、Y 選單換兩軸指標；虛線十字是兩軸的中位數，離中位數最遠的幾個點直接標名字，其餘懸停才出現，點擊進入個人頁。選手只畫出場 ${MIN_LEADER_GAMES} 局以上、兩個指標都有資料的人。`
                : "點欄位標題可排序（由大到小）。勝率未滿 10 局以灰色表示樣本不足；KDA、分均等只計入有賽後統計的局，「–」表示無資料。"
        }
      />
    </section>
  );
}

/** 散點圖可選的指標（ADR-502）：key 對應網址的 x、y。 */
interface Axis<T> {
  key: string;
  label: string;
  /** 選單裡的白話說明。 */
  hint: string;
  format: ScatterFormat;
  value: (r: T) => number | null;
}

const finite = (v: number | null) => (v !== null && Number.isFinite(v) ? v : null);

const PLAYER_AXES: Axis<PlayerStatRow>[] = [
  {
    key: "goldShare",
    label: "Gold%",
    hint: "經濟佔比",
    format: "pct",
    value: (r) => avgValue(r.goldShare),
  },
  {
    key: "dmgShare",
    label: "DMG%",
    hint: "傷害佔比",
    format: "pct",
    value: (r) => avgValue(r.damageShare),
  },
  {
    key: "dpm",
    label: "DPM",
    hint: "分均傷害",
    format: "int",
    value: (r) => avgValue(r.damagePerMin),
  },
  {
    key: "gpm",
    label: "GPM",
    hint: "分均經濟",
    format: "int",
    value: (r) => avgValue(r.goldPerMin),
  },
  {
    key: "dpg",
    label: "DMG/Gold",
    hint: "每單位經濟打出的傷害",
    format: "dec2",
    value: (r) => avgValue(r.damagePerGold),
  },
  {
    key: "kda",
    label: "KDA",
    hint: "（擊殺＋助攻）÷ 死亡",
    format: "dec1",
    value: (r) => finite(kdaValue(r.kda)),
  },
  {
    key: "kp",
    label: "KP%",
    hint: "參團率",
    format: "pct",
    value: (r) => avgValue(r.killParticipation),
  },
  {
    key: "gd15",
    label: "GD@15",
    hint: "15 分鐘經濟差",
    format: "signed",
    value: (r) => avgValue(r.goldDiff15),
  },
  {
    key: "csd15",
    label: "CSD@15",
    hint: "15 分鐘補刀差",
    format: "dec1",
    value: (r) => avgValue(r.csDiff15),
  },
  {
    key: "xpd15",
    label: "XPD@15",
    hint: "15 分鐘經驗差",
    format: "signed",
    value: (r) => avgValue(r.xpDiff15),
  },
  {
    key: "cspm",
    label: "CS/M",
    hint: "分均補刀",
    format: "dec1",
    value: (r) => avgValue(r.csPerMin),
  },
  {
    key: "vspm",
    label: "VS/M",
    hint: "分均視野分數",
    format: "dec2",
    value: (r) => avgValue(r.visionPerMin),
  },
  { key: "wr", label: "WR", hint: "勝率", format: "pct", value: (r) => r.rate },
];

const TEAM_AXES: Axis<TeamStatRow>[] = [
  {
    key: "gd15",
    label: "GD@15",
    hint: "15 分鐘經濟差",
    format: "signed",
    value: (r) => avgValue(r.goldDiff15),
  },
  { key: "wr", label: "WR", hint: "勝率", format: "pct", value: (r) => r.rate },
  { key: "fb", label: "FB%", hint: "一血率", format: "pct", value: (r) => rateValue(r.firstBlood) },
  { key: "ft", label: "FT%", hint: "首塔率", format: "pct", value: (r) => rateValue(r.firstTower) },
  {
    key: "drakes",
    label: "Drakes",
    hint: "每局小龍數",
    format: "dec1",
    value: (r) => avgValue(r.dragons),
  },
  {
    key: "grubs",
    label: "Grubs",
    hint: "每局虛空幼蟲數",
    format: "dec1",
    value: (r) => avgValue(r.grubs),
  },
  {
    key: "herald",
    label: "Herald%",
    hint: "預示者取得率",
    format: "pct",
    value: (r) => rateValue(r.herald),
  },
  {
    key: "minutes",
    label: "Length",
    hint: "平均遊戲時長（分鐘）",
    format: "dec1",
    value: (r) => avgValue(r.gameMinutes),
  },
];

/** 兩軸預設：選手看「拿多少經濟、打出多少傷害」，隊伍看「前期領先能不能轉成勝場」。 */
function axesOf(q: Query) {
  const list = (q.view === "teams" ? TEAM_AXES : PLAYER_AXES) as Axis<unknown>[];
  const pick = (key: string | null, fallback: string) =>
    list.find((a) => a.key === key) ?? list.find((a) => a.key === fallback)!;
  return q.view === "teams"
    ? { list, x: pick(q.px, "gd15"), y: pick(q.py, "wr") }
    : { list, x: pick(q.px, "goldShare"), y: pick(q.py, "dmgShare") };
}

/** X、Y 軸的指標選單（散點圖時才出現）：只放方向圖示，選中的指標寫在圖的軸標題上。 */
function AxisMenus({ q, href }: { q: Query; href: (n: Partial<Query>) => string }) {
  const { list, x, y } = axesOf(q);
  return (
    <>
      <FilterMenu
        label={`X：${x.label}`}
        icon={<MoveHorizontal size={16} aria-hidden="true" />}
        align="right"
        items={list.map((a) => ({
          key: a.key,
          label: `${a.label}　${a.hint}`,
          href: href({ px: a.key }),
          active: a.key === x.key,
        }))}
      />
      <FilterMenu
        label={`Y：${y.label}`}
        icon={<MoveVertical size={16} aria-hidden="true" />}
        align="right"
        items={list.map((a) => ({
          key: a.key,
          label: `${a.label}　${a.hint}`,
          href: href({ py: a.key }),
          active: a.key === y.key,
        }))}
      />
    </>
  );
}

/**
 * 統計的散點圖檢視（使用者 2026-11-23，ADR-502）：表格一欄一欄看不出兩個指標的關係，
 * 例如「拿多少經濟、打出多少傷害」要兩軸一起看。選手為圓點（依路線篩選），隊伍用 Logo。
 */
function StatScatter({ d, q }: { d: CompetitionDetail; q: Query }) {
  const { x, y } = axesOf(q);
  const points: ScatterPoint[] =
    q.view === "teams"
      ? d.teams.flatMap((r) => {
          const vx = x.value(r);
          const vy = y.value(r);
          return vx === null || vy === null
            ? []
            : [
                {
                  id: r.team.id,
                  label: r.team.code,
                  sub: `${r.team.name} · ${r.games} Games`,
                  x: vx,
                  y: vy,
                  href: `/teams/${r.team.id}`,
                  logo: teamLogoSrc(r.team.id),
                },
              ];
        })
      : d.players
          .filter((r) => (!q.role || r.role === q.role) && r.games >= MIN_LEADER_GAMES)
          .flatMap((r) => {
            const vx = x.value(r);
            const vy = y.value(r);
            return vx === null || vy === null
              ? []
              : [
                  {
                    id: r.playerId,
                    label: r.handle,
                    sub: `${r.team?.code ?? "–"} · ${roleName(r.role, "en")} · ${r.games} Games`,
                    x: vx,
                    y: vy,
                    href: `/players/${r.playerId}`,
                  },
                ];
          });
  return (
    <div className="rounded-xl bg-surface p-3">
      <ScatterChart
        key={`${q.view}-${x.key}-${y.key}-${q.role ?? ""}`}
        points={points}
        xLabel={x.label}
        yLabel={y.label}
        xFormat={x.format}
        yFormat={y.format}
      />
    </div>
  );
}

/** 欄名懸停浮出分佈卡的欄位與數值格式（ADR-505）；場數、紀錄、英雄數這類計數欄不放。 */
const DIST_FORMAT: Record<string, ScatterFormat> = {
  wr: "pct",
  kda: "dec1",
  kp: "pct",
  dmgShare: "pct",
  dpm: "int",
  gpm: "int",
  csm: "dec1",
  gd15: "signed",
  csd15: "dec1",
  xpd15: "signed",
  vspm: "dec2",
  goldShare: "pct",
  dpg: "dec2",
  deaths: "dec1",
  fb: "pct",
  ft: "pct",
  drakes: "dec1",
  grubs: "dec1",
  herald: "pct",
  time: "dec1",
};

function StatTable<T>({
  rows,
  columns,
  sort,
  defaultSort,
  rowKey,
  lead,
  leadLabel,
  href,
  teamOf,
  searchOf,
  compareOf,
  nameOf,
  groupOf,
  groups,
}: {
  rows: T[];
  columns: Column<T>[];
  sort: string | null;
  defaultSort: string;
  rowKey: (r: T) => string;
  lead: (r: T) => React.ReactNode;
  leadLabel: string;
  href: (n: Partial<Query>) => string;
  /** 這一列的隊伍：滑過時從 Logo 暈開隊伍色光暈（同排行頁）；英雄表不傳。 */
  teamOf?: (r: T) => string | null;
  /** 搜尋比對用的小寫文字（篩選列的搜尋，使用者 2026-11-08）。 */
  searchOf?: (r: T) => string;
  /** 加入比對的對象（名稱旁的天平按鈕，ADR-188）；英雄表不傳。 */
  compareOf?: (r: T) => { kind: "team" | "player"; id: string; label: string } | null;
  /** 欄名分佈卡（ADR-505）：每個點的名稱與分組（選手依位置）；不傳 nameOf 就維持原本的文字說明。 */
  nameOf?: (r: T) => string;
  groupOf?: (r: T) => string;
  groups?: readonly string[];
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
  const show = (c: Column<T>) =>
    c.priority === 3
      ? "hidden @min-[76rem]:table-cell"
      : c.priority === 2
        ? "hidden @min-[60rem]:table-cell"
        : "";
  // 樣式比照隊伍／選手數據表（使用者 2026-11-08）：圓角外框、表頭獨立一條且置中、列滑過有隊伍色光暈。
  return (
    <div data-region className="@container overflow-x-auto rounded-xl bg-surface">
      {/* 最後一欄右邊多留空間給排序箭頭（箭頭浮在文字右側、不佔寬度；使用者 2026-11-09：最後一欄太擠）。 */}
      <table className="w-full min-w-[40rem] text-sm [&_tr>*:last-child]:pr-5">
        <thead>
          <tr className="h-9 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
            <th scope="col" className="w-10 px-1.5 text-center font-normal">
              {/* 名次欄不放「#」（使用者 2026-11-26，全站留白）。 */}
              <span className="sr-only">名次</span>
            </th>
            <th scope="col" className="px-1.5 text-left font-normal">
              {leadLabel}
            </th>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={`px-1.5 text-center font-normal whitespace-nowrap ${show(c)}`}
                aria-sort={c.key === active.key ? "descending" : undefined}
              >
                {nameOf && DIST_FORMAT[c.key] ? (
                  // 欄名懸停浮出該欄分佈（使用者 2026-11-23，ADR-505）：表格不變，卡片同時帶欄位說明。
                  <ColumnDist
                    title={`${c.label}${c.title && c.title !== c.label ? ` ${c.title}` : ""}`}
                    format={DIST_FORMAT[c.key]}
                    groups={groups}
                    points={rows.flatMap((r) => {
                      const v = c.value(r);
                      return v === null || !Number.isFinite(v)
                        ? []
                        : [{ g: groupOf?.(r) ?? "All", n: nameOf(r), v }];
                    })}
                  >
                    <Link
                      href={href({ sort: c.key })}
                      className={
                        c.key === active.key
                          ? "font-semibold text-foreground"
                          : "hover:text-foreground"
                      }
                    >
                      {c.label}
                      {c.key === active.key && <span aria-hidden="true"> ↓</span>}
                    </Link>
                  </ColumnDist>
                ) : (
                  <Tip label={c.title ?? c.label} mode="float" side="bottom">
                    <Link
                      href={href({ sort: c.key })}
                      className={
                        c.key === active.key
                          ? "font-semibold text-foreground"
                          : "hover:text-foreground"
                      }
                    >
                      {c.label}
                      {c.key === active.key && <span aria-hidden="true"> ↓</span>}
                    </Link>
                  </Tip>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => {
            const cmp = compareOf?.(r) ?? null;
            const search = searchOf?.(r);
            const cells = (
              <>
                <td className="px-1.5 py-2 text-center text-xs tabular-nums">
                  <span className={topRankTone(i + 1, "text-muted")}>{i + 1}</span>
                </td>
                <td className="px-1.5 py-2">
                  {cmp ? (
                    <span className="flex items-center gap-1">
                      <span className="min-w-0 flex-1">{lead(r)}</span>
                      <CompareToggle kind={cmp.kind} id={cmp.id} label={cmp.label} />
                    </span>
                  ) : (
                    lead(r)
                  )}
                </td>
                {columns.map((c) => (
                  <td key={c.key} className={`px-1.5 py-2 text-center tabular-nums ${show(c)}`}>
                    {c.render(r, maxOf.get(c.key) ?? 0)}
                  </td>
                ))}
              </>
            );
            const team = teamOf?.(r) ?? null;
            return team ? (
              <RankRow key={rowKey(r)} logo={teamLogoSrc(team)} glowAt="3.25rem" search={search}>
                {cells}
              </RankRow>
            ) : (
              <tr
                key={rowKey(r)}
                data-team-search={search}
                className="group/rank border-t border-border/60 hover-glow"
              >
                {cells}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const dash = <Missing />;

function avgCell(a: Average, fmt: (v: number) => string) {
  return a.value === null ? dash : fmt(a.value);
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
    <span className="flex justify-center gap-0.5">
      {champions.map((c) =>
        c.image ? (
          <ChampionHover key={c.id} src={c.image}>
            <GameImage src={c.image} alt={c.name ?? c.id} label={c.name ?? "?"} size={22} />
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
  // DPM 依路線差很多（輔助本來就低）：上色只和同路線的選手比。
  const dpmPeers = new Map<string, number[]>();
  for (const r of rows)
    if (r.damagePerMin.value !== null)
      dpmPeers.set(r.role, [...(dpmPeers.get(r.role) ?? []), r.damagePerMin.value]);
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
      key: "kp",
      label: "KP%",
      title: "參團率",
      value: (r) => avgValue(r.killParticipation),
      render: (r) => avgCell(r.killParticipation, (v) => formatPct(v, 0)),
    },
    {
      key: "dmgShare",
      label: "DMG%",
      title: "傷害佔全隊比例",
      priority: 2,
      value: (r) => avgValue(r.damageShare),
      render: (r) => avgCell(r.damageShare, (v) => formatPct(v, 0)),
    },
    {
      key: "dpm",
      label: "DPM",
      title: "分均傷害",
      value: (r) => avgValue(r.damagePerMin),
      // 不畫長條：與其他欄一致，只讓同路線裡突出的數字上色（使用者 2026-11-08，UI_DESIGN 第 40 條）。
      render: (r) =>
        r.damagePerMin.value === null ? (
          dash
        ) : (
          <span
            className={outlierPercentileTone(
              percentileIn(r.damagePerMin.value, dpmPeers.get(r.role) ?? []),
            )}
          >
            {Math.round(r.damagePerMin.value)}
          </span>
        ),
    },
    {
      key: "gpm",
      label: "GPM",
      title: "分均經濟",
      priority: 2,
      value: (r) => avgValue(r.goldPerMin),
      render: (r) => avgCell(r.goldPerMin, (v) => Math.round(v).toString()),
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
      priority: 2,
      value: (r) => avgValue(r.csDiff15),
      render: (r) => signedCell(r.csDiff15, 1),
    },
    {
      key: "xpd15",
      label: "XPD@15",
      title: "15 分鐘經驗差",
      priority: 3,
      value: (r) => avgValue(r.xpDiff15),
      render: (r) => signedCell(r.xpDiff15),
    },
    {
      key: "vspm",
      label: "VSPM",
      title: "分均視野分數",
      priority: 2,
      value: (r) => avgValue(r.visionPerMin),
      render: (r) => avgCell(r.visionPerMin, (v) => v.toFixed(2)),
    },
    {
      key: "goldShare",
      label: "Gold%",
      title: "經濟佔全隊比例",
      priority: 3,
      value: (r) => avgValue(r.goldShare),
      render: (r) => avgCell(r.goldShare, (v) => formatPct(v, 0)),
    },
    {
      key: "dpg",
      label: "DPG",
      title: "每單位經濟打出的傷害",
      priority: 3,
      value: (r) => avgValue(r.damagePerGold),
      render: (r) => avgCell(r.damagePerGold, (v) => v.toFixed(2)),
    },
    {
      key: "deaths",
      label: "Deaths",
      title: "場均死亡（越少越好；排序由多到少）",
      priority: 3,
      value: (r) => avgValue(r.deathsPerGame),
      render: (r) => avgCell(r.deathsPerGame, (v) => v.toFixed(1)),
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
      teamOf={(r) => r.team?.id ?? null}
      nameOf={(r) => r.handle}
      groupOf={(r) => roleName(r.role, "en")}
      groups={ROLES.map((r) => roleName(r, "en"))}
      searchOf={(r) =>
        [r.handle, r.team?.name, r.team?.code].filter(Boolean).join(" ").toLowerCase()
      }
      compareOf={(r) => ({ kind: "player", id: r.playerId, label: r.handle })}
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
      // 勝敗獨立一欄、和表頭對齊（使用者 2026-11-08：原本黏在隊名旁）。
      key: "record",
      label: "W-L",
      title: "單局勝敗",
      value: (r) => r.wins,
      render: (r) => (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
          {r.wins}
          <span className="inline-flex items-center gap-0.5 text-muted">
            <span aria-hidden="true">-</span>
            {r.games - r.wins}
          </span>
        </span>
      ),
    },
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
      teamOf={(r) => r.team.id}
      nameOf={(r) => r.team.code}
      searchOf={(r) => [r.team.name, r.team.code].join(" ").toLowerCase()}
      compareOf={(r) => ({ kind: "team", id: r.team.id, label: r.team.name })}
      leadLabel="Team"
      href={href}
      lead={(r) => (
        <span className="flex items-center gap-2">
          <TeamMark team={r.team} size={22} />
          <Link href={`/teams/${r.team.id}`} className="font-semibold hover:text-warn">
            {r.team.code}
          </Link>
        </span>
      )}
    />
  );
}

/** 賽事頁的英雄數據：與英雄頁數據檢視同一張表（BP%、Ban%、對線、Score 等），範圍鎖定這屆賽事。 */
function CompetitionChampionStats({
  competitionId,
  year,
  role,
}: {
  competitionId: string;
  year: number | null;
  role: Role | null;
}) {
  const stats = getStatsService();
  const filter = { competitionIds: [competitionId], year, role };
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  // 統計表用英文名稱（與原本的賽事英雄表、選手頁一致）。
  const names = new Map(
    [...(version ? catalog.championNamesEnglish(version) : new Map())].map(([id, c]) => [
      id,
      { name: c.name, slug: c.slug, image: c.image, version: version! },
    ]),
  );
  return (
    <ChampionStatsTable
      result={stats.championStats(filter)}
      performance={stats.championPerformance(filter)}
      names={names}
      versionQuery=""
      hideUnpicked={!!role}
    />
  );
}

/** 英雄 BP 順位熱圖（ADR-505）：名稱與頭像同英雄統計表。 */
function CompetitionDraftHeatmap({
  competitionId,
  year,
}: {
  competitionId: string;
  year: number | null;
}) {
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  const names = new Map(
    [...(version ? catalog.championNamesEnglish(version) : new Map())].map(([id, c]) => [
      id,
      { name: c.name, slug: c.slug, image: c.image, version: version! },
    ]),
  );
  return <DraftHeatmap heat={draftSlotHeat({ competitionId, year })} names={names} />;
}

/** 英雄選用樹狀圖（ADR-506）：原畫用置中版（有臉部焦點），沒有的退回直式原畫。 */
function CompetitionChampionTreemap({
  competitionId,
  year,
  role,
}: {
  competitionId: string;
  year: number | null;
  role: Role | null;
}) {
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  const names = version ? catalog.championNamesEnglish(version) : new Map();
  const usage = championRoleUsage({ competitionId, year });
  const focus = centeredFocus as unknown as Record<string, [number, number]>;
  const roles = ROLES.filter((r) => !role || r === role).map((r) => ({
    role: r,
    label: roleName(r, "en"),
    champions: usage[r].map((u) => {
      const c = names.get(u.championId);
      const key = c ? c.image.replace(/\.png$/, "") : null;
      const centered = key !== null && key in focus;
      return {
        id: u.championId,
        name: c?.name ?? `#${u.championId}`,
        slug: c?.slug ?? null,
        art: !key
          ? ""
          : centered
            ? `/ddragon/cdn/img/champion/centered/${key}_0.jpg`
            : championLoadingUrl(c!.image),
        focus: (centered ? focus[key] : [50, 20]) as [number, number],
        games: u.games,
        wins: u.wins,
      };
    }),
  }));
  if (roles.every((r) => r.champions.length === 0))
    return (
      <div className="rounded-xl bg-surface p-6">
        <NoteTip label="這個範圍沒有選用紀錄" />
      </div>
    );
  return (
    <div className="rounded-xl bg-surface p-3">
      <ChampionTreemap roles={roles} />
    </div>
  );
}

const CHAMPION_ROW = "Champion";

/** 決賽（單場系列賽）打完時的勝方；還沒打完或比分不明時為 null。 */
function championOf(finals: SeriesView[]): Team | null {
  if (finals.length !== 1) return null;
  const f = finals[0];
  if (f.status !== "completed" || f.team1Score === null || f.team2Score === null) return null;
  if (f.team1Score === f.team2Score) return null;
  return f.team1Score > f.team2Score ? f.team1 : f.team2;
}

/** 單淘汰的輪次（依序）；階段名稱最後一段。 */
const SINGLE_ELIM_ROUNDS = ["Quarterfinals", "Semifinals", "Finals"] as const;

/**
 * 淘汰賽系列賽依輪次分組：每一場的階段最後一段（「Main Event · Semifinals」→ Semifinals）
 * 都是 Quarterfinals／Semifinals／Finals 時才分，回傳有比賽的輪次；有任何其他輪次（雙敗的
 * Bracket Round 1 等）時回傳 null，維持一列。
 */
function knockoutRounds(list: SeriesView[]): Array<{ label: string; series: SeriesView[] }> | null {
  const roundOf = (s: SeriesView) => s.stage?.split(" · ").at(-1)?.trim() ?? "";
  if (list.length === 0) return null;
  if (!list.every((s) => (SINGLE_ELIM_ROUNDS as readonly string[]).includes(roundOf(s))))
    return null;
  return SINGLE_ELIM_ROUNDS.map((label) => ({
    label,
    series: list.filter((s) => roundOf(s) === label),
  })).filter((r) => r.series.length > 0);
}
