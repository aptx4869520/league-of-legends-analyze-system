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
import { ChampionStatsTable } from "@/features/stats/champion-stats-table";
import { MatchupTable } from "@/features/stats/matchup-table";
import { ProFiltersBar } from "@/features/stats/pro-filters-bar";
import { parseProFilters, proFilterParams } from "@/lib/stats/pro-filters";
import { CompetitionTabs } from "@/features/stats/competition-tabs";
import { YearTabs } from "@/features/stats/year-tabs";
import { championImageUrl } from "@/lib/catalog/images";
import { resolveYear } from "@/lib/stats/years";
import { resolveCompetitionFilter } from "@/lib/config/competitions";
import Link from "next/link";
import { getStatsService } from "@/server/services/stats/stats-service";
import { PageShell } from "@/features/shell/page-shell";
import { Tip } from "@/features/common/tip";
import { ChartColumn, IconText, LayoutGrid, Swords, Table2, Crown } from "@/features/common/icons";
import { ChampionTable } from "@/features/catalog/champion-table";
import { loadWikiChampions } from "@/server/services/catalog/wiki-champions";

export const metadata: Metadata = { title: "英雄 · LOL A.S" };

// 檢視切換標籤用英文（UI_DESIGN 第 36 條，使用者 2026-11-06）。
const VIEW_LABELS = {
  grid: "Champions",
  table: "Table",
  stats: "Pro Stats",
  matchups: "Matchups",
} as const;
type View = keyof typeof VIEW_LABELS;
/** Matchups 沒指定英雄時要多幾局才有參考價值；指定英雄時全部列出。 */
const MATCHUP_DEFAULT_MIN = 5;
const MATCHUP_LIMIT = 300;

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
    sp.view === "stats" || sp.view === "table" || sp.view === "matchups" ? sp.view : "grid";
  const isPro = view === "stats" || view === "matchups";
  const pro = parseProFilters(sp);
  const filter = resolveCompetitionFilter(sp.comp);
  // 職業賽數據預設今年，可切換年份（?year=，ADR-031）。
  const statYears = getStatsService().years();
  const year = resolveYear(sp.year, statYears, new Date());
  const defaultYear = resolveYear(undefined, statYears, new Date());
  const comp = filter.key;
  const champions = service.champions(version);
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
      <Tip label={VIEW_LABELS[v]}>{icon}</Tip>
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
            <span className="-mr-2 ml-auto flex items-center gap-1">
              {/* 職業數據用上面的 Patch 篩選，這個版本切換只影響圖示與名稱，放著容易混淆。 */}
              {!isPro && versionSwitch}
              {viewSwitch}
            </span>
          </div>
          {view === "stats" ? (
            <ChampionStatsTable
              result={getStatsService().championStats(statsFilter)}
              performance={getStatsService().championPerformance(statsFilter)}
              names={championNames}
              versionQuery={versionQuery}
              onlyChampion={pro.champion}
              minGames={pro.min}
              hideUnpicked={!!pro.role || !!pro.player}
            />
          ) : view === "matchups" ? (
            <MatchupTable
              {...getStatsService().matchupTable(statsFilter, {
                championId: pro.champion,
                minGames: matchupMin,
                limit: MATCHUP_LIMIT,
              })}
              minGames={matchupMin}
              names={championNames}
              versionQuery={versionQuery}
            />
          ) : (
            <WikiTable champions={champions} versionQuery={versionQuery} />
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
}: {
  champions: Parameters<typeof ChampionTable>[0]["champions"];
  versionQuery: string;
}) {
  const wiki = loadWikiChampions();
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
    />
  );
}
