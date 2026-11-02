import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogEmptyState, CatalogStatusBar } from "@/features/catalog/catalog-status-bar";
import { ChampionBrowser } from "@/features/catalog/champion-browser";
import { loadCatalog } from "@/features/catalog/load";
import { ChampionStatsTable } from "@/features/stats/champion-stats-table";
import { CompetitionTabs } from "@/features/stats/competition-tabs";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import Link from "next/link";
import { getStatsService } from "@/server/services/stats/stats-service";
import { PageShell } from "@/features/shell/page-shell";

export const metadata: Metadata = { title: "英雄 · LOL 觀賽分析系統" };

export default function ChampionsPage({ searchParams }: PageProps<"/champions">) {
  return (
    <PageShell>
      <h1 className="text-3xl font-bold tracking-tight">英雄</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">載入中…</p>}>
        <ChampionList searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function ChampionList({ searchParams }: Pick<PageProps<"/champions">, "searchParams">) {
  const { service, resolution, status, versionQuery } = await loadCatalog(searchParams);
  if (!resolution.version) {
    return (
      <div className="mt-6">
        <CatalogEmptyState />
      </div>
    );
  }
  const version = resolution.version;
  const sp = await searchParams;
  const view = sp.view === "stats" ? "stats" : "grid";
  const comp =
    typeof sp.comp === "string" && SUPPORTED_COMPETITIONS.some((c) => c.id === sp.comp)
      ? sp.comp
      : null;
  const champions = service.champions(version);
  const viewHref = (v: "grid" | "stats") => {
    const p = new URLSearchParams();
    if (versionQuery) p.set("version", version);
    if (v === "stats") p.set("view", "stats");
    const q = p.toString();
    return q ? `/champions?${q}` : "/champions";
  };
  return (
    <div className="mt-3 space-y-6">
      <CatalogStatusBar status={status} resolution={resolution} basePath="/champions" />
      <div className="flex flex-wrap items-center gap-3">
        <div
          role="group"
          aria-label="檢視"
          className="flex rounded-full border border-border p-0.5"
        >
          {(["grid", "stats"] as const).map((v) => (
            <Link
              key={v}
              href={viewHref(v)}
              aria-current={view === v ? "page" : undefined}
              className={`rounded-full px-4 py-1.5 text-sm ${
                view === v ? "bg-foreground text-background" : "text-muted hover:text-foreground"
              }`}
            >
              {v === "grid" ? "英雄" : "職業賽數據"}
            </Link>
          ))}
        </div>
        {view === "stats" && (
          <CompetitionTabs
            basePath="/champions"
            current={comp}
            extra={{ view: "stats", ...(versionQuery ? { version } : {}) }}
          />
        )}
      </div>
      {view === "stats" ? (
        <ChampionStatsTable
          result={getStatsService().championStats({ competitionIds: comp ? [comp] : undefined })}
          names={new Map(champions.map((c) => [c.id, { name: c.name, slug: c.slug }]))}
          versionQuery={versionQuery}
        />
      ) : (
        <ChampionBrowser champions={champions} versionQuery={versionQuery} />
      )}
    </div>
  );
}
