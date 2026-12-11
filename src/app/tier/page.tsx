import type { Metadata } from "next";
import { OlderRange } from "@/features/catalog/stats-source-tabs";
import { olderRangeLabel } from "@/server/services/soloq/soloq-range";
import { getSoloqStatsService } from "@/server/services/soloq/soloq-stats";
import { PeriodTabs } from "@/features/common/period-tabs";
import { PageSkeleton } from "@/features/common/page-skeleton";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CatalogEmptyState } from "@/features/catalog/catalog-status-bar";
import { FilterMenu } from "@/features/common/filter-menu";
import { ChartColumn, Hand, CalendarRange, Tag, Gamepad2, User } from "@/features/common/icons";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { CompetitionTabs } from "@/features/stats/competition-tabs";
import { YearTabs } from "@/features/stats/year-tabs";
import { AutoTierBoard, type BoardChampion } from "@/features/tier/auto-tier-board";
import { AutoTierCopyButton } from "@/features/tier/auto-tier-copy-button";
import { TierEditor } from "@/features/tier/tier-editor";
import { competitionLabel, resolveCompetitionFilter } from "@/lib/config/competitions";
import { resolveYear } from "@/lib/stats/years";
import {
  SOLOQ_WINDOW_LABELS,
  SOLOQ_WINDOW_LABELS_EN,
  SOLOQ_WINDOWS,
  type SoloqWindow,
} from "@/server/services/soloq/soloq-crawl";
import { getStatsService } from "@/server/services/stats/stats-service";
import { autoTiers } from "@/server/services/tier/auto-tier-service";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { getTierService } from "@/server/services/tier/tier-service";

// 分頁名稱用英文（UI_DESIGN 第 36 條，使用者 2026-11-06）：Auto＝依數據自動分級、Custom＝自己手排。
const VIEWS = { system: "Auto", custom: "Custom" } as const;
/** 分頁圖示（UI_DESIGN 原則 12：圖示優先、名稱懸停才出現）：系統＝數據分級、自訂＝自己手排。 */
const VIEW_ICONS = { system: ChartColumn, custom: Hand } as const;

export const metadata: Metadata = { title: "Tier 表 · Wardlight" };

export default function TierPage({ searchParams }: PageProps<"/tier">) {
  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">
      <main id="main">
        <h1 className="sr-only">Tier 表</h1>
        <Suspense fallback={<PageSkeleton />}>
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
  // 分頁（ADR-052）：系統＝依職業賽數據自動分級；自訂＝自己排的 Tier 表。帶 list 參數時一律是自訂。
  const view = sp.view === "custom" || typeof sp.list === "string" ? "custom" : "system";
  const tabs = (
    <nav aria-label="Tier 類型" className="flex gap-1">
      {(Object.keys(VIEWS) as Array<keyof typeof VIEWS>).map((v) => (
        <Link
          key={v}
          href={v === "system" ? "/tier" : "/tier?view=custom"}
          aria-current={view === v ? "page" : undefined}
          aria-label={VIEWS[v]}
          className={`inline-flex h-8 items-center rounded-full px-2.5 text-sm ${view === v ? "glow-on text-foreground" : "text-muted hover-glow hover:text-foreground"}`}
        >
          {(() => {
            const Icon = VIEW_ICONS[v];
            return <Icon size={16} aria-hidden="true" />;
          })()}
          <span aria-hidden="true" className="tip-label">
            <span>{VIEWS[v]}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
  if (view === "system") {
    return <SystemTier sp={sp} version={version} tabs={tabs} />;
  }

  const tiers = getTierService();
  let lists = tiers.list();
  if (lists.length === 0) {
    tiers.create("我的 Tier 表");
    lists = tiers.list();
  }
  const requested = typeof sp.list === "string" ? sp.list : null;
  const current = (requested && tiers.get(requested)) || tiers.get(lists[0].id)!;
  if (requested && current.id !== requested) redirect(`/tier?view=custom&list=${current.id}`);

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
      {/* 分頁與工具列同一排；資料模式改成工具列右側小字，仍一直可見（AGENTS 第 4 條）。 */}
      <TierEditor
        key={current.id}
        initial={current}
        lists={lists}
        champions={champions}
        tabs={tabs}
        meta={`Manual · v${version}${
          current.filters.version && current.filters.version !== version
            ? `（建立於 ${current.filters.version}）`
            : ""
        }`}
      />
    </div>
  );
}

function PageShellless({ children }: { children: React.ReactNode }) {
  return <div className="mt-6">{children}</div>;
}

/**
 * 系統分頁（ADR-052）：資料來源分「比賽」（職業賽，依賽事、年份、版本篩選）與「積分」（單排，依時間範圍），
 * 自動分級；顯示樣本局數，說明以三角驚嘆號圖示懸停顯示。
 */
function SystemTier({
  sp,
  version,
  tabs,
}: {
  sp: Record<string, string | string[] | undefined>;
  version: string;
  /** Auto／Custom 分頁：與篩選列併成同一排（使用者 2026-11-06）。 */
  tabs: React.ReactNode;
}) {
  const source = sp.src === "soloq" ? "soloq" : "pro";
  const champions = new Map<string, BoardChampion>(
    getCatalogService()
      .champions(version)
      .map((c) => [
        c.id,
        { id: c.id, slug: c.slug, name: c.name, image: c.image, version: c.version },
      ]),
  );
  // 來源切換：比賽＝職業賽、積分＝單排（圖示為主，名稱懸停時展開；英文標籤，使用者 2026-11-06）。
  const sourceTabs = (
    <ul className="flex gap-1" aria-label="資料來源">
      {(
        [
          ["pro", "Pro", <Gamepad2 key="pro" size={15} aria-hidden="true" />],
          ["soloq", "Solo Queue", <User key="soloq" size={15} aria-hidden="true" />],
        ] as const
      ).map(([k, label, icon]) => (
        <li key={k}>
          <Tip label={label}>
            <Link
              href={k === "pro" ? "/tier" : "/tier?view=system&src=soloq"}
              aria-current={source === k ? "page" : undefined}
              aria-label={label}
              className={`inline-flex h-8 items-center rounded-full px-3 ${source === k ? "glow-on" : "text-muted hover:text-foreground"}`}
            >
              {icon}
            </Link>
          </Tip>
        </li>
      ))}
    </ul>
  );

  let result;
  let scope: string;
  /** 左：決定看什麼（賽區）；右：範圍細調（年份、版本、時間範圍）。 */
  let filters: React.ReactNode = null;
  let refine: React.ReactNode;
  let copy: React.ReactNode;
  if (source === "soloq") {
    const win: SoloqWindow = SOLOQ_WINDOWS.includes(sp.win as SoloqWindow)
      ? (sp.win as SoloqWindow)
      : "7d";
    result = autoTiers({ kind: "soloq", window: win });
    scope = `單排（KR）· ${SOLOQ_WINDOW_LABELS[win]}`;
    const olderRange = olderRangeLabel(getSoloqStatsService().range(win));
    refine = (
      <>
        <PeriodTabs
          icon={<CalendarRange size={14} aria-hidden="true" />}
          items={SOLOQ_WINDOWS.map((w) => ({
            key: w,
            label: SOLOQ_WINDOW_LABELS_EN[w],
            href: `/tier?view=system&src=soloq&win=${w}`,
            active: w === win,
          }))}
        />
        {olderRange && <OlderRange range={olderRange} />}
      </>
    );
    copy = (
      <AutoTierCopyButton source="soloq" window={win} name={`系統 Tier · ${scope}`.slice(0, 40)} />
    );
  } else {
    const stats = getStatsService();
    const filter = resolveCompetitionFilter(sp.comp);
    const years = stats.years();
    const year = resolveYear(sp.year, years, new Date());
    const defaultYear = resolveYear(undefined, years, new Date());
    const patches = stats.patches({ competitionIds: filter.ids, year });
    const patch = typeof sp.patch === "string" && patches.includes(sp.patch) ? sp.patch : null;
    result = autoTiers({ kind: "pro", filter: { competitionIds: filter.ids, year, patch } });
    const base: Record<string, string> = { view: "system" };
    if (filter.key) base.comp = filter.key;
    if (year !== null && year !== defaultYear) base.year = String(year);
    const patchHref = (p: string | null) => {
      const q = new URLSearchParams(base);
      if (p) q.set("patch", p);
      return `/tier?${q}`;
    };
    scope = [filter.key ? competitionLabel(filter.key) : "主賽區", year, patch && `版本 ${patch}`]
      .filter(Boolean)
      .join(" · ");
    filters = (
      <CompetitionTabs
        basePath="/tier"
        current={filter.key}
        extra={{ view: "system", ...(base.year ? { year: base.year } : {}) }}
      />
    );
    refine = (
      <>
        <YearTabs
          basePath="/tier"
          years={years}
          current={year}
          defaultYear={defaultYear}
          extra={{ view: "system", ...(filter.key ? { comp: filter.key } : {}) }}
        />
        <FilterMenu
          label="Patch"
          icon={<Tag size={14} aria-hidden="true" />}
          items={[null, ...patches].map((p) => ({
            key: p ?? "all",
            label: p ?? "All Patches",
            href: patchHref(p),
            active: patch === p,
          }))}
        />
      </>
    );
    copy = (
      <AutoTierCopyButton
        source="pro"
        competitionIds={filter.ids ?? []}
        year={year}
        patch={patch}
        name={`系統 Tier · ${scope}`.slice(0, 40)}
      />
    );
  }
  const mode =
    source === "soloq" ? "單排積分（Riot API 爬取的高分段對局）" : "歷史（本機匯入的職業賽）";
  // 樣本少才算「可能不準」，其他時候只是說明（UI_DESIGN 第 19 條）。
  const SampleTip = result.games < 30 ? NoteTip : InfoTip;
  return (
    <div className="mt-4 space-y-4">
      {/*
       * 整排一列（使用者 2026-11-06）：左邊是決定看什麼的切換（Auto／Custom｜來源｜賽區），組間細線分隔；
       * 右邊是範圍細調（年份、版本或時間範圍）、複製（針對篩選結果的動作，緊接篩選）與備註（一列最後，與其他頁一致）。樣本數收進備註的浮出說明第一行（UI_DESIGN 原則 19）。
       */}
      <div className="flex flex-wrap items-center gap-3">
        {tabs}
        <span aria-hidden="true" className="h-4 v-rule" />
        {sourceTabs}
        {filters && (
          <>
            <span aria-hidden="true" className="h-4 v-rule" />
            {filters}
          </>
        )}
        <span className="ml-auto flex items-center gap-3">
          {refine}
          {copy}
          <SampleTip
            align="right"
            label={`樣本 ${result.games} 局${result.games < 30 ? "（樣本少，分級僅供參考）" : ""}\n資料模式：${mode} · ${scope} · 同一路線內以 BP%（60%）與調整後勝率（40%）的百分位分級（ADR-052）`}
          />
        </span>
      </div>
      {result.games === 0 ? (
        <p className="rounded-xl bg-surface p-6 text-sm text-muted">這個範圍沒有對局資料。</p>
      ) : (
        <AutoTierBoard result={result} champions={champions} />
      )}
    </div>
  );
}
