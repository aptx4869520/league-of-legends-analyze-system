"use client";

import { useState } from "react";
import { Newspaper } from "@/features/common/icons";
import { NoteTip, Tip, SubTip } from "@/features/common/tip";

export interface NewsListView {
  items: Array<{
    key: string;
    title: string;
    link: string;
    image: string | null;
    /** 已格式化的日期（MM/DD）。 */
    date: string | null;
  }>;
  /** 來源說明（懸停）。 */
  note: string;
  /** 目前連不上、顯示舊資料：標示改用三角形。 */
  stale?: boolean;
}

const DEFAULT_SHOWN = 5;
const LANGS = [
  { key: "en", label: "EN", title: "英文新聞（Sheep Esports）" },
  { key: "zh", label: "中", title: "中文新聞（虎撲）" },
] as const;

/**
 * 新聞清單與中英切換（ADR-074）：預設英文；英文沒有文章時直接顯示中文。
 * 前 5 則直接顯示，其餘收在「＋」裡（使用者 2026-11-04）。中文新聞有縮圖。
 */
export function NewsSwitch({
  english,
  chinese,
  shown: SHOWN = DEFAULT_SHOWN,
}: {
  english: NewsListView | null;
  chinese: NewsListView | null;
  /** 先顯示幾則（選手頁出賽歷程分頁 3 則，讓右欄底部與左、中欄切齊）。 */
  shown?: number;
}) {
  const [lang, setLang] = useState<"en" | "zh">(english?.items.length ? "en" : "zh");
  const list = lang === "en" ? english : chinese;
  return (
    <section aria-labelledby="news-heading" className="motion-rise">
      <h2
        id="news-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        <Newspaper size={14} aria-hidden="true" className="shrink-0" />
        News
        {list && !list.stale ? (
          <SubTip align="right" label={list.note}>
            新聞
          </SubTip>
        ) : (
          <span className="section-sub">新聞</span>
        )}
        {list?.stale && <NoteTip align="right" label={list.note} />}
        <span role="group" aria-label="新聞語言" className="ml-auto flex items-center gap-0.5">
          {LANGS.map((l) => {
            const on = lang === l.key;
            return (
              <Tip key={l.key} label={l.title} mode="float">
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={l.title}
                  onClick={() => setLang(l.key)}
                  className={`rounded-full px-2 py-0.5 text-xs ${on ? "glow-on text-foreground" : "text-muted hover:text-foreground"}`}
                >
                  {l.label}
                </button>
              </Tip>
            );
          })}
        </span>
      </h2>
      {!list || list.items.length === 0 ? (
        <p className="rounded-xl bg-surface px-4 py-3 text-xs text-muted">
          {lang === "zh" ? "近期沒有提到這裡的虎撲新聞" : "近期沒有相關的英文新聞"}
        </p>
      ) : (
        <div className="rounded-xl bg-surface">
          <ul className="divide-y divide-border/60">
            {list.items.slice(0, SHOWN).map((i) => (
              <NewsRow key={i.key} item={i} />
            ))}
          </ul>
          {list.items.length > SHOWN && (
            <details className="group/news border-t border-border/60">
              <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 rounded-b-xl py-2 text-xs text-muted hover:text-foreground group-open/news:rounded-none [&::-webkit-details-marker]:hidden">
                <span className="tabular-nums group-open/news:hidden">
                  +{list.items.length - SHOWN} more
                </span>
                <span className="hidden group-open/news:inline">Show less</span>
              </summary>
              <ul className="divide-y divide-border/60 border-t border-border/60">
                {list.items.slice(SHOWN).map((i) => (
                  <NewsRow key={i.key} item={i} />
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

function NewsRow({ item: i }: { item: NewsListView["items"][number] }) {
  return (
    <li>
      <a
        href={i.link}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-start gap-3 px-4 py-2.5 text-sm hover-glow"
      >
        {i.image && (
          // eslint-disable-next-line @next/next/no-img-element -- 虎撲縮圖：帶本站 Referer 會被擋（403），不經 next/image
          <img
            src={i.image}
            alt=""
            width={64}
            height={40}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(e) => (e.currentTarget.style.display = "none")}
            className="mt-0.5 h-10 w-16 shrink-0 rounded object-cover"
          />
        )}
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 leading-snug">{i.title}</span>
          {i.date && <span className="mt-1 block text-xs text-muted tabular-nums">{i.date}</span>}
        </span>
      </a>
    </li>
  );
}
