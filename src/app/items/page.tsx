import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { Suspense } from "react";
import {
  CatalogEmptyState,
  CatalogStatusNotices,
  CatalogVersionSwitch,
} from "@/features/catalog/catalog-status-bar";
import { ItemBrowser } from "@/features/catalog/item-browser";
import { loadCatalog } from "@/features/catalog/load";
import { PageShell } from "@/features/shell/page-shell";
import { consistentWikiItems } from "@/server/services/catalog/wiki-items";
import { riftShopItems } from "@/lib/catalog/item-groups";

export const metadata: Metadata = { title: "裝備 · Wardlight" };

export default function ItemsPage({ searchParams }: PageProps<"/items">) {
  return (
    <PageShell>
      <Suspense
        fallback={
          <>
            <h1 className="sr-only">裝備</h1>
            <PageSkeleton />
          </>
        }
      >
        <ItemList searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function ItemList({ searchParams }: Pick<PageProps<"/items">, "searchParams">) {
  const { service, resolution, status, versionQuery } = await loadCatalog(searchParams);
  if (!resolution.version)
    return (
      <>
        <h1 className="sr-only">裝備</h1>
        <div className="mt-6">
          <CatalogEmptyState />
        </div>
      </>
    );
  // 只載入峽谷商店裝備；Wiki 一致性檢查也只比對這些。
  const items = riftShopItems(service.items(resolution.version));
  const wiki = consistentWikiItems(items);
  return (
    <div className="space-y-3">
      {/* 比照英雄列表頁（使用者 2026-11-05）：標題只給螢幕閱讀器；篩選列為件數＋分類篩選，右邊版本切換＋搜尋。 */}
      <h1 className="sr-only">裝備</h1>
      <CatalogStatusNotices status={status} resolution={resolution} />
      <ItemBrowser
        items={items}
        versionQuery={versionQuery}
        version={
          <CatalogVersionSwitch
            status={status}
            resolution={resolution}
            basePath="/items"
            align="right"
          />
        }
        wiki={wiki?.byId ?? {}}
        wikiDate={wiki?.meta.lastModified?.slice(0, 10) ?? null}
      />
    </div>
  );
}
