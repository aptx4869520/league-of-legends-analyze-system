import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogEmptyState, CatalogStatusBar } from "@/features/catalog/catalog-status-bar";
import { ItemBrowser } from "@/features/catalog/item-browser";
import { loadCatalog } from "@/features/catalog/load";
import { PageShell } from "@/features/shell/page-shell";

export const metadata: Metadata = { title: "裝備 · LOL 觀賽分析系統" };

export default function ItemsPage({ searchParams }: PageProps<"/items">) {
  return (
    <PageShell>
      <h1 className="text-3xl font-bold tracking-tight">裝備</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">載入中…</p>}>
        <ItemList searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function ItemList({ searchParams }: Pick<PageProps<"/items">, "searchParams">) {
  const { service, resolution, status, versionQuery } = await loadCatalog(searchParams);
  if (!resolution.version)
    return (
      <div className="mt-6">
        <CatalogEmptyState />
      </div>
    );
  return (
    <div className="mt-3 space-y-6">
      <CatalogStatusBar status={status} resolution={resolution} basePath="/items" />
      <ItemBrowser items={service.items(resolution.version)} versionQuery={versionQuery} />
    </div>
  );
}
