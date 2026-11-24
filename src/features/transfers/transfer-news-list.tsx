"use client";

import { useState } from "react";
import { Newspaper } from "@/features/common/icons";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { NEWS_STATUS, NewsLine } from "@/features/transfers/transfer-insight-cards";
import type { TransferNewsLite } from "@/server/services/esports/transfer-insights";

type Status = TransferNewsLite["status"];
const ORDER: Status[] = ["official", "confirmed", "rumor", "denied"];
const PAGE = 24;

const STATUS_TIP: Record<Status, string> = {
  official: "官方：隊伍或聯盟正式公布（Leaguepedia 官方異動、Sheep 的官方消息、PTT 標題寫官宣）",
  confirmed: "證實：先是傳聞，之後官方記錄這位選手加入消息提到的隊伍；或 PTT 標題寫證實、敲定",
  rumor: "傳聞：未經官方證實（Sheep 的 Sources、PTT 乳摸與外電）",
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
}: {
  items: TransferNewsLite[];
  fetchedAt: string | null;
  sources: Array<{ source: string; ok: boolean; at: string | null; error?: string }>;
}) {
  const [on, setOn] = useState<Set<Status>>(new Set());
  const [expanded, setExpanded] = useState(false);
  const limit = expanded ? Infinity : PAGE;
  const shown = on.size === 0 ? items : items.filter((i) => on.has(i.status));
  const failed = sources.filter((s) => !s.ok);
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
        News
        <span className="section-sub">轉會消息</span>
        {failed.length > 0 && (
          <NoteTip
            label={`這次沒抓到：${failed.map((f) => `${f.source}（${f.error ?? "失敗"}${f.at ? `，沿用 ${f.at.slice(0, 16).replace("T", " ")} 的資料` : ""}）`).join("、")}`}
          />
        )}
        <InfoTip
          label={`來源：PTT LoL 板、Sheep Esports（文章與 X）、Leaguepedia 官方異動，只列提到這個賽區隊伍的消息。${fetchedAt ? `取得時間 ${fetchedAt.slice(0, 16).replace("T", " ")}（npm run sync:transfer-news 更新）。` : "尚未同步，請執行 npm run sync:transfer-news。"}`}
        />
      </h2>
      <div role="group" aria-label="消息狀態" className="flex flex-wrap items-center gap-1">
        {ORDER.map((s) => {
          const m = NEWS_STATUS[s];
          const active = on.has(s);
          return (
            <Tip key={s} label={`${STATUS_TIP[s]}。可多選，再點一次取消`} mode="float">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => toggle(s)}
                className={`flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs ${
                  active ? "glow-on text-foreground" : "hover-glow text-muted"
                } ${on.size > 0 && !active ? "opacity-50" : ""}`}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
                {m.label}
                <span className="text-[10px] text-muted tabular-nums">{count(s)}</span>
              </button>
            </Tip>
          );
        })}
      </div>
      {shown.length === 0 ? (
        <p className="text-xs text-muted">沒有符合的消息。</p>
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
                  <NewsLine n={n} />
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
            "Show less"
          ) : (
            <span className="tabular-nums">+{shown.length - PAGE} more</span>
          )}
        </button>
      )}
    </section>
  );
}
