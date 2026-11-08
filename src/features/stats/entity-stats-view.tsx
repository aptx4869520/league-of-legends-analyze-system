import Link from "next/link";
import { ChartColumn, LayoutGrid } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { resolveCompetitionFilter } from "@/lib/config/competitions";
import { parseProFilters, proFilterParams } from "@/lib/stats/pro-filters";
import { resolveYear } from "@/lib/stats/years";
import { getStatsService } from "@/server/services/stats/stats-service";
import { CompetitionTabs } from "./competition-tabs";
import { PlayerStatsTable, TeamStatsTable } from "./entity-stats-tables";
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
  return (
    <div className="space-y-3">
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
        <span className="-mr-2 ml-auto">
          <EntityViewSwitch
            basePath={basePath}
            stats
            directoryLabel={kind === "teams" ? "Teams" : "Players"}
          />
        </span>
      </div>
      {kind === "teams" ? (
        <TeamStatsTable {...service.teamTable(statsFilter)} minGames={pro.min} />
      ) : (
        <PlayerStatsTable {...service.playerTable(statsFilter)} minGames={pro.min} />
      )}
    </div>
  );
}
