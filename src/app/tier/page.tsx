import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CatalogEmptyState } from "@/features/catalog/catalog-status-bar";
import { TierEditor } from "@/features/tier/tier-editor";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { getTierService } from "@/server/services/tier/tier-service";

export const metadata: Metadata = { title: "Tier 表 · LOL 觀賽分析系統" };

export default function TierPage({ searchParams }: PageProps<"/tier">) {
  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">
      <main id="main">
        <h1 className="text-3xl font-bold tracking-tight">Tier 表</h1>
        <Suspense fallback={<p className="mt-6 text-sm text-muted">載入中…</p>}>
          <TierContent searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function TierContent({ searchParams }: Pick<PageProps<"/tier">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  if (!version) {
    return (
      <PageShellless>
        <CatalogEmptyState />
      </PageShellless>
    );
  }

  const tiers = getTierService();
  let lists = tiers.list();
  if (lists.length === 0) {
    tiers.create("我的 Tier 表");
    lists = tiers.list();
  }
  const requested = typeof sp.list === "string" ? sp.list : null;
  const current = (requested && tiers.get(requested)) || tiers.get(lists[0].id)!;
  if (requested && current.id !== requested) redirect(`/tier?list=${current.id}`);

  const champions = catalog.champions(version).map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    image: c.image,
    version: c.version,
    tags: c.tags,
  }));

  return (
    <div className="mt-4">
      <p className="mb-3 text-xs text-muted">
        資料模式：手動 · 英雄資料版本 {version}
        {current.filters.version &&
          current.filters.version !== version &&
          `（此表建立於 ${current.filters.version}）`}
      </p>
      <TierEditor key={current.id} initial={current} lists={lists} champions={champions} />
    </div>
  );
}

function PageShellless({ children }: { children: React.ReactNode }) {
  return <div className="mt-6">{children}</div>;
}
