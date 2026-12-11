import Link from "next/link";
import { ItemChanges } from "@/features/catalog/item-changes";
import { TierBadge } from "@/features/catalog/champion-insights-view";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { ordinal } from "@/lib/format";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  CatalogEmptyState,
  CatalogStatusNotices,
  CatalogVersionSwitch,
} from "@/features/catalog/catalog-status-bar";
import { GameImage } from "@/features/catalog/game-image";
import { LitImage } from "@/features/catalog/lit-image";
import { ItemHover } from "@/features/catalog/item-icon";
import { ItemTextView } from "@/features/catalog/item-text-view";
import {
  CostAnalysis,
  type PeerEfficiency,
  DurationChart,
  ItemCardList,
  RecipeTreeView,
  RoleShare,
  StatRadar,
} from "@/features/catalog/item-detail-view";
import { goldValue, recipeTree, similarItems, statPrices } from "@/lib/catalog/item-detail";
import {
  BuyerGrid,
  SlotAlternatives,
  TogetherList,
  UsageTiles,
} from "@/features/catalog/item-usage-view";
import { loadCatalog } from "@/features/catalog/load";
import { StatsSourceTabs } from "@/features/catalog/stats-source-tabs";
import { Info, ITEM_CATEGORY_ICONS, Users } from "@/features/common/icons";
import { GoldStackIcon, SellCoinsIcon } from "@/features/common/currency-icons";
import { InfoTip, SubTip, Tip } from "@/features/common/tip";
import { PageShell } from "@/features/shell/page-shell";
import { CompetitionTabs } from "@/features/stats/competition-tabs";
import { YearTabs } from "@/features/stats/year-tabs";
import { isDefaultYear, resolveYear } from "@/lib/stats/years";
import { itemImageUrl } from "@/lib/catalog/images";
import {
  inCategory,
  isRiftItem,
  ITEM_CATEGORIES,
  ITEM_TIER_LABELS,
  itemTier,
  riftShopMaps,
  ITEM_TIER_TONE,
  ITEM_STAT_EN,
} from "@/lib/catalog/item-groups";
import { parseItemText } from "@/lib/catalog/item-text";
import { competitionLabel, resolveCompetitionFilter } from "@/lib/config/competitions";
import type { Item } from "@/lib/domain/catalog";
import { itemTierRank, itemUsage } from "@/lib/stats/item-usage";
import { consistentWikiItems } from "@/server/services/catalog/wiki-items";
import {
  SOLOQ_WINDOW_LABELS,
  SOLOQ_WINDOW_LABELS_EN,
  SOLOQ_WINDOWS,
  type SoloqWindow,
} from "@/server/services/soloq/soloq-crawl";
import { olderRangeLabel } from "@/server/services/soloq/soloq-range";
import { getSoloqStatsService } from "@/server/services/soloq/soloq-stats";
import { getStatsService } from "@/server/services/stats/stats-service";

export default function ItemPage(props: PageProps<"/items/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <ItemDetail {...props} />
    </Suspense>
  );
}

/**
 * 裝備詳細頁（參考 LoL Wiki 裝備頁與 ko.lol 裝備頁）：標題卡（屬性、合成）＋使用統計四格、
 * 效果說明、誰在購買、同順位其他選擇、常一起出的裝備。數據可切換職業賽／單排。
 */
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
  const allItems = service.items(version);
  const itemCatalog = new Map(allItems.map((i) => [i.id, i]));
  const lookup = (ids: string[]) =>
    ids.map((i) => itemCatalog.get(i)).filter((x): x is Item => !!x);
  const wiki = consistentWikiItems([item]);
  const from = lookup(item.from);
  // 「可合成」只列峽谷商店裝備（排除 ARAM 等其他模式的物品）。
  const maps = riftShopMaps(allItems);
  const into = lookup(item.into).filter((i) => isRiftItem(i, maps));
  /** 標頭「Builds Into」最多顯示幾個圖示，其餘收成 +N。 */
  const INTO_SHOWN = 6;
  const text = parseItemText(item.description);
  // 合成樹、性價比（每點價格由峽谷商店的單一屬性基礎裝備推算）、類似裝備。
  const shopItems = allItems.filter((i) => isRiftItem(i, maps));
  const prices = statPrices(shopItems);
  const tree = recipeTree(item, itemCatalog);
  const value = goldValue(item, prices);
  const similar = similarItems(item, shopItems);
  // 性價比比較只放價格相近（±50%）的同類裝備：輔助任務升級品只賣 400 金，比值會失真。
  const peers = [
    item,
    ...similarItems(item, shopItems, 16)
      .filter((i) => Math.abs(i.gold.total - item.gold.total) <= item.gold.total * 0.5)
      .slice(0, 7),
  ]
    .map((i) => ({ item: i, efficiency: goldValue(i, prices).efficiency }))
    .filter((p): p is PeerEfficiency => p.efficiency !== null)
    .sort((a, b) => b.efficiency - a.efficiency);

  const sp = await searchParams;
  const filter = resolveCompetitionFilter(sp.comp);
  // 職業賽數據預設今年，可切換年份（?year=，ADR-031）。
  const statYears = getStatsService().years();
  const year = resolveYear(sp.year, statYears, new Date());
  const defaultYear = resolveYear(undefined, statYears, new Date());
  const source = sp.src === "soloq" ? "soloq" : "pro";
  const win: SoloqWindow = SOLOQ_WINDOWS.includes(sp.win as SoloqWindow)
    ? (sp.win as SoloqWindow)
    : "yesterday";
  const rows =
    source === "soloq"
      ? getSoloqStatsService().itemRows(win)
      : getStatsService().itemRows({ competitionIds: filter.ids, year });
  const isCompleted = (itemId: string) => {
    const i = itemCatalog.get(itemId);
    if (!i) return false;
    const t = itemTier(i);
    return t === "legendary" || (t === "boots" && i.from.length > 0);
  };
  const usage = itemUsage(item.id, rows, isCompleted);
  // 同等級裝備（例如都是傳說）裡的 Tier 與名次（使用者 2026-11-12：比照英雄頁）。
  const myTier = itemTier(item);
  const tierInfo = itemTierRank(item.id, rows, (id) => {
    const i = itemCatalog.get(id);
    return !!i && itemTier(i) === myTier;
  });
  const champions = new Map(service.champions(version).map((c) => [c.id, c]));
  const tabExtra: Record<string, string> = {
    ...(versionQuery ? { version } : {}),
    ...(year !== null && !isDefaultYear(year, statYears, new Date()) ? { year: String(year) } : {}),
  };
  const categories = ITEM_CATEGORIES.filter((c) => inCategory(item, c.key));

  return (
    <PageShell>
      {/* 返回連結在左；目前範圍與資料來源、賽事切換一起放在同一列最右邊（與下方卡片右緣切齊）。 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/items${versionQuery}`}
          className="flex h-9 w-fit items-center text-sm text-muted hover:text-foreground"
        >
          ← Items
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {/* 比照英雄頁（使用者 2026-11-05）：範圍說明只給螢幕閱讀器，篩選列無底色、組間細分隔線，人次灰字放最後。 */}
          <h2 className="sr-only">
            {source === "soloq"
              ? `單排（KR）· ${SOLOQ_WINDOW_LABELS[win]}`
              : `職業賽 · ${year ?? ""} ${competitionLabel(filter.key)}`}
            ，{usage.total} 人次
          </h2>
          <StatsSourceTabs
            basePath={`/items/${item.id}`}
            source={source}
            window={win}
            windows={SOLOQ_WINDOWS.map((k) => ({ key: k, label: SOLOQ_WINDOW_LABELS_EN[k] }))}
            olderRange={
              source === "soloq" ? olderRangeLabel(getSoloqStatsService().range(win)) : null
            }
            extra={tabExtra}
          />
          {source === "pro" && (
            <>
              <span aria-hidden="true" className="h-4 v-rule" />
              <CompetitionTabs
                basePath={`/items/${item.id}`}
                current={filter.key}
                extra={tabExtra}
              />
              <span aria-hidden="true" className="h-4 v-rule" />
            </>
          )}
          {source === "pro" && (
            <YearTabs
              plain
              basePath={`/items/${item.id}`}
              years={statYears}
              current={year}
              defaultYear={defaultYear}
              extra={{ ...tabExtra, ...(filter.key ? { comp: filter.key } : {}) }}
            />
          )}
          {/* 樣本數改成圖示＋數字（使用者 2026-11-12），說明浮出、不推動旁邊按鈕。 */}
          <Tip label={`樣本：${usage.total} 人次（每位選手出場一次算一次）`} mode="float">
            <span className="inline-flex items-center gap-1 text-xs text-muted tabular-nums">
              <Users size={13} aria-hidden="true" />
              {usage.total}
            </span>
          </Tip>
          {/* 遊戲資料版本（技能、數值的版本），和上面的數據範圍分開，放在列尾。 */}
          {status.patches.length > 1 && (
            <>
              <span aria-hidden="true" className="h-4 v-rule" />
              <CatalogVersionSwitch
                plain
                align="right"
                status={status}
                resolution={resolution}
                basePath={`/items/${item.id}`}
              />
            </>
          )}
        </div>
      </div>
      <header className="mt-4 grid items-stretch gap-x-8 gap-y-5 rounded-2xl bg-surface p-6 min-[768px]:grid-cols-[minmax(0,1fr)_minmax(0,15rem)] min-[1280px]:grid-cols-[minmax(0,1fr)_15rem_minmax(0,19rem)] min-[1400px]:grid-cols-[auto_minmax(0,1fr)_minmax(0,19rem)] min-[1400px]:gap-x-6">
        {/* 裝備資訊：左為名稱、價格、屬性、合成材料（緊接著排，不留空白），右為屬性占比六角圖板塊（與左側等高）。 */}
        <div className="flex min-w-0 items-stretch gap-8 min-[1400px]:max-w-[44rem]">
          <div className="flex min-w-0 flex-col justify-center gap-4">
            <div className="flex items-start gap-5">
              {/* 物品圖片發光並緩慢呼吸，圖片本身有立體光感（LitImage＋portrait-glow，與英雄頭像相同，使用者 2026-11-06）。 */}
              <LitImage
                src={itemImageUrl(item.version, item.image)}
                label={item.name}
                size={80}
                className="portrait-glow"
              />
              {/* 文字區與 80px 圖片等高、上下切齊；沒有說明時兩行置中，不讓名稱沉到底（使用者 2026-11-12）。 */}
              <div
                className={`flex h-20 min-w-0 flex-col ${item.plaintext || categories.length > 0 ? "justify-between" : "justify-center gap-2"}`}
              >
                <p className="flex flex-wrap items-center gap-2 text-sm leading-5 text-muted">
                  <span className={ITEM_TIER_TONE[myTier]}>{ITEM_TIER_LABELS[myTier]}</span>
                  <TierBadge
                    tier={tierInfo}
                    tip={
                      tierInfo
                        ? `Tier 分數：調整後勝率與出裝率在同等級裝備的百分位平均（${tierInfo.of} 件，至少 10 場）`
                        : undefined
                    }
                  />
                </p>
                <h1 className="text-3xl leading-none font-bold tracking-tight">{item.name}</h1>
                {/* 第三行：說明＋類型圖示（使用者 2026-11-12：ICON 改在副標右邊）；兩者都沒有才是兩行置中。 */}
                {(item.plaintext || categories.length > 0) && (
                  <p className="flex min-w-0 items-center gap-2 text-xs leading-4 text-muted">
                    {item.plaintext && <span className="min-w-0 truncate">{item.plaintext}</span>}
                    {categories.length > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1.5">
                        {categories.map((c) => {
                          const Icon = ITEM_CATEGORY_ICONS[c.key];
                          return (
                            <Tip key={c.key} label={c.label} mode="float" focusable>
                              <Icon size={13} />
                            </Tip>
                          );
                        })}
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>
            {/* 價格（原本的右欄併入，2026-11-03）：總價、合成費用、賣出，名稱懸停才出現。 */}
            <p className="flex flex-wrap items-center gap-4 text-sm tabular-nums">
              <Tip label="總價" mode="float" focusable>
                <span className="inline-flex items-center gap-1 text-base font-semibold text-accent">
                  <GoldStackIcon size={16} />
                  {item.gold.total.toLocaleString()}
                </span>
              </Tip>
              {item.gold.base > 0 && item.gold.base !== item.gold.total && (
                <Tip label="合成費用（材料之外還要付的金幣）" mode="float" focusable>
                  <span className="inline-flex items-center gap-1 text-muted">
                    <GoldStackIcon size={12} className="opacity-70" />+{item.gold.base}
                  </span>
                </Tip>
              )}
              <Tip label="賣出價格" mode="float" focusable>
                <span className="inline-flex items-center gap-1 text-loss">
                  <SellCoinsIcon size={14} />
                  {item.gold.sell}
                </span>
              </Tip>
            </p>
            {text.stats.length > 0 && (
              // 屬性不用氣泡（使用者 2026-11-05）：依序由下往上浮現，數字出現時亮一下（stat-pop）。
              // 項目之間細的直線分隔（使用者 2026-11-05：拿掉氣泡後有點散）。
              <ul className="flex flex-wrap items-center gap-y-1.5 divide-v-rule">
                {text.stats.map((line, i) => {
                  const m = line.match(/^([+-]?\d+(?:\.\d+)?%?)\s*(.*)$/);
                  return (
                    <li
                      key={line}
                      className="stat-pop px-4 text-sm text-foreground/85 first:pl-0"
                      style={{ ["--i" as string]: i }}
                    >
                      {m ? (
                        <>
                          <span className="stat-pop-num text-base font-semibold text-win tabular-nums">
                            +{m[1].replace(/^\+/, "")}
                          </span>{" "}
                          {ITEM_STAT_EN[m[2].trim()] ? (
                            <Tip label={m[2]} mode="float">
                              {ITEM_STAT_EN[m[2].trim()]}
                            </Tip>
                          ) : (
                            m[2]
                          )}
                        </>
                      ) : (
                        line
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-muted">
              {from.length > 0 && (
                <span className="inline-flex items-center gap-2">
                  <Tip label="合成材料" mode="float">
                    Recipe
                  </Tip>
                  {from.map((f, i) => (
                    <Link
                      key={`${f.id}-${i}`}
                      href={`/items/${f.id}${versionQuery}`}
                      className="motion-lift block"
                    >
                      <ItemHover id={f.id} version={f.version}>
                        <GameImage
                          src={itemImageUrl(f.version, f.image)}
                          alt=""
                          label={f.name}
                          size={28}
                        />
                      </ItemHover>
                    </Link>
                  ))}
                  {item.gold.base > 0 && (
                    <span className="text-accent tabular-nums">+{item.gold.base}</span>
                  )}
                </span>
              )}
              {into.length > 0 && (
                // 只列前 6 個，其餘收成 +N（懸停列名稱、點了捲到下方完整清單）；標籤不換行（使用者 2026-11-12：長劍可合成 20 多件，跑版）。
                <span className="inline-flex flex-wrap items-center gap-2">
                  <Tip label="可合成" mode="float">
                    <span className="whitespace-nowrap">Builds Into</span>
                  </Tip>
                  {into.slice(0, INTO_SHOWN).map((t) => (
                    <Link
                      key={t.id}
                      href={`/items/${t.id}${versionQuery}`}
                      className="motion-lift block"
                    >
                      <ItemHover id={t.id} version={t.version}>
                        <GameImage
                          src={itemImageUrl(t.version, t.image)}
                          alt=""
                          label={t.name}
                          size={28}
                        />
                      </ItemHover>
                    </Link>
                  ))}
                  {into.length > INTO_SHOWN && (
                    <Tip
                      label={into
                        .slice(INTO_SHOWN)
                        .map((t) => t.name)
                        .join("、")}
                      mode="float"
                      focusable
                    >
                      <a
                        href="#into-heading"
                        className="rounded-md bg-surface-raised px-2 py-1 text-xs text-muted tabular-nums hover:text-foreground"
                      >
                        +{into.length - INTO_SHOWN}
                      </a>
                    </Tip>
                  )}
                </span>
              )}
            </div>
          </div>
          {/* w-44 → w-56、左內距 2rem：六角圖往右，外推的左側標籤留在欄內，小標後的細線也有空間（使用者 2026-11-12：整體可以靠右）。 */}
          <div className="hidden w-56 shrink-0 flex-col p-3.5 pl-8 sm:flex">
            <StatRadar value={value} />
          </div>
        </div>
        {/* 中間：購買位置、時長勝率（1400px 以上並排、吃掉剩餘寬度，各自一個板塊、標題同一列，整張卡各欄等高、板塊撐滿）；右側：6 項使用統計。 */}
        <div className="flex min-w-0 flex-col gap-4 min-[1400px]:grid min-[1400px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] min-[1400px]:gap-4">
          <div className="p-3.5">
            <RoleShare usage={usage} />
          </div>
          <div className="flex flex-col p-3.5">
            <DurationChart usage={usage} />
          </div>
        </div>
        <div className="min-w-0 pb-3.5 min-[768px]:col-span-2 min-[1280px]:col-span-1">
          {/* 標題＋副標（使用者 2026-11-12：也需要一個副標）；下方留 14px 與上方對稱（最下方保有一點空間）。 */}
          <p className="section-label mb-2 min-h-9 flex items-center gap-1.5 px-2.5 pt-3.5 text-sm text-muted">
            Usage<span className="section-sub">使用統計</span>
          </p>
          <UsageTiles usage={usage} />
        </div>
      </header>

      {/* 版本切換移到頁首篩選列（比照英雄頁）；這裡只留同步失敗／版本退回的提示。 */}
      <div className="mt-2 empty:hidden">
        <CatalogStatusNotices status={status} resolution={resolution} />
      </div>

      {text.effects.length > 0 && (
        // 圖示放在框內左上，文字「效果」懸停才出現（UI_DESIGN 原則 12）；標題保留給螢幕閱讀器。
        <section
          aria-labelledby="item-desc-heading"
          className="motion-rise mt-6 flex items-start gap-3 rounded-xl bg-surface p-4"
        >
          <h2 id="item-desc-heading" className="sr-only">
            效果
          </h2>
          {/* 高度等於一行文字（text-sm leading-relaxed），圖示與第一行垂直置中。 */}
          <Tip label="效果" mode="float" className="h-[1.4rem] shrink-0">
            <Info size={16} aria-hidden="true" className="text-muted" />
          </Tip>
          <ItemTextView
            description={item.description}
            showStats={false}
            wiki={wiki?.byId[item.id]}
            wikiDate={wiki?.meta.lastModified?.slice(0, 10) ?? null}
            className="min-w-0 flex-1 text-sm"
          />
        </section>
      )}

      {/* 左欄（窄）：合成樹＋可合成；右欄：性價比＋類似裝備。左欄最後一張卡片拉長到與右欄等高。 */}
      <div
        className={`mt-6 grid gap-6 ${tree.children.length > 0 || into.length > 0 ? "lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]" : ""}`}
      >
        <div className="flex flex-col gap-6 empty:hidden [&>section:last-child]:flex-1">
          {tree.children.length > 0 && (
            <section aria-labelledby="recipe-heading" className="flex flex-col">
              <h2
                id="recipe-heading"
                className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
              >
                Builds From<span className="section-sub">合成樹</span>
              </h2>
              <div className="flex-1 rounded-2xl bg-surface p-5">
                <RecipeTreeView node={tree} versionQuery={versionQuery} />
              </div>
            </section>
          )}
          {into.length > 0 && (
            <section aria-labelledby="into-heading" className="flex flex-col">
              <h2
                id="into-heading"
                className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
              >
                Builds Into<span className="section-sub">可合成</span>
              </h2>
              <div className="flex-1 rounded-2xl bg-surface p-5">
                <ItemCardList items={into} versionQuery={versionQuery} />
              </div>
            </section>
          )}
        </div>
        <div className="space-y-6">
          <section aria-labelledby="cost-heading">
            <h2
              id="cost-heading"
              className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
            >
              Gold Efficiency<span className="section-sub">性價比</span>
            </h2>
            <div className="rounded-2xl bg-surface p-5">
              <CostAnalysis
                item={item}
                value={value}
                prices={prices}
                peers={peers}
                versionQuery={versionQuery}
              />
            </div>
          </section>
          <section aria-labelledby="similar-heading">
            <h2
              id="similar-heading"
              className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
            >
              Similar Items
              {/* 說明收進副標懸停（使用者 2026-11-12）。 */}
              <SubTip label="同等級、屬性種類相近的裝備。">類似裝備</SubTip>
            </h2>
            <div className="rounded-2xl bg-surface p-5">
              <ItemCardList items={similar} versionQuery={versionQuery} />
            </div>
          </section>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {usage.slots && usage.slots.alternatives.length > 0 && (
          <section aria-labelledby="alt-heading">
            <h2
              id="alt-heading"
              className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
            >
              {ordinal(usage.slots.typicalSlot)} Item Options
              <span className="section-sub">第 {usage.slots.typicalSlot} 件的其他選擇</span>
            </h2>
            <div className="rounded-2xl bg-surface p-5">
              <SlotAlternatives usage={usage} items={itemCatalog} versionQuery={versionQuery} />
            </div>
          </section>
        )}
        <section
          aria-labelledby="together-heading"
          className={usage.slots && usage.slots.alternatives.length > 0 ? "" : "lg:col-span-2"}
        >
          <h2
            id="together-heading"
            className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
          >
            Common Pairings<span className="section-sub">常見搭配</span>
          </h2>
          <div className="rounded-2xl bg-surface p-5">
            <TogetherList usage={usage} items={itemCatalog} versionQuery={versionQuery} />
          </div>
        </section>
      </div>

      <section aria-labelledby="buyers-heading" className="mt-8">
        <h2
          id="buyers-heading"
          className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
        >
          Built By<span className="section-sub">常用英雄</span>
          <span className="text-xs tabular-nums">{usage.buyers.length}</span>
          <InfoTip label="持有以最終出裝判斷；勝率差以各英雄自身勝率為基準。購買順位與完成時間需要時間軸，只有單排資料有；少於 10 場的勝率差以灰色顯示。" />
        </h2>
        <BuyerGrid usage={usage} champions={champions} versionQuery={versionQuery} />
      </section>
      {/* 常用英雄下方比照英雄頁加改版差異（使用者 2026-11-12）。 */}
      <ItemChanges version={version} changes={service.itemChanges(item.id, version)} />
    </PageShell>
  );
}
