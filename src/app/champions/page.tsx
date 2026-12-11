import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { Suspense } from "react";
import {
  CatalogEmptyState,
  CatalogStatusNotices,
  CatalogVersionSwitch,
} from "@/features/catalog/catalog-status-bar";
import { ChampionBrowser } from "@/features/catalog/champion-browser";
import { loadCatalog } from "@/features/catalog/load";
import { championTier } from "@/lib/stats/champion-insights";
import {
  ChampionStatsTable,
  MIN_GRADED_PICKS,
  STATS_SORT_KEYS,
  type SortKey,
} from "@/features/stats/champion-stats-table";
import { CompareTray } from "@/features/compare/compare-select";
import { TeamSearch } from "@/features/schedule/team-search";
import {
  MATCHUP_SORT_KEYS,
  MatchupTable,
  matchupKey as matchupRowKey,
  type MatchupSortKey,
} from "@/features/stats/matchup-table";
import { ProFiltersBar } from "@/features/stats/pro-filters-bar";
import { parseProFilters, proFilterParams } from "@/lib/stats/pro-filters";
import { CompetitionTabs } from "@/features/stats/competition-tabs";
import { YearTabs } from "@/features/stats/year-tabs";
import { championImageUrl } from "@/lib/catalog/images";
import { resolveYear } from "@/lib/stats/years";
import { resolveCompetitionFilter } from "@/lib/config/competitions";
import Link from "next/link";
import { getStatsService } from "@/server/services/stats/stats-service";
import { readOffMeta } from "@/server/services/soloq/off-meta";
import { PageShell } from "@/features/shell/page-shell";
import { Tip } from "@/features/common/tip";
import { ChartColumn, IconText, LayoutGrid, Swords, Table2, Crown } from "@/features/common/icons";
import { ChampionTable } from "@/features/catalog/champion-table";
import { OffMetaView } from "@/features/catalog/off-meta-view";
import { loadWikiChampions } from "@/server/services/catalog/wiki-champions";
import { FilterMenu } from "@/features/common/filter-menu";
import { CHAMPION_ROLE_LABELS, POSITION_ROLES } from "@/lib/catalog/champion-wiki";
import { RoleIcon, roleName } from "@/features/common/viz";
import { Crosshair, Flame, FlaskConical, Shapes } from "lucide-react";

export const metadata: Metadata = { title: "英雄 · Wardlight" };

// 檢視切換標籤用英文（UI_DESIGN 第 36 條，使用者 2026-11-06）。
const VIEW_LABELS = {
  grid: "Champions",
  table: "Table",
  stats: "Pro Stats",
  matchups: "Matchups",
  offmeta: "Off-meta",
} as const;
type View = keyof typeof VIEW_LABELS;
/** Matchups 沒指定英雄時要多幾局才有參考價值；指定英雄時全部列出。 */
const MATCHUP_DEFAULT_MIN = 5;

export default function ChampionsPage({ searchParams }: PageProps<"/champions">) {
  return (
    <PageShell>
      <Suspense
        fallback={
          <>
            <h1 className="sr-only">英雄</h1>
            <PageSkeleton />
          </>
        }
      >
        <ChampionList searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function ChampionList({ searchParams }: Pick<PageProps<"/champions">, "searchParams">) {
  const { service, resolution, status, versionQuery } = await loadCatalog(searchParams);
  if (!resolution.version) {
    return (
      <>
        <h1 className="sr-only">英雄</h1>
        <div className="mt-6">
          <CatalogEmptyState />
        </div>
      </>
    );
  }
  const version = resolution.version;
  const sp = await searchParams;
  const view: View =
    sp.view === "stats" || sp.view === "table" || sp.view === "matchups" || sp.view === "offmeta"
      ? sp.view
      : "grid";
  const isPro = view === "stats" || view === "matchups";
  const pro = parseProFilters(sp);
  const filter = resolveCompetitionFilter(sp.comp);
  // 職業賽數據預設今年，可切換年份（?year=，ADR-031）。
  const statYears = getStatsService().years();
  const year = resolveYear(sp.year, statYears, new Date());
  const defaultYear = resolveYear(undefined, statYears, new Date());
  const comp = filter.key;
  const allChampions = service.champions(version);
  // 資料表的子職業篩選（使用者 2026-11-08：英雄數旁加收合的分類）：?class=JUGGERNAUT，伺服器端篩選。
  const wikiAll = view === "table" ? loadWikiChampions() : null;
  const classKey =
    typeof sp.class === "string" && sp.class in CHAMPION_ROLE_LABELS ? sp.class : null;
  // 路線篩選（使用者 2026-11-08：還有 Role 分類）：?role=top|jungle|mid|bot|support，依 Wiki 常見路線。
  const LANES = ["top", "jungle", "mid", "bot", "support"] as const;
  const laneKey =
    view === "table" && LANES.includes(sp.role as (typeof LANES)[number])
      ? (sp.role as (typeof LANES)[number])
      : null;
  const lanesOf = (id: string) =>
    (wikiAll?.byId[id]?.positions ?? []).map((p) => POSITION_ROLES[p] ?? p.toLowerCase());
  // 近戰／遠程與傷害類型（使用者 2026-11-08：Range 和 Type 也要）：?range=melee|ranged、?type=ad|ap。
  const rangeKey =
    view === "table" && (sp.range === "melee" || sp.range === "ranged") ? sp.range : null;
  const typeKey = view === "table" && (sp.type === "ad" || sp.type === "ap") ? sp.type : null;
  const champions = wikiAll
    ? allChampions.filter((c) => {
        const w = wikiAll.byId[c.id];
        return (
          (!classKey || w?.roles.includes(classKey)) &&
          (!laneKey || lanesOf(c.id).includes(laneKey)) &&
          (!rangeKey || w?.attackType === rangeKey.toUpperCase()) &&
          (!typeKey || w?.adaptiveType === (typeKey === "ap" ? "MAGIC_DAMAGE" : "PHYSICAL_DAMAGE"))
        );
      })
    : allChampions;
  const classCounts = new Map<string, number>();
  if (wikiAll)
    for (const c of allChampions)
      for (const r of wikiAll.byId[c.id]?.roles ?? [])
        classCounts.set(r, (classCounts.get(r) ?? 0) + 1);
  // 四個篩選互相保留：換其中一個時，其他的照舊。
  type TableParam = "class" | "role" | "range" | "type";
  const tableHref = (next: Partial<Record<TableParam, string | null>>) => {
    const p = new URLSearchParams({ view: "table" });
    if (versionQuery) p.set("version", version);
    const current: Record<TableParam, string | null> = {
      class: classKey,
      role: laneKey,
      range: rangeKey,
      type: typeKey,
    };
    for (const k of ["class", "role", "range", "type"] as const) {
      const v = k in next ? next[k] : current[k];
      if (v) p.set(k, v);
    }
    return `/champions?${p}`;
  };
  const classHref = (key: string | null) => tableHref({ class: key });
  const classTitle = (key: string) => key.charAt(0) + key.slice(1).toLowerCase();
  const statsFilter = {
    competitionIds: filter.ids,
    year,
    stage: pro.stage,
    patch: pro.patch,
    from: pro.from,
    to: pro.to,
    role: pro.role,
    playerId: pro.player,
  };
  // 名次升降：同樣篩選、只算到範圍內最新一場的 7 天前（只有 Pro Stats 用）。
  const previousWeek = view === "stats" ? getStatsService().previousWeekFilter(statsFilter) : null;
  const matchupMin = pro.min ?? (pro.champion || pro.player ? 1 : MATCHUP_DEFAULT_MIN);
  const championNames = new Map(
    champions.map((c) => [
      c.id,
      { name: c.name, slug: c.slug, image: c.image, version: c.version },
    ]),
  );
  // Pro Stats 與 Matchups 之間切換時保留篩選。
  const proBase: Record<string, string> = {
    ...(comp ? { comp } : {}),
    ...(year !== null && year !== defaultYear ? { year: String(year) } : {}),
  };
  // Pro Stats 排序（使用者 2026-11-08）：?sort=欄位&dir=asc|desc，預設 BP% 高到低；換篩選時保留。
  const sortKey: SortKey = STATS_SORT_KEYS.includes(sp.sort as SortKey)
    ? (sp.sort as SortKey)
    : "bp";
  const sort = {
    key: sortKey,
    desc: sp.dir === "asc" ? false : sp.dir === "desc" ? true : sortKey !== "name",
  };
  const sortHref = (key: SortKey, desc: boolean) => {
    const p = new URLSearchParams({ ...proBase, ...proFilterParams(pro) });
    if (versionQuery) p.set("version", version);
    p.set("view", "stats");
    if (key !== "bp" || !desc) {
      p.set("sort", key);
      p.set("dir", desc ? "desc" : "asc");
    }
    return `/champions?${p}`;
  };
  // Matchups 勝率變化：只在指定英雄時與一週前同組對位比（左邊固定是該英雄）。
  const matchupWeek =
    view === "matchups" && pro.champion ? getStatsService().previousWeekFilter(statsFilter) : null;
  const matchupPrevious = matchupWeek
    ? new Map(
        getStatsService()
          .matchupTable(matchupWeek.filter, { championId: pro.champion, minGames: 1 })
          .rows.map((r) => [matchupRowKey(r), { winRate: r.winRate, games: r.games }]),
      )
    : null;
  // Matchups 排序（使用者 2026-11-08）：?sort=&dir=，預設 Games 高到低。
  const matchupKey: MatchupSortKey = MATCHUP_SORT_KEYS.includes(sp.sort as MatchupSortKey)
    ? (sp.sort as MatchupSortKey)
    : "games";
  const matchupAscFirst = ["role", "champion", "opponent"].includes(matchupKey);
  const matchupSort = {
    key: matchupKey,
    desc: sp.dir === "asc" ? false : sp.dir === "desc" ? true : !matchupAscFirst,
  };
  const matchupSortHref = (key: MatchupSortKey, desc: boolean) => {
    const q = new URLSearchParams({ ...proBase, ...proFilterParams(pro) });
    if (versionQuery) q.set("version", version);
    q.set("view", "matchups");
    if (key !== "games" || !desc) {
      q.set("sort", key);
      q.set("dir", desc ? "desc" : "asc");
    }
    return `/champions?${q}`;
  };
  const viewHref = (v: View) => {
    const carry = isPro && (v === "stats" || v === "matchups");
    const p = new URLSearchParams(carry ? { ...proBase, ...proFilterParams(pro) } : {});
    if (versionQuery) p.set("version", version);
    if (v !== "grid") p.set("view", v);
    const q = p.toString();
    return q ? `/champions?${q}` : "/champions";
  };
  // 檢視切換：規格與職業篩選相同（高 32、內距 8、間距 4），放在第二列最右側（使用者 2026-11-05）。
  const viewLink = (v: View, icon: React.ReactNode) => (
    <Link
      href={viewHref(v)}
      aria-current={view === v ? "page" : undefined}
      className={`flex h-8 items-center rounded-full px-2 text-sm ${
        view === v ? "glow-on" : "text-muted hover:text-foreground"
      }`}
    >
      {/* 浮出說明：展開模式會把文字插在圖示旁、推動右邊按鈕，游標落空後收回再碰到，手勢來回跳（使用者 2026-11-12）。 */}
      <Tip label={VIEW_LABELS[v]} mode="float">
        {icon}
      </Tip>
    </Link>
  );
  // 檢視切換：規格與職業篩選相同（高 32、內距 8、間距 4），放在第二列最右側（使用者 2026-11-05）。
  // 三個連結寫成固定子元素而不是 .map：這段會當參數傳進用戶端元件（ChampionBrowser），
  // 陣列跨過伺服器／用戶端邊界時開發模式會誤報缺少 key。
  const versionSwitch = (
    <CatalogVersionSwitch
      status={status}
      resolution={resolution}
      basePath="/champions"
      align="right"
    />
  );
  const viewSwitch = (
    <div role="group" aria-label="檢視" className="flex gap-1">
      {/* 三個檢視都用「呈現方式」的圖示；皇冠只代表「英雄」（導覽列、英雄數），不重複用在檢視切換。 */}
      {viewLink("grid", <LayoutGrid size={16} />)}
      {viewLink("table", <Table2 size={16} />)}
      {viewLink("stats", <ChartColumn size={16} />)}
      {viewLink("matchups", <Swords size={16} />)}
      {viewLink("offmeta", <FlaskConical size={16} aria-hidden="true" />)}
    </div>
  );
  return (
    <div className="space-y-3">
      {/* 頁面標題只給螢幕閱讀器（導覽列已標示所在頁）；篩選列左邊英雄數＋篩選，
          右邊版本切換＋搜尋＋檢視切換（使用者 2026-11-05）。 */}
      <h1 className="sr-only">英雄</h1>
      <CatalogStatusNotices status={status} resolution={resolution} />
      {view === "grid" ? (
        <ChampionBrowser
          champions={champions}
          versionQuery={versionQuery}
          version={versionSwitch}
          actions={viewSwitch}
        />
      ) : view === "offmeta" ? (
        <OffMetaView
          snapshot={readOffMeta()}
          champions={allChampions}
          items={service.items(version)}
          versionQuery={versionQuery}
          actions={viewSwitch}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            {isPro ? (
              <>
                {/* 賽事切換和英雄／裝備詳細頁一樣用小底框包起來。 */}
                <div>
                  <CompetitionTabs
                    basePath="/champions"
                    current={comp}
                    extra={{
                      view,
                      ...(versionQuery ? { version } : {}),
                      ...(year !== null && year !== defaultYear ? { year: String(year) } : {}),
                      // 換賽事時階段選項會變，不帶過去。
                      ...proFilterParams({ ...pro, stage: null }),
                    }}
                  />
                </div>
                <ProFiltersBar
                  year={
                    <YearTabs
                      basePath="/champions"
                      years={statYears}
                      current={year}
                      defaultYear={defaultYear}
                      extra={{
                        view,
                        ...(versionQuery ? { version } : {}),
                        ...(filter.key ? { comp: filter.key } : {}),
                        // 換賽季時階段與版本選項都會變，不帶過去。
                        ...proFilterParams({ ...pro, stage: null, patch: null }),
                      }}
                    />
                  }
                  basePath="/champions"
                  base={{
                    view,
                    ...(versionQuery ? { version } : {}),
                    ...proBase,
                  }}
                  filters={pro}
                  {...getStatsService().filterOptions({ competitionIds: filter.ids, year })}
                  champions={champions.map((c) => ({
                    id: c.id,
                    name: c.name,
                    image: championImageUrl(c.version, c.image),
                  }))}
                />
              </>
            ) : (
              <span className="text-xs text-muted">
                <IconText icon={Crown}>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {champions.length}
                  </span>
                  <span className="sr-only">位英雄</span>
                </IconText>
              </span>
            )}
            {view === "table" && wikiAll && (
              // 子職業：展開收合的下拉選單，選中的分類留在按鈕上（同全站篩選）。
              <FilterMenu
                label="Class"
                icon={<Shapes size={14} aria-hidden="true" />}
                plain
                items={[
                  { key: "all", label: "All Classes", href: classHref(null), active: !classKey },
                  ...Object.keys(CHAMPION_ROLE_LABELS)
                    .filter((k) => (classCounts.get(k) ?? 0) > 0)
                    .map((k) => ({
                      key: k,
                      label: `${classTitle(k)}（${classCounts.get(k)}）`,
                      href: classHref(k),
                      active: classKey === k,
                    })),
                ]}
              />
            )}
            {view === "table" && wikiAll && (
              <FilterMenu
                label="Role"
                icon={<RoleIcon role="all" size={14} />}
                plain
                items={[
                  {
                    key: "all",
                    label: "All Roles",
                    href: tableHref({ role: null }),
                    active: !laneKey,
                    icon: <RoleIcon role="all" size={14} />,
                  },
                  ...LANES.map((r) => ({
                    key: r,
                    label: roleName(r, "en"),
                    href: tableHref({ role: r }),
                    active: laneKey === r,
                    icon: <RoleIcon role={r} size={14} />,
                  })),
                ]}
              />
            )}
            {view === "table" && wikiAll && (
              <FilterMenu
                label="Range"
                icon={<Crosshair size={14} aria-hidden="true" />}
                plain
                items={[
                  {
                    key: "all",
                    label: "All Ranges",
                    href: tableHref({ range: null }),
                    active: !rangeKey,
                  },
                  {
                    key: "melee",
                    label: "Melee",
                    href: tableHref({ range: "melee" }),
                    active: rangeKey === "melee",
                    icon: <Swords size={14} aria-hidden="true" />,
                  },
                  {
                    key: "ranged",
                    label: "Ranged",
                    href: tableHref({ range: "ranged" }),
                    active: rangeKey === "ranged",
                    icon: <Crosshair size={14} aria-hidden="true" />,
                  },
                ]}
              />
            )}
            {view === "table" && wikiAll && (
              <FilterMenu
                label="Type"
                icon={<Flame size={14} aria-hidden="true" />}
                plain
                items={[
                  {
                    key: "all",
                    label: "All Types",
                    href: tableHref({ type: null }),
                    active: !typeKey,
                  },
                  {
                    key: "ad",
                    label: "AD",
                    href: tableHref({ type: "ad" }),
                    active: typeKey === "ad",
                  },
                  {
                    key: "ap",
                    label: "AP",
                    href: tableHref({ type: "ap" }),
                    active: typeKey === "ap",
                  },
                ]}
              />
            )}
            <span className="-mr-2 ml-auto flex items-center gap-1">
              {/* 職業數據用上面的 Patch 篩選，這個版本切換只影響圖示與名稱，放著容易混淆。 */}
              {!isPro && versionSwitch}
              {/* 數據檢視可搜尋（使用者 2026-11-08），順序同全站：篩選…→搜尋→檢視切換。 */}
              {/* 三個表格檢視都可搜尋（使用者 2026-11-08），各自篩自己的區塊。 */}
              <TeamSearch
                key={`${view}-${JSON.stringify(proBase)}`}
                rootId={`champion-${view}`}
                label="Search champions"
                placeholder="Search champions"
                emptyText="No champions found"
              />
              {viewSwitch}
            </span>
          </div>
          {/* 勾兩隻英雄從底部進比對頁（ADR-200）。 */}
          {view === "stats" && <CompareTray />}
          {view === "stats" ? (
            <div id="champion-stats">
              <ChampionStatsTable
                result={getStatsService().championStats(statsFilter)}
                performance={getStatsService().championPerformance(statsFilter)}
                names={championNames}
                versionQuery={versionQuery}
                onlyChampion={pro.champion}
                minGames={pro.min}
                hideUnpicked={!!pro.role || !!pro.player}
                sort={sort}
                sortHref={sortHref}
                previous={
                  previousWeek
                    ? {
                        result: getStatsService().championStats(previousWeek.filter),
                        performance: getStatsService().championPerformance(previousWeek.filter),
                      }
                    : null
                }
                previousLabel={previousWeek?.label}
              />
            </div>
          ) : view === "matchups" ? (
            <div id="champion-matchups">
              <MatchupTable
                {...getStatsService().matchupTable(statsFilter, {
                  championId: pro.champion,
                  minGames: matchupMin,
                })}
                minGames={matchupMin}
                names={championNames}
                versionQuery={versionQuery}
                sort={matchupSort}
                sortHref={matchupSortHref}
                previous={matchupPrevious}
                previousLabel={matchupWeek?.label}
              />
            </div>
          ) : (
            <div id="champion-table">
              <WikiTable champions={champions} versionQuery={versionQuery} year={year} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** 資料表檢視：只把列表需要的 Wiki 欄位傳給用戶端元件。 */
function WikiTable({
  champions,
  versionQuery,
  year,
}: {
  champions: Parameters<typeof ChampionTable>[0]["champions"];
  versionQuery: string;
  year: number | null;
}) {
  const wiki = loadWikiChampions();
  // Tier 欄：今年全部賽事的職業賽分級（與 Pro Stats 的 Score 同一套，使用者 2026-11-08）。
  const service = getStatsService();
  const stats = service.championStats({ year });
  // Tier 升降：一週前同路線的名次；主要路線換了就不比（使用者 2026-11-08：紅綠箭頭）。
  const week = service.previousWeekFilter({ year });
  const before = week ? service.championStats(week.filter).champions : [];
  const tiers = Object.fromEntries(
    champions.flatMap((c) => {
      const t = championTier(c.id, stats.champions, MIN_GRADED_PICKS);
      if (!t) return [];
      const old = week ? championTier(c.id, before, MIN_GRADED_PICKS) : null;
      return [
        [
          c.id,
          {
            ...t,
            previousRank: old && old.role === t.role ? old.rank : null,
            previousLabel: week?.label ?? null,
          },
        ],
      ];
    }),
  );
  const summary = Object.fromEntries(
    champions.flatMap((c) => {
      const w = wiki?.byId[c.id];
      return w
        ? [
            [
              c.id,
              {
                roles: w.roles,
                positions: w.positions,
                releaseDate: w.releaseDate,
                price: w.price,
                attackType: w.attackType,
                adaptiveType: w.adaptiveType,
                ratings: w.ratings,
              },
            ],
          ]
        : [];
    }),
  );
  return (
    <ChampionTable
      champions={champions}
      wiki={summary}
      wikiDate={wiki?.meta.lastModified?.slice(0, 10) ?? null}
      versionQuery={versionQuery}
      tiers={tiers}
      tierYear={year}
    />
  );
}
