import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CatalogEmptyState, CatalogStatusBar } from "@/features/catalog/catalog-status-bar";
import { ChampionChanges } from "@/features/catalog/champion-changes";
import { ChampionProStats } from "@/features/stats/champion-pro-stats";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { getStatsService } from "@/server/services/stats/stats-service";
import { GameImage } from "@/features/catalog/game-image";
import { loadCatalog } from "@/features/catalog/load";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { championImageUrl, passiveImageUrl, spellImageUrl } from "@/lib/catalog/images";
import { CHAMPION_STAT_LABELS, CHAMPION_TAG_LABELS } from "@/lib/catalog/labels";

export default function ChampionPage(props: PageProps<"/champions/[slug]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <p className="text-sm text-muted">載入中…</p>
        </PageShell>
      }
    >
      <ChampionDetail {...props} />
    </Suspense>
  );
}

async function ChampionDetail({ params, searchParams }: PageProps<"/champions/[slug]">) {
  const { slug } = await params;
  const { service, resolution, status, versionQuery } = await loadCatalog(searchParams);
  if (!resolution.version) {
    return (
      <PageShell>
        <CatalogEmptyState />
      </PageShell>
    );
  }
  const sp = await searchParams;
  const comp =
    typeof sp.comp === "string" && SUPPORTED_COMPETITIONS.some((c) => c.id === sp.comp)
      ? sp.comp
      : null;
  const champion = service.champion(slug, resolution.version);
  if (!champion) notFound();
  const v = champion.version;

  return (
    <PageShell
      right={
        <Panel label="基礎數值" id="stats-heading">
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
            {CHAMPION_STAT_LABELS.filter(([k]) => k in champion.stats).map(([key, label]) => (
              <div key={key} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="text-right tabular-nums">{champion.stats[key]}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      }
    >
      <Link href={`/champions${versionQuery}`} className="text-sm text-muted hover:text-foreground">
        ← 英雄列表
      </Link>
      <header className="mt-4 flex items-center gap-4">
        <GameImage
          src={championImageUrl(v, champion.image)}
          alt=""
          label={champion.name}
          size={80}
        />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{champion.name}</h1>
          <p className="text-muted">
            {champion.title} · <span lang="en">{champion.slug}</span>
          </p>
          <p className="mt-1 text-sm">
            {champion.tags.map((t) => CHAMPION_TAG_LABELS[t] ?? t).join("・")}
          </p>
        </div>
      </header>
      <div className="mt-4">
        <CatalogStatusBar
          status={status}
          resolution={resolution}
          basePath={`/champions/${champion.slug}`}
        />
      </div>
      <section aria-labelledby="abilities-heading" className="mt-6">
        <h2 id="abilities-heading" className="mb-2 text-sm text-muted">
          技能
        </h2>
        <ol className="space-y-3">
          {champion.abilities.map((a) => (
            <li key={a.key} className="flex gap-3 rounded-lg border border-border bg-surface p-4">
              <GameImage
                src={a.key === "P" ? passiveImageUrl(v, a.image) : spellImageUrl(v, a.image)}
                alt=""
                label={a.key}
                size={40}
              />
              <div className="min-w-0">
                <p className="font-medium">
                  <span className="mr-2 inline-block w-5 text-center text-accent">{a.key}</span>
                  {a.name}
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-muted">{a.description}</p>
                {(a.cooldown || a.cost) && (
                  <p className="mt-1 text-xs text-muted tabular-nums">
                    {a.cooldown && <>冷卻 {a.cooldown} 秒</>}
                    {a.cooldown && a.cost && " · "}
                    {a.cost && <>消耗 {a.cost}</>}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>
      <ChampionProStats
        championId={champion.id}
        slug={champion.slug}
        comp={comp}
        result={getStatsService().championStats({ competitionIds: comp ? [comp] : undefined })}
        versionQuery={versionQuery ? { version: v } : {}}
      />
      <ChampionChanges version={v} changes={service.championChanges(champion.slug, v)} />
    </PageShell>
  );
}
