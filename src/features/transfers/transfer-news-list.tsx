"use client";

import { lab, moreLabel } from "@/features/transfers/transfer-i18n";
import type { Lang } from "@/features/transfers/transfer-i18n";
import { useState } from "react";
import { Newspaper } from "@/features/common/icons";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { NEWS_STATUS, NewsLine } from "@/features/transfers/transfer-insight-cards";
import type { TransferNewsLite } from "@/server/services/esports/transfer-insights";

type Status = TransferNewsLite["status"];
const ORDER: Status[] = ["official", "confirmed", "rumor", "denied"];
const PAGE = 24;

const STATUS_TIP_EN: Record<Status, string> = {
  official: "Official: announced by the team or league",
  confirmed: "Confirmed: first a rumor, then the player officially joined the team in the news",
  rumor: "Rumor: not officially confirmed",
  denied: "Denied: denied by the player or team",
};

const STATUS_TIP: Record<Status, string> = {
  official: "官方：隊伍或聯盟正式公布",
  confirmed: "證實：先是傳聞，之後官方記錄這位選手加入消息提到的隊伍",
  rumor: "傳聞：未經官方證實",
  denied: "謠言：當事人或隊伍否認、闢謠",
};

/**
 * 賽區轉會消息（ADR-512 階段 3）：狀態分類可多選篩選，連到原文。
 * 消息來源與取得時間標在右上（依賴外部連線，AGENTS 第 10 條：抓不到時沿用上一份並標示）。
 */
export function TransferNewsList({
  items,
  fetchedAt,
  sources,
  lang = "zh",
}: {
  lang?: Lang;
  items: TransferNewsLite[];
  fetchedAt: string | null;
  sources: Array<{ source: string; ok: boolean; at: string | null; error?: string }>;
}) {
  const [on, setOn] = useState<Set<Status>>(new Set());
  const en = lang === "en";
  const stamp = (v: string) => v.slice(0, 16).replace("T", " ");
  const [expanded, setExpanded] = useState(false);
  const limit = expanded ? Infinity : PAGE;
  const shown = on.size === 0 ? items : items.filter((i) => on.has(i.status));
  const failed = sources.filter((s) => !s.ok);
  const oldest = failed.flatMap((s) => (s.at ? [s.at] : [])).sort()[0] ?? null;
  const count = (s: Status) => items.filter((i) => i.status === s).length;
  const toggle = (s: Status) => {
    const next = new Set(on);
    if (next.has(s)) next.delete(s);
    else next.add(s);
    setOn(next);
    setExpanded(false);
  };
  return (
    <section aria-labelledby="transfer-news" className="space-y-4">
      {/*
        標題比照站內區塊標題（使用者 2026-11-24）：圖示＋英文主標＋淡色中文副標＋說明，後面一條漸淡細線；
        狀態篩選移到下一行，和看板上方的分類篩選同樣是「標題一行、篩選一行」。
      */}
      <h2 id="transfer-news" className="section-label flex items-center gap-1.5 text-sm text-muted">
        <Newspaper size={14} aria-hidden="true" />
        {lab("News", lang)}
        {lang === "zh" && <span className="section-sub">轉會消息</span>}
        {failed.length > 0 && (
          <NoteTip
            label={
              en
                ? `Some news could not be updated${oldest ? `; showing data from ${stamp(oldest)}` : ""}`
                : `部分消息目前連不上${oldest ? `，顯示 ${stamp(oldest)} 的資料` : ""}`
            }
          />
        )}
        <InfoTip
          label={
            en
              ? `Only news mentioning teams in this league.${fetchedAt ? ` Updated ${stamp(fetchedAt)}.` : ""}`
              : `只列提到這個賽區隊伍的消息。${fetchedAt ? `更新於 ${stamp(fetchedAt)}。` : ""}`
          }
        />
      </h2>
      <div
        role="group"
        aria-label={en ? "News status" : "消息狀態"}
        className="flex flex-wrap items-center gap-1"
      >
        {ORDER.map((s) => {
          const m = NEWS_STATUS[s];
          const active = on.has(s);
          return (
            <Tip
              key={s}
              label={
                en
                  ? `${STATUS_TIP_EN[s]}. Select several; click again to clear`
                  : `${STATUS_TIP[s]}。可多選，再點一次取消`
              }
              mode="float"
            >
              <button
                type="button"
                aria-pressed={active}
                onClick={() => toggle(s)}
                className={`flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs ${
                  active ? "glow-on text-foreground" : "hover-glow text-muted"
                } ${on.size > 0 && !active ? "opacity-50" : ""}`}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
                {lab(m.label, lang)}
                <span className="text-[10px] text-muted tabular-nums">{count(s)}</span>
              </button>
            </Tip>
          );
        })}
      </div>
      {shown.length === 0 ? (
        <p className="text-xs text-muted">{en ? "No matching news." : "沒有符合的消息。"}</p>
      ) : (
        <ul className="grid gap-x-6 gap-y-1.5 lg:grid-cols-2">
          {shown.slice(0, limit).map((n) => (
            <li key={n.id} className="min-w-0">
              <a
                href={n.url}
                target="_blank"
                rel="noreferrer"
                className="flex min-w-0 items-baseline gap-2 rounded px-1 py-0.5 hover-glow"
              >
                <span className="min-w-0 flex-1">
                  <NewsLine n={n} lang={lang} />
                </span>
                <span className="shrink-0 text-[10px] text-muted">{n.sourceName}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {/* 收合比照選手頁的近期對局（使用者 2026-11-24）：置中的「+N more」，展開後變「Show less」可收回。 */}
      {shown.length > PAGE && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="mx-auto flex cursor-pointer items-center justify-center rounded-full px-3 py-1.5 text-xs text-muted hover-glow hover:text-foreground"
        >
          {expanded ? (
            lab("Show less", lang)
          ) : (
            <span className="tabular-nums">{moreLabel(shown.length - PAGE, lang)}</span>
          )}
        </button>
      )}
    </section>
  );
}
