import { CompareLink } from "@/features/compare/compare-select";
import { CollapsingHero } from "@/features/player/collapsing-hero";
import { rateTone } from "@/features/common/viz";
import { pct } from "@/lib/stats/rates";
import { ChampionBackdrop } from "@/features/catalog/champion-backdrop";
import { skinNumsFor } from "@/server/services/media/skin-tiles";
import Link from "next/link";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  CatalogEmptyState,
  CatalogStatusNotices,
  CatalogVersionSwitch,
} from "@/features/catalog/catalog-status-bar";
import { ChampionChanges } from "@/features/catalog/champion-changes";
import {
  CommonItems,
  Matchups,
  ProStatTiles,
  playerBaseline,
  TopPlayers,
  RatingPentagon,
} from "@/features/catalog/champion-pro-summary";
import { CompetitionTabs } from "@/features/stats/competition-tabs";
import { YearTabs } from "@/features/stats/year-tabs";
import { isDefaultYear, resolveYear } from "@/lib/stats/years";
import { InsightChips, SoloqBuilds, TierBadge } from "@/features/catalog/champion-insights-view";
import { BuildPathTabs } from "@/features/catalog/build-path-tabs";
import { BuildPathSummary } from "@/features/catalog/build-path-summary";
import { itemCounts, itemPath, pathCore, roleShares, splitPaths } from "@/lib/stats/build-paths";
import { itemTier } from "@/lib/catalog/item-groups";
import {
  coreBuilds,
  itemSlots,
  runePages,
  skillOrders,
  spellPairs,
} from "@/lib/stats/champion-builds";
import { championInsights, championTier, championTrend } from "@/lib/stats/champion-insights";
import { loadRuneCatalog } from "@/server/services/catalog/rune-catalog";
import { StatsSourceTabs } from "@/features/catalog/stats-source-tabs";
import {
  SOLOQ_WINDOW_LABELS,
  SOLOQ_WINDOW_LABELS_EN,
  SOLOQ_WINDOWS,
  type SoloqWindow,
} from "@/server/services/soloq/soloq-crawl";
import { olderRangeLabel } from "@/server/services/soloq/soloq-range";
import { getSoloqStatsService } from "@/server/services/soloq/soloq-stats";
import { competitionLabel, resolveCompetitionFilter } from "@/lib/config/competitions";
import { getStatsService } from "@/server/services/stats/stats-service";
import { GameImage } from "@/features/catalog/game-image";
import { LitImage } from "@/features/catalog/lit-image";
import { loadCatalog } from "@/features/catalog/load";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { championImageUrl, passiveImageUrl, spellImageUrl } from "@/lib/catalog/images";
import { CHAMPION_TAG_LABELS } from "@/lib/catalog/labels";
import { abilityConsistent, patchAdGrowth } from "@/lib/catalog/champion-wiki";
import { Ban, ClipboardList, Gauge, Info, Percent, Pointer } from "@/features/common/icons";
import { ChampionStatsPanel } from "@/features/catalog/champion-stats-panel";
import { AbilityLeveling, ChampionInfoPanel } from "@/features/catalog/champion-wiki-info";
import { loadWikiChampions } from "@/server/services/catalog/wiki-champions";
import { InfoTip, SubTip, Tip } from "@/features/common/tip";
import { Missing } from "@/features/common/missing";

export default function ChampionPage(props: PageProps<"/champions/[slug]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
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
  const filter = resolveCompetitionFilter(sp.comp);
  // 職業賽數據預設今年，可切換年份（?year=，ADR-031）。
  const statYears = getStatsService().years();
  const year = resolveYear(sp.year, statYears, new Date());
  const defaultYear = resolveYear(undefined, statYears, new Date());
  const comp = filter.key;
  const champion = service.champion(slug, resolution.version);
  if (!champion) notFound();
  const v = champion.version;
  const wiki = loadWikiChampions();
  const w = wiki?.byId[champion.id];
  const wikiDate = wiki?.meta.lastModified?.slice(0, 10) ?? null;
  const own = patchAdGrowth(champion.stats, w);
  const allChampions = service.champions(v);
  const peers = allChampions.map((c) => patchAdGrowth(c.stats, wiki?.byId[c.id]).stats);
  // 數據來源：職業賽（預設）或單排（?src=soloq&win=yesterday|3d|7d，ADR-026）。
  const source = sp.src === "soloq" ? "soloq" : "pro";
  const win: SoloqWindow = SOLOQ_WINDOWS.includes(sp.win as SoloqWindow)
    ? (sp.win as SoloqWindow)
    : "yesterday";
  const stats = getStatsService();
  const soloqStats = getSoloqStatsService();
  const scope = { competitionIds: filter.ids, year };
  const result = source === "soloq" ? soloqStats.championStats(win) : stats.championStats(scope);
  const itemUsage =
    source === "soloq"
      ? soloqStats.championItems(champion.id, win)
      : stats.championItems(champion.id, scope);
  const matchups =
    source === "soloq"
      ? soloqStats.championMatchups(champion.id, win)
      : stats.championMatchups(champion.id, scope);
  const stat = result.champions.find((c) => c.championId === champion.id);
  // 選手排行與其比較基準（同範圍所有選手的整體勝率與 KDA）；單排不存玩家（ADR-026）。
  const allPlayers = source === "pro" ? stats.championPlayers(champion.id, scope, 1000) : [];
  // 進階百分比與趨勢（ADR-027）：職業賽比最新兩個版本，單排比前一段等長時間。
  const games =
    source === "soloq"
      ? soloqStats.championGames(champion.id, win)
      : stats.championGames(champion.id, scope);
  const insights = championInsights(games);
  const trend = championTrend(games, {
    byPatch: source === "pro",
    previousPeriod: source === "soloq" ? soloqStats.championGames(champion.id, win, 1) : undefined,
    periodLabel: `${SOLOQ_WINDOW_LABELS[win]}對比前一段`,
  });
  const tier = championTier(champion.id, result.champions, 10);
  const championsById = new Map(allChampions.map((c) => [c.id, c]));
  const itemCatalog = new Map(service.items(v).map((i) => [i.id, i]));
  // 完成裝：傳說裝備，或由其他鞋子合成的進階鞋（排除基礎鞋 1001）。
  const isCompleted = (id: string) => {
    const item = itemCatalog.get(id);
    if (!item) return false;
    const t = itemTier(item);
    return t === "legendary" || (t === "boots" && item.from.length > 0);
  };
  // 流派的核心出裝只看傳說裝備，不讓升級鞋佔掉一格。
  const isLegendary = (id: string) => {
    const item = itemCatalog.get(id);
    return !!item && itemTier(item) === "legendary";
  };
  const buildRows = source === "soloq" ? soloqStats.championBuildRows(champion.id, win) : [];
  const runeCatalog = source === "soloq" ? await loadRuneCatalog(v, champion.locale) : null;
  // 出裝流派（ADR-518）：?path=AP 由英雄列表的 Off-meta 圖帶入，直接停在該流派。
  const buildPaths = splitPaths(buildRows, (id) => itemPath(itemCatalog.get(id)));
  const initialPath = buildPaths.find((g) => g.path === sp.path)?.path;
  const commonItems = (usage: typeof itemUsage) => (
    <div>
      <h3 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
        Common Items<span className="section-sub">常用裝備</span>
        <InfoTip label="上方數字：出現比例 · 下方數字：勝率" />
      </h3>
      <CommonItems result={usage} catalog={itemCatalog} />
    </div>
  );
  const soloqBuilds = (rows: typeof buildRows, core: ReturnType<typeof pathCore>) => (
    <SoloqBuilds
      core={core}
      runes={runePages(rows)}
      spells={spellPairs(rows)}
      skills={skillOrders(rows)}
      slots={itemSlots(rows, isCompleted)}
      items={itemCatalog}
      runeCatalog={runeCatalog}
      versionQuery={versionQuery}
    />
  );
  const tabExtra: Record<string, string> = {
    ...(versionQuery ? { version: v } : {}),
    ...(year !== null && !isDefaultYear(year, statYears, new Date()) ? { year: String(year) } : {}),
  };

  // 篩選列：頁頂一份，收合時精簡標頭最右側再放一份，捲下去也能切換（使用者 2026-11-12：收合時 ICON 可以至右）。
  const filters = (
    <>
      <StatsSourceTabs
        basePath={`/champions/${champion.slug}`}
        source={source}
        window={win}
        windows={SOLOQ_WINDOWS.map((k) => ({ key: k, label: SOLOQ_WINDOW_LABELS_EN[k] }))}
        olderRange={source === "soloq" ? olderRangeLabel(soloqStats.range(win)) : null}
        extra={tabExtra}
      />
      {source === "pro" && (
        <>
          <span aria-hidden="true" className="h-4 v-rule" />
          <CompetitionTabs
            basePath={`/champions/${champion.slug}`}
            current={comp}
            extra={tabExtra}
          />
          <span aria-hidden="true" className="h-4 v-rule" />
        </>
      )}
      {source === "pro" && (
        <YearTabs
          plain
          basePath={`/champions/${champion.slug}`}
          years={statYears}
          current={year}
          defaultYear={defaultYear}
          extra={{ ...tabExtra, ...(comp ? { comp } : {}) }}
        />
      )}
      {/* 樣本數不放篩選列（使用者 2026-11-12：改掉 1450 Games）：Pick 率小卡已寫「n / 總場數」，螢幕閱讀器看 sr-only 標題。 */}
      {/* 遊戲資料版本（技能、數值的版本），和上面的數據範圍分開，放在列尾。 */}
      {status.patches.length > 1 && (
        <>
          <span aria-hidden="true" className="h-4 v-rule" />
          <CatalogVersionSwitch
            plain
            align="right"
            status={status}
            resolution={resolution}
            basePath={`/champions/${champion.slug}`}
          />
        </>
      )}
      {/* 列尾的比對入口（ADR-200）：本英雄放左邊，右邊在比對頁挑。 */}
      <span aria-hidden="true" className="h-4 v-rule" />
      <CompareLink href={`/compare/champions?a=${encodeURIComponent(champion.slug)}`} />
    </>
  );

  return (
    <PageShell
      className="backdrop-glass champion-glass"
      right={
        <div className="space-y-6">
          <Panel label="Base Stats" sub="基礎數值" id="stats-heading" icon={Gauge}>
            <ChampionStatsPanel stats={own.stats} peers={peers} wikiAdGrowth={own.patched} />
          </Panel>
          {w && (
            <Panel
              label="Champion Info"
              sub="英雄資訊"
              subTip={`來源：LoL Wiki（Meraki${wikiDate ? ` · ${wikiDate}` : ""}），價格與定位可能已變動。`}
              id="info-heading"
              icon={Info}
            >
              <ChampionInfoPanel wiki={w} tags={champion.tags} />
            </Panel>
          )}
        </div>
      }
    >
      {/* 整頁很淡的原畫背景，捲動淡出（globals.css .champion-backdrop，使用者 2026-11-05）。 */}
      {/* 2026-11-12 起每 15 秒輪替不同造型原畫（ChampionBackdrop）。 */}
      <ChampionBackdrop slug={champion.slug} nums={skinNumsFor(champion.id)} />
      {/* 返回連結在左；右邊一條無底色的篩選列：資料來源（圖示）｜賽事｜年份，組間細分隔線，樣本數灰字放最後
          （使用者 2026-11-05：原本四個膠囊各有底色太雜，範圍說明與切換重複，改成只給螢幕閱讀器）。 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/champions${versionQuery}`}
          className="flex h-9 w-fit items-center text-sm text-muted hover:text-foreground"
        >
          ← Champions
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 id="pro-heading" className="sr-only">
            {source === "soloq"
              ? `單排（KR 菁英）· ${SOLOQ_WINDOW_LABELS[win]}`
              : `職業賽 · ${year ?? ""} ${competitionLabel(comp)}`}
            ，{result.games} 局
          </h2>
          {filters}
        </div>
      </div>
      {/* 往下捲時大標頭收起、導覽列下方滑出精簡標頭（與選手頁相同的 CollapsingHero，使用者 2026-11-12，ADR-429）。 */}
      <CollapsingHero
        hero={
          // 上距 8px（使用者 2026-11-26）：上方列 36px＋8px，和右欄第一張卡切齊（同全站三欄頁）。
          <header className="relative isolate mt-2 flex flex-wrap items-center gap-x-6 gap-y-5 rounded-2xl p-6">
            <div className="flex items-center gap-4">
              {/* 英雄頭像發光並緩慢呼吸，圖片本身有立體光感（LitImage＋portrait-glow，使用者 2026-11-06）。 */}
              <LitImage
                src={championImageUrl(v, champion.image)}
                label={champion.name}
                size={80}
                className="portrait-glow"
              />
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  {champion.fullName ?? champion.name}
                </h1>
                <p className="text-muted">
                  {champion.title} · <span lang="en">{champion.slug}</span>
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                  {champion.tags.map((t) => CHAMPION_TAG_LABELS[t] ?? t).join("・")}
                  <TierBadge tier={tier} />
                </p>
              </div>
            </div>
            {w?.ratings && <RatingPentagon ratings={w.ratings} />}
            <div className="min-w-0 flex-1 basis-72">
              <ProStatTiles stat={stat} result={result} trend={trend} />
            </div>
          </header>
        }
        compact={
          // xl 以上往右延伸過右側欄（18rem＋欄距 1.5rem），篩選列圖示貼齊最右邊（使用者 2026-11-12）。
          <div className="flex items-center gap-3 py-2.5 xl:-mr-[19.5rem]">
            <LitImage src={championImageUrl(v, champion.image)} label={champion.name} size={28} />
            <span className="min-w-0 truncate font-semibold">
              {champion.fullName ?? champion.name}
            </span>
            <TierBadge tier={tier} />
            <span className="ml-auto flex shrink-0 items-center gap-4 text-sm tabular-nums">
              <Tip label="Win Rate" mode="float">
                <span className="inline-flex items-center gap-1">
                  <Percent size={13} aria-hidden="true" className="text-muted" />
                  <span className={rateTone(stat?.winRate.rate ?? null, stat?.picks ?? 0)}>
                    {stat?.winRate.rate == null ? <Missing /> : pct(stat.winRate.rate)}
                  </span>
                </span>
              </Tip>
              <Tip label="Pick Rate" mode="float">
                <span className="inline-flex items-center gap-1">
                  <Pointer size={13} aria-hidden="true" className="text-muted" />
                  {pct(stat?.pickRate ?? 0)}
                </span>
              </Tip>
              <Tip label="Ban Rate" mode="float">
                <span className="inline-flex items-center gap-1">
                  <Ban size={13} aria-hidden="true" className="text-muted" />
                  {pct(stat?.banRate ?? 0)}
                </span>
              </Tip>
              <Tip label="BP%" mode="float">
                <span className="inline-flex items-center gap-1">
                  <ClipboardList size={13} aria-hidden="true" className="text-muted" />
                  {pct(stat?.presence ?? 0)}
                </span>
              </Tip>
            </span>
            {/* 數據與篩選圖示是兩區（使用者 2026-11-12：數據不屬於 ICON 區，應該分開）：
                xl 以上篩選列佔右側欄那段寬度、靠右，與數據隔一段空白；沒有右側欄時才用分隔線。 */}
            <span aria-hidden="true" className="v-rule xl:hidden" />
            <div className="flex shrink-0 items-center justify-end gap-x-3 xl:ml-12 xl:min-w-[18rem]">
              {filters}
            </div>
          </div>
        }
      />
      <section aria-labelledby="pro-heading" className="mt-6">
        <div className="space-y-5 rounded-xl bg-surface p-4">
          <InsightChips insights={insights} />
          {/* 出裝順序、符文、技能加點需要對局時間軸，只有單排有；職業賽時整塊隱藏。 */}
          {/* 有兩種以上流派才分頁；只有一種（或場數太少分不出來）時照舊顯示全部場次。 */}
          {source === "soloq" &&
            (buildPaths.length > 1 ? (
              <BuildPathTabs
                key={`${champion.id}-${win}-${initialPath ?? ""}`}
                initial={initialPath}
                tabs={buildPaths.map((g) => ({
                  path: g.path,
                  share: pct(g.share),
                  summary: (
                    <BuildPathSummary
                      games={g.rows.length}
                      wins={g.rows.filter((r) => r.win).length}
                      roles={roleShares(g.rows)}
                    />
                  ),
                  panel: (
                    <div className="space-y-5">
                      {soloqBuilds(g.rows, pathCore(g.rows, isLegendary))}
                      {commonItems({ games: g.rows.length, items: itemCounts(g.rows) })}
                    </div>
                  ),
                }))}
              />
            ) : (
              soloqBuilds(buildRows, coreBuilds(buildRows, isCompleted))
            ))}
          {/* 有流派分頁時，常用裝備放在分頁內、只算該流派的場次。 */}
          {buildPaths.length <= 1 && commonItems(itemUsage)}
          <Matchups
            matchups={matchups}
            baseline={stat?.winRate.rate ?? null}
            champions={championsById}
            versionQuery={versionQuery}
          />
          {/* 選手排行只有職業賽有（單排不保存玩家名稱，ADR-026），切到單排時整塊隱藏。 */}
          {source === "pro" && (
            <div>
              <h3 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
                Top Players<span className="section-sub">最常使用的選手</span>
              </h3>
              <TopPlayers players={allPlayers.slice(0, 5)} baseline={playerBaseline(allPlayers)} />
            </div>
          )}
          {/* 說明圖示放區塊右下角（使用者 2026-11-12：改在副標旁邊或區塊右下角）。 */}
          <div className="flex justify-end">
            <InfoTip
              align="right"
              label={`${source === "soloq" ? "單排來自 Riot API 爬取的韓服菁英對局（npm run crawl:soloq）。" : "只計已匯入且已結束的對局。"}對位為同一路線的對方英雄，數字為對位勝率減本英雄整體勝率（百分點），至少 3 場才列入克制／被克制；英雄與裝備勝率少於 10 場以灰色顯示。Tier 只比較同位置且至少 10 場的英雄。`}
            />
          </div>
        </div>
      </section>
      {/* 版本切換移到頁首篩選列（使用者 2026-11-05：單獨放在技能上方很怪）；這裡只留同步失敗／版本退回的提示。 */}
      <div className="mt-4 empty:hidden">
        <CatalogStatusNotices status={status} resolution={resolution} />
      </div>
      <section aria-labelledby="abilities-heading" className="mt-6">
        <h2
          id="abilities-heading"
          className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
        >
          Abilities
          {w ? (
            <SubTip
              label={`技能數值：LoL Wiki（Meraki${wikiDate ? ` · ${wikiDate}` : ""}），只顯示冷卻與消耗和目前版本相同的技能；只調整傷害的改動無法偵測。`}
            >
              技能
            </SubTip>
          ) : (
            <span className="section-sub">技能</span>
          )}
        </h2>
        {/* 懸停聚焦（使用者 2026-11-05：幫助閱讀）：滑過某個技能時，其他技能淡出，該技能的圖示微放大發光、按鍵字母發光。 */}
        <ol className="group/skills space-y-3">
          {champion.abilities.map((a) => (
            <li
              key={a.key}
              className="group/skill flex gap-3 rounded-xl bg-surface p-4 transition-opacity duration-200 group-hover/skills:opacity-45 hover:!opacity-100"
            >
              <span className="shrink-0 self-start transition duration-200 group-hover/skill:scale-110 group-hover/skill:drop-shadow-[0_0_8px_color-mix(in_oklab,var(--accent)_55%,transparent)]">
                <GameImage
                  src={a.key === "P" ? passiveImageUrl(v, a.image) : spellImageUrl(v, a.image)}
                  alt=""
                  label={a.key}
                  size={40}
                />
              </span>
              <div className="min-w-0">
                <p className="font-medium">
                  <span className="mr-2 inline-block w-5 text-center text-accent transition-[text-shadow] group-hover/skill:[text-shadow:0_0_8px_var(--accent)]">
                    {a.key}
                  </span>
                  {/* Wiki 數值與目前版本不一致時，說明放在技能名稱的懸停（不另放圖示）。 */}
                  {w?.abilities[a.key] &&
                  a.key !== "P" &&
                  !abilityConsistent(a, w.abilities[a.key]!) ? (
                    <Tip mode="float" label="Wiki 數值與目前版本的冷卻／消耗不同，未顯示分級數值。">
                      {a.name}
                    </Tip>
                  ) : (
                    a.name
                  )}
                </p>
                <p className="mt-1 whitespace-pre-line text-sm text-muted">
                  <HighlightNumbers text={a.description} />
                </p>
                {(a.cooldown || a.cost) && (
                  <p className="mt-1 text-xs text-muted tabular-nums">
                    {a.cooldown && <>冷卻 {a.cooldown} 秒</>}
                    {a.cooldown && a.cost && " · "}
                    {a.cost && <>消耗 {a.cost}</>}
                  </p>
                )}
                <AbilityLeveling ability={a} wiki={w?.abilities[a.key]} />
              </div>
            </li>
          ))}
        </ol>
      </section>
      <ChampionChanges
        version={v}
        changes={service.championChanges(champion.slug, v)}
        abilityImages={Object.fromEntries(
          champion.abilities.map((a) => [
            a.key,
            a.key === "P" ? passiveImageUrl(v, a.image) : spellImageUrl(v, a.image),
          ]),
        )}
      />
    </PageShell>
  );
}
