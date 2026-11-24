"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FilterMenu } from "@/features/common/filter-menu";
import {
  Archive,
  ArrowLeftRight,
  ArrowRight,
  CalendarRange,
  LayoutGrid,
  Table2,
} from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { TransferSearch, highlightPlayer, type TransferSearchEntry } from "./transfer-search";
import { lab, publicBase, zhTip, type Lang } from "./transfer-i18n";

export type TransferView = "in" | "out";

/**
 * 轉會頁的 Incoming／Outgoing 切換（使用者 2026-11-06：點擊後卡一下才翻轉）。
 * 兩種檢視都由伺服器先產生好，切換只在瀏覽器換掉清單，不再等伺服器回應；網址用 replaceState 同步，
 * 重新整理與分享仍保留目前檢視。
 */
export function TransferViews({
  initial,
  league,
  leagues,
  period,
  note,
  views,
  mode = "app",
  search = [],
  year = null,
  years = [],
  nextLabel = null,
  table = null,
  initialLayout = "cards",
  lang = "zh",
}: {
  /** 介面語言（公開站可切中英）；英文版的網址在 /en/transfers/ 底下。 */
  lang?: Lang;
  /** 表格檢視的內容（ADR-514）；沒有就不顯示切換按鈕。 */
  table?: React.ReactNode;
  initialLayout?: "cards" | "table";
  initial: TransferView;
  league: string;
  /** years：該賽區可選的轉會期（換賽區時，對方沒有同一年就回到本季）。 */
  leagues: Array<{ id: string; code: string; mark: React.ReactNode; years: number[] }>;
  /** 上季標示（例如「2026 Summer」）；沒有資料時不顯示右側說明。 */
  period: string | null;
  /** 歷年轉會期（ADR-500）：選中的上季年份；null＝本季。 */
  year?: number | null;
  /** 此賽區可選的轉會期（上季年份，新到舊，第一個是本季）。 */
  years?: number[];
  /** 歷年轉會期比對的下一季（例如「2025 Cup」）；本季為 null（顯示 Next Season）。 */
  nextLabel?: string | null;
  note: React.ReactNode;
  views: Record<TransferView, React.ReactNode>;
  /** public＝公開快照（ADR-485）：網址是 `/transfers/<賽區>/<檢視>/` 的靜態路徑，賽區切換用一般連結整頁載入。 */
  mode?: "app" | "public";
  /** 選手搜尋索引（所有賽區，ADR-495）。 */
  search?: TransferSearchEntry[];
}) {
  const pub = mode === "public";
  const router = useRouter();
  // 年份（ADR-500）：本季不帶年份；公開版是 /transfers/<賽區>/<檢視>/<年份>/ 的靜態路徑。
  const pathOf = (l: string, v: TransferView, y: number | null = year) =>
    `${publicBase(lang)}/${l}/${v}/${y !== null ? `${y}/` : ""}`;
  const en = lang === "en";
  const [view, setView] = useState<TransferView>(initial);
  // 卡片／表格（使用者 2026-11-24）：兩種都先在伺服器產生，切換只在瀏覽器換內容，網址用 ?layout=table 記住。
  const [layout, setLayout] = useState<"cards" | "table">(table ? initialLayout : "cards");
  const toggleLayout = () => {
    const next = layout === "cards" ? "table" : "cards";
    setLayout(next);
    const url = new URL(window.location.href);
    if (next === "table") url.searchParams.set("layout", "table");
    else url.searchParams.delete("layout");
    window.history.replaceState(window.history.state, "", url);
  };

  const hrefOf = (l: string, v: TransferView, y: number | null = year) =>
    pub
      ? pathOf(l, v, y)
      : // 表格檢視時換賽區、換年份也維持表格。
        `/transfers?league=${l}${v === "out" ? "&view=out" : ""}${y !== null ? `&year=${y}` : ""}${layout === "table" ? "&layout=table" : ""}`;
  /** 換賽區時保留年份，對方賽區沒有同一年的資料就回到本季。 */
  const yearFor = (l: string) =>
    year !== null &&
    leagues
      .find((x) => x.id === l)
      ?.years.slice(1)
      .includes(year)
      ? year
      : null;

  const switchTo = (next: TransferView) => {
    setView(next);
    if (pub) {
      window.history.replaceState(window.history.state, "", pathOf(league, next));
      return;
    }
    const url = new URL(window.location.href);
    if (next === "out") url.searchParams.set("view", "out");
    else url.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", url);
  };
  const toggle = () => switchTo(view === "in" ? "out" : "in");

  // 搜尋選手（ADR-495）：同賽區切到對應檢視後捲過去；其他賽區整頁換過去，網址帶 #find=名字，載入後再捲。
  const pick = (e: TransferSearchEntry, v: TransferView) => {
    if (e.league === league) {
      if (v !== view) switchTo(v);
      // 等切換後的清單掛上再找（翻轉動畫期間也找得到元素）。
      window.setTimeout(() => highlightPlayer(e.name, e.teamKey), v !== view ? 150 : 0);
      return;
    }
    const href = `${hrefOf(e.league, v)}#find=${encodeURIComponent(e.name)}&team=${encodeURIComponent(e.teamKey)}`;
    if (pub) {
      // 公開版是純靜態網站，沒有 Next 的 RSC 回應，只能整頁換頁。
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(href);
      return;
    }
    router.push(href, { scroll: false });
  };
  useEffect(() => {
    const m = window.location.hash.match(/^#find=([^&]+)(?:&team=(.+))?$/);
    if (!m) return;
    const name = decodeURIComponent(m[1]);
    const team = m[2] ? decodeURIComponent(m[2]) : undefined;
    const t = window.setTimeout(() => {
      highlightPlayer(name, team);
      // 捲完把 hash 拿掉，重新整理不會再跳一次。
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
    }, 400);
    return () => window.clearTimeout(t);
    // 站內版用 router.push 換賽區時元件不重新掛載，所以跟著賽區重跑。
  }, [league]);

  return (
    <div className="mt-4 space-y-5">
      {/* 賽區分頁：只放 Logo，名稱懸停才出現（UI_DESIGN 原則 21）。 */}
      <nav
        aria-label={en ? "League" : "賽區"}
        data-current-label
        className="flex flex-wrap items-center gap-1"
      >
        {leagues.map(({ id, code, mark }) => {
          const cls = `inline-flex h-9 items-center rounded-full px-2.5 ${id === league ? "glow-on" : "hover-glow"}`;
          // 公開版：一般連結到靜態路徑（靜態主機沒有 Next 的 RSC 回應，不能用用戶端換頁）；
          // 賽區 Logo，名稱懸停展開（與站內版相同，ADR-492）。
          return pub ? (
            <a
              key={id}
              href={pathOf(id, view, yearFor(id))}
              aria-current={id === league ? "page" : undefined}
              aria-label={code}
              className={cls}
            >
              {mark}
              <span aria-hidden="true" className="tip-label">
                <span>{code}</span>
              </span>
            </a>
          ) : (
            <Link
              key={id}
              href={hrefOf(id, view, yearFor(id))}
              aria-current={id === league ? "page" : undefined}
              aria-label={code}
              className={cls}
            >
              {mark}
              <span aria-hidden="true" className="tip-label">
                <span>{code}</span>
              </span>
            </Link>
          );
        })}
        {/* 手機：賽區 Logo 自成一行、不放分隔線（換行後分隔線會孤零零掛在行尾，使用者 2026-11-22）。 */}
        <span aria-hidden="true" className="mx-1 h-4 v-rule max-sm:hidden" />
        <span aria-hidden="true" className="basis-full sm:hidden" />
        {/* 單一切換按鈕（使用者 2026-11-06）：顯示目前檢視，點一下換到另一種。 */}
        <Tip
          label={
            en
              ? view === "in"
                ? "Incoming: who fills each role (click for Outgoing: where last season's players went)"
                : "Outgoing: where last season's players went (click for Incoming: who fills each role)"
              : zhTip(
                  view === "in"
                    ? "Incoming：看這個位置換誰（點擊切換為 Outgoing：上季選手去哪）"
                    : "Outgoing：看上季選手去哪（點擊切換為 Incoming：這個位置換誰）",
                  lang,
                )
          }
          mode="float"
        >
          <button
            type="button"
            onClick={toggle}
            // 表格只有新賽季陣容一種，Incoming／Outgoing 切換在表格檢視不作用。
            disabled={layout === "table"}
            aria-label={
              en
                ? view === "in"
                  ? "Switch to Outgoing"
                  : "Switch to Incoming"
                : view === "in"
                  ? "切換為 Outgoing"
                  : "切換為 Incoming"
            }
            className="glow-on flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold tracking-wide text-foreground disabled:cursor-default disabled:opacity-40"
          >
            <ArrowLeftRight size={13} aria-hidden="true" className="text-muted" />
            {/* 小寫為主的字視覺中心偏低，比旁邊的圖示低約 1px（使用者 2026-11-22：上下高度歪），往上提 1px。 */}
            <span className="-translate-y-px">
              {lab(view === "in" ? "Incoming" : "Outgoing", lang)}
            </span>
          </button>
        </Tip>
        {period !== null && (
          // 手機：期間說明排到最後自成一行；桌面：與年份、搜尋同列靠右。
          <span className="order-last flex basis-full items-center gap-1.5 text-xs text-muted sm:order-none sm:ml-auto sm:basis-auto">
            {/* 歷年轉會期是本機比賽資料比對的結果，資料模式 historical 必須看得到（ADR-001）。 */}
            {year !== null && (
              <Tip
                label={
                  en
                    ? "Historical: a past transfer window, compared from the players who played the most in each season (match data), not the official roster changes at the time"
                    : zhTip(
                        "Historical：歷年轉會期，依本機比賽資料比對兩季實際上場最多的選手，不是當時的官方異動紀錄",
                        lang,
                      )
                }
                mode="float"
              >
                <Archive size={12} aria-hidden="true" />
                <span className="sr-only">Historical</span>
              </Tip>
            )}
            {period}
            <ArrowRight size={12} aria-hidden="true" />
            {view === "out" ? lab("Destination", lang) : (nextLabel ?? lab("Next Season", lang))}
            {note}
          </span>
        )}
        {/* 轉會期年份（使用者 2026-11-21，ADR-500）與搜尋放在篩選列最右側（UI_DESIGN 原則 26；使用者 2026-11-22：年份放右邊比較順）。 */}
        <div className={`ml-auto flex items-center gap-1 ${period !== null ? "sm:ml-2" : ""}`}>
          {years.length > 1 && (
            <FilterMenu
              label={lab("Transfer window", lang)}
              icon={<CalendarRange size={14} aria-hidden="true" />}
              native={pub}
              align="right"
              items={years.map((y, i) => ({
                key: String(y),
                label: `${y} → ${y + 1}`,
                href: hrefOf(league, view, i === 0 ? null : y),
                active: i === 0 ? year === null : year === y,
              }))}
            />
          )}
          {table && (
            <Tip
              label={
                en
                  ? layout === "cards"
                    ? "Table: switch to the table view (one row per team, one column per role)"
                    : "Cards: switch back to the card view"
                  : layout === "cards"
                    ? "Table：切換成表格檢視（一列一隊、一欄一個位置）"
                    : "Cards：切換回卡片檢視"
              }
              mode="float"
              align="right"
            >
              <button
                type="button"
                onClick={toggleLayout}
                aria-label={
                  en
                    ? layout === "cards"
                      ? "Switch to table view"
                      : "Switch to card view"
                    : layout === "cards"
                      ? "切換成表格檢視"
                      : "切換回卡片檢視"
                }
                aria-pressed={layout === "table"}
                className={`flex size-8 cursor-pointer items-center justify-center rounded-full ${layout === "table" ? "glow-on text-foreground" : "hover-glow text-muted"}`}
              >
                {layout === "cards" ? (
                  <Table2 size={14} aria-hidden="true" />
                ) : (
                  <LayoutGrid size={14} aria-hidden="true" />
                )}
              </button>
            </Tip>
          )}
          {search.length > 0 && <TransferSearch index={search} onPick={pick} lang={lang} />}
        </div>
      </nav>
      {/* key 帶檢視：切換時清單重新掛載，卡片的翻轉動畫（transfer-flip）立即重播。 */}
      {layout === "table" && table ? (
        <div key="table">{table}</div>
      ) : (
        <div key={view}>{views[view]}</div>
      )}
    </div>
  );
}
