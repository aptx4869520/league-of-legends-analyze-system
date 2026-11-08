import { CompareTray } from "@/features/compare/compare-select";
import { TeamSearch } from "@/features/schedule/team-search";
import Link from "next/link";
import { ChartColumn, LayoutGrid } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { resolveCompetitionFilter } from "@/lib/config/competitions";
import { parseProFilters, proFilterParams } from "@/lib/stats/pro-filters";
import { resolveYear } from "@/lib/stats/years";
import { getStatsService } from "@/server/services/stats/stats-service";
import { CompetitionTabs } from "./competition-tabs";
import { PlayerStatsTable, TeamStatsTable, type EntitySort } from "./entity-stats-tables";
import { ProFiltersBar } from "./pro-filters-bar";
import { YearTabs } from "./year-tabs";

/** 目錄與數據表切換：規格和英雄頁的檢視切換相同。 */
export function EntityViewSwitch({
  basePath,
  stats,
  directoryLabel,
}: {
  basePath: string;
  stats: boolean;
  directoryLabel: string;
}) {
  const link = (on: boolean, href: string, label: string, icon: React.ReactNode) => (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex h-8 items-center rounded-full px-2 text-sm ${on ? "glow-on" : "text-muted hover:text-foreground"}`}
    >
      <Tip label={label}>{icon}</Tip>
    </Link>
  );
  return (
    <div role="group" aria-label="檢視" className="flex gap-1">
      {link(!stats, basePath, directoryLabel, <LayoutGrid size={16} />)}
      {link(stats, `${basePath}?view=stats`, "Pro Stats", <ChartColumn size={16} />)}
    </div>
  );
}

/** 隊伍與選手的 Pro Stats：賽事、階段、版本、賽季篩選和英雄頁相同。 */
export function EntityStatsView({
  kind,
  searchParams: sp,
}: {
  kind: "teams" | "players";
  searchParams: Record<string, unknown>;
}) {
  const basePath = `/${kind}`;
  const service = getStatsService();
  const pro = parseProFilters(sp);
  const filter = resolveCompetitionFilter(typeof sp.comp === "string" ? sp.comp : undefined);
  const years = service.years();
  const year = resolveYear(typeof sp.year === "string" ? sp.year : undefined, years, new Date());
  const defaultYear = resolveYear(undefined, years, new Date());
  const yearParam: Record<string, string> =
    year !== null && year !== defaultYear ? { year: String(year) } : {};
  const statsFilter = {
    competitionIds: filter.ids,
    year,
    stage: pro.stage,
    patch: pro.patch,
    from: pro.from,
    to: pro.to,
    role: kind === "players" ? pro.role : null,
    playerId: kind === "players" ? pro.player : null,
  };
  const options = service.filterOptions({ competitionIds: filter.ids, year });
  // 點表頭排序（使用者 2026-11-08）：?sort=欄位&dir=asc|desc，沒指定時維持預設順序；換篩選時保留。
  // 預設順序就是 Score 高到低（buildTeamTable／buildPlayerTable），沒指定時標在 Score 上。
  const sortKey = typeof sp.sort === "string" && /^[a-z0-9-]+$/.test(sp.sort) ? sp.sort : "score";
  const sort: EntitySort = {
    key: sortKey,
    desc: sp.dir === "asc" ? false : sp.dir === "desc" ? true : sortKey !== "name",
  };
  // 名次升降：同樣的篩選、只算到範圍內最新一場的 7 天前（StatsService.previousWeekFilter）。
  const previousWeek = service.previousWeekFilter(statsFilter);
  const previousFilter = previousWeek?.filter ?? null;
  const previousLabel = previousWeek?.label ?? "Last week";
  const sortHref = (key: string, desc: boolean) => {
    const p = new URLSearchParams({
      view: "stats",
      ...(filter.key ? { comp: filter.key } : {}),
      ...yearParam,
      ...proFilterParams(pro),
    });
    if (key !== "score" || !desc) {
      p.set("sort", key);
      p.set("dir", desc ? "desc" : "asc");
    }
    return `${basePath}?${p}`;
  };
  return (
    <div id="entity-stats" className="space-y-3">
      {/* 勾選兩列後從底部進比對頁（ADR-188）。 */}
      <CompareTray />
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <CompetitionTabs
            basePath={basePath}
            current={filter.key}
            extra={{ view: "stats", ...yearParam, ...proFilterParams({ ...pro, stage: null }) }}
          />
        </div>
        <ProFiltersBar
          year={
            <YearTabs
              basePath={basePath}
              years={years}
              current={year}
              defaultYear={defaultYear}
              extra={{
                view: "stats",
                ...(filter.key ? { comp: filter.key } : {}),
                ...proFilterParams({ ...pro, stage: null, patch: null }),
              }}
            />
          }
          basePath={basePath}
          base={{ view: "stats", ...(filter.key ? { comp: filter.key } : {}), ...yearParam }}
          filters={pro}
          stages={options.stages}
          patches={options.patches}
          champions={[]}
          players={kind === "players" ? options.players : []}
          hideRole={kind === "teams"}
        />
        <span className="-mr-2 ml-auto flex items-center gap-1">
          {/* 搜尋在檢視切換前面，與英雄頁、隊伍／選手目錄相同（使用者 2026-11-08：統一位置）；換篩選時重設。 */}
          <TeamSearch
            key={JSON.stringify(sp)}
            rootId="entity-stats"
            label={kind === "teams" ? "Search teams" : "Search players"}
            placeholder={kind === "teams" ? "Search teams" : "Search players"}
            emptyText={kind === "teams" ? "No teams found" : "No players found"}
          />
          <EntityViewSwitch
            basePath={basePath}
            stats
            directoryLabel={kind === "teams" ? "Teams" : "Players"}
          />
        </span>
      </div>
      {kind === "teams" ? (
        <TeamStatsTable
          {...service.teamTable(statsFilter)}
          minGames={pro.min}
          sort={sort}
          sortHref={sortHref}
          previous={previousFilter ? service.teamTable(previousFilter).rows : null}
          previousLabel={previousLabel}
        />
      ) : (
        <PlayerStatsTable
          {...service.playerTable(statsFilter)}
          minGames={pro.min}
          sort={sort}
          sortHref={sortHref}
          previous={previousFilter ? service.playerTable(previousFilter).rows : null}
          previousLabel={previousLabel}
        />
      )}
    </div>
  );
}
