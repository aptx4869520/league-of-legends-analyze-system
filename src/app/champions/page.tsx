import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogEmptyState, CatalogStatusBar } from "@/features/catalog/catalog-status-bar";
import { ChampionBrowser } from "@/features/catalog/champion-browser";
import { loadCatalog } from "@/features/catalog/load";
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
  if (!resolution.version)
    return (
      <div className="mt-6">
        <CatalogEmptyState />
      </div>
    );
  return (
    <div className="mt-3 space-y-6">
      <CatalogStatusBar status={status} resolution={resolution} basePath="/champions" />
      <ChampionBrowser
        champions={service.champions(resolution.version)}
        versionQuery={versionQuery}
      />
    </div>
  );
}
