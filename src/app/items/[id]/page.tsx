import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CatalogEmptyState, CatalogStatusBar } from "@/features/catalog/catalog-status-bar";
import { GameImage } from "@/features/catalog/game-image";
import { loadCatalog } from "@/features/catalog/load";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { itemImageUrl } from "@/lib/catalog/images";
import { formatItemStat, ITEM_STAT_LABELS, ITEM_TAG_LABELS } from "@/lib/catalog/labels";
import type { Item } from "@/lib/domain/catalog";

export default function ItemPage(props: PageProps<"/items/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <p className="text-sm text-muted">載入中…</p>
        </PageShell>
      }
    >
      <ItemDetail {...props} />
    </Suspense>
  );
}

async function ItemDetail({ params, searchParams }: PageProps<"/items/[id]">) {
  const { id } = await params;
  const { service, resolution, status, versionQuery } = await loadCatalog(searchParams);
  if (!resolution.version) {
    return (
      <PageShell>
        <CatalogEmptyState />
      </PageShell>
    );
  }
  const version = resolution.version;
  const item = service.item(id, version);
  if (!item) notFound();
  const lookup = (ids: string[]) =>
    ids.map((i) => service.item(i, version)).filter((x): x is Item => x !== null);
  const from = lookup(item.from);
  const into = lookup(item.into);

  return (
    <PageShell
      right={
        <Panel label="價格" id="gold-heading">
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm tabular-nums">
            <dt className="text-muted">總價</dt>
            <dd className="text-right text-accent">{item.gold.total}</dd>
            <dt className="text-muted">合成費用</dt>
            <dd className="text-right">{item.gold.base}</dd>
            <dt className="text-muted">賣出</dt>
            <dd className="text-right">{item.gold.sell}</dd>
          </dl>
        </Panel>
      }
    >
      <Link href={`/items${versionQuery}`} className="text-sm text-muted hover:text-foreground">
        ← 裝備列表
      </Link>
      <header className="mt-4 flex items-center gap-4">
        <GameImage
          src={itemImageUrl(item.version, item.image)}
          alt=""
          label={item.name}
          size={64}
        />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{item.name}</h1>
          <p className="text-muted">{item.plaintext}</p>
          <p className="mt-1 text-sm">{item.tags.map((t) => ITEM_TAG_LABELS[t] ?? t).join("・")}</p>
        </div>
      </header>
      <div className="mt-4">
        <CatalogStatusBar status={status} resolution={resolution} basePath={`/items/${item.id}`} />
      </div>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <Panel label="屬性" id="item-stats-heading">
          {Object.keys(item.stats).length === 0 ? (
            <p className="text-sm text-muted">無資料</p>
          ) : (
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
              {Object.entries(item.stats).map(([k, val]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{ITEM_STAT_LABELS[k] ?? k}</dt>
                  <dd className="text-right tabular-nums">{formatItemStat(k, val)}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>
        <Panel label="說明" id="item-desc-heading">
          <p className="whitespace-pre-line text-sm text-muted">{item.description || "無資料"}</p>
        </Panel>
      </div>
      <section aria-labelledby="recipe-heading" className="mt-6">
        <h2 id="recipe-heading" className="mb-2 text-sm text-muted">
          合成路線
        </h2>
        <div className="grid gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2">
          <RecipeList title="由以下合成" items={from} versionQuery={versionQuery} />
          <RecipeList title="可合成" items={into} versionQuery={versionQuery} />
        </div>
      </section>
    </PageShell>
  );
}

function RecipeList({
  title,
  items,
  versionQuery,
}: {
  title: string;
  items: Item[];
  versionQuery: string;
}) {
  return (
    <div>
      <h3 className="mb-2 text-xs text-muted">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted">無</p>
      ) : (
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.id}>
              <Link
                href={`/items/${i.id}${versionQuery}`}
                className="flex items-center gap-2 text-sm hover:underline"
              >
                <GameImage src={itemImageUrl(i.version, i.image)} alt="" label={i.name} size={28} />
                {i.name}
                <span className="ml-auto tabular-nums text-accent">{i.gold.total}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
