import { getStatsService } from "@/server/services/stats/stats-service";
import Link from "next/link";
import {
  ClipboardList,
  LayoutDashboard,
  ChartCandlestick,
  Microscope,
  Scale,
} from "@/features/common/icons";
import { Tip, InfoTip } from "@/features/common/tip";
import { LiveGamePanel } from "@/features/live/live-game-panel";
import { SeriesKills } from "@/features/live/series-kills";
import { formatDateTime } from "@/lib/format";
import type { MatchArchive } from "@/server/services/esports/match-archive-store";
import {
  liveCatalog,
  liveLocalLogos,
  liveTeamHrefs,
  postGameExtras,
  type LocalGame,
} from "@/app/live/live-data";
import type { Team } from "@/lib/domain/esports";

/**
 * 系列賽頁的分類（ADR-072）：總覽沿用原本內容，其餘來自賽後存檔。虎撲放右欄；
 * 盤口右欄只放當下那個時間點，各時間點的變化在 Odds 分類（使用者 2026-11-06）。
 */
export const SERIES_TABS = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "analysis", label: "Analysis", icon: Microscope },
  { key: "bp", label: "BP", icon: ClipboardList },
  { key: "market", label: "Odds", icon: ChartCandlestick },
] as const;
export type SeriesTab = (typeof SERIES_TABS)[number]["key"];

export const seriesTabOf = (v: unknown): SeriesTab =>
  SERIES_TABS.some((t) => t.key === v) ? (v as SeriesTab) : "overview";

/** 分類切換列：圖示，名稱懸停時在按鈕內展開；沒有資料的分類變暗不可點（UI_DESIGN 原則 11、30）。 */
export function SeriesTabs({
  seriesId,
  active,
  archive,
  hasDrafts,
  compareHref = null,
  className = "mt-6",
}: {
  seriesId: string;
  active: SeriesTab;
  archive: MatchArchive | null;
  /** 有 BP 資料（本機賽後資料或賽後存檔；有存檔時也可能有 LIVE 頁讀到的結果）。 */
  hasDrafts: boolean;
  /** 兩隊的完整比對頁；有兩隊時在分類後面放一個比對圖示（使用者 2026-11-10，ADR-361）。 */
  compareHref?: string | null;
  className?: string;
}) {
  const has: Record<SeriesTab, boolean> = {
    overview: true,
    analysis: !!archive && Object.keys(archive.games).length > 0,
    market:
      !!archive && !!(archive.market || archive.kalshi || archive.bookmaker || archive.bilibili),
    bp: hasDrafts,
  };
  // 隊伍比對放在 Overview 後面（使用者 2026-11-10，ADR-362）。
  const compareLink = compareHref && (
    <Tip key="compare" label="Compare teams" mode="float">
      <Link
        href={compareHref}
        aria-label="Compare teams"
        className="inline-flex h-8 items-center rounded-full px-2.5 text-muted hover-glow hover:text-foreground"
      >
        <Scale size={16} aria-hidden="true" />
      </Link>
    </Tip>
  );
  return (
    <nav aria-label="系列賽分類" className={`flex items-center gap-1 ${className}`}>
      {SERIES_TABS.flatMap((t) => {
        const Icon = t.icon;
        const on = t.key === active;
        // 不用句尾全形括號或「 · 」：提示元件會在這兩處換行（使用者 2026-11-10：要同一行）。
        const label = has[t.key] ? t.label : `${t.label}：沒有存檔資料`;
        // 名稱放在連結裡，展開後整塊都能點。
        const item = has[t.key] ? (
          <Link
            key={t.key}
            href={t.key === "overview" ? `/series/${seriesId}` : `/series/${seriesId}?tab=${t.key}`}
            aria-current={on ? "page" : undefined}
            aria-label={t.label}
            scroll={false}
            className={`inline-flex h-8 items-center rounded-full px-2.5 ${on ? "glow-on text-foreground" : "text-muted hover-glow hover:text-foreground"}`}
          >
            <Icon size={16} />
            <span aria-hidden="true" className="tip-label">
              <span>{t.label}</span>
            </span>
          </Link>
        ) : (
          // 沒有資料的分類只留圖示，說明改用浮出卡片（使用者 2026-11-10），不在列中展開文字。
          <Tip key={t.key} label={label} mode="float">
            <span
              aria-disabled="true"
              className="inline-flex h-8 items-center px-2.5 text-muted/40"
            >
              <Icon size={16} />
            </span>
          </Tip>
        );
        return t.key === "overview" && compareLink ? [item, compareLink] : [item];
      })}
      {archive && (
        <span className="ml-2 flex items-center gap-1 text-xs text-muted">
          <InfoTip
            label={`賽後存檔（ADR-072）：即時分析頁看比賽時自動存，也可用 npm run archive:match 補存。最後存檔 ${formatDateTime(archive.savedAt)}。資料模式：延遲（LoL Esports 網站）；盤口、B 站、虎撲為存檔時的快照。`}
          />
        </span>
      )}
    </nav>
  );
}

/** Analysis 分類的內容（伺服器元件）。 */
export async function ArchiveSection({
  archive,
  localGames,
  local,
}: {
  archive: MatchArchive;
  localGames: LocalGame[];
  local: { team1: Team | null; team2: Team | null };
}) {
  const item = { ...archive.item, localSeriesId: archive.localSeriesId };
  const teamHrefs = liveTeamHrefs(item, local);
  const numbers = Object.keys(archive.games)
    .map(Number)
    .sort((a, b) => a - b);
  const last = numbers.length ? archive.games[numbers.at(-1)!] : null;
  const { version, champions, runes, spells } = await liveCatalog();
  const winners: Record<number, string> = Object.fromEntries(
    archive.summaries.filter((g) => g.winner).map((g) => [g.number, g.winner!]),
  );
  return (
    <div className="mt-4 space-y-4">
      <div className="hero-collapsible max-w-md">
        <div>
          <SeriesKills
            item={item}
            games={archive.summaries}
            teamHrefs={teamHrefs}
            logos={liveLocalLogos(item, local)}
          />
        </div>
      </div>
      <LiveGamePanel
        key={item.eventId}
        item={item}
        initial={last}
        champions={champions}
        runes={runes}
        spells={spells}
        extras={postGameExtras(localGames)}
        scoreScale={getStatsService().gameScoreScale()}
        winners={winners}
        winnerLogos={Object.fromEntries(
          Object.entries(liveLocalLogos(item, local)).map(([code, src]) => [
            code.toLowerCase(),
            src,
          ]),
        )}
        itemVersion={version}
        teamHrefs={teamHrefs}
      />
    </div>
  );
}
