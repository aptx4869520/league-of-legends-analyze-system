"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { championImageUrl } from "@/lib/catalog/images";
import { CHAMPION_TAG_LABELS } from "@/lib/catalog/labels";
import type { Champion } from "@/lib/domain/catalog";
import { GameImage } from "./game-image";

export function ChampionBrowser({
  champions,
  versionQuery,
}: {
  champions: Champion[];
  versionQuery: string;
}) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => [...new Set(champions.flatMap((c) => c.tags))].sort(), [champions]);
  const q = query.trim().toLowerCase();
  const shown = champions.filter(
    (c) =>
      (!tag || c.tags.includes(tag)) &&
      (!q ||
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.title.includes(q)),
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="champion-search">
          搜尋英雄
        </label>
        <input
          id="champion-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜尋英雄（中文、英文或稱號）"
          className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm placeholder:text-muted sm:w-72"
        />
        <div role="group" aria-label="職業篩選" className="flex flex-wrap gap-1">
          {[null, ...tags].map((t) => (
            <button
              key={t ?? "all"}
              type="button"
              aria-pressed={tag === t}
              onClick={() => setTag(t)}
              className={`h-9 rounded-full px-3 text-sm ${
                tag === t
                  ? "bg-foreground text-background"
                  : "border border-border text-muted hover:text-foreground"
              }`}
            >
              {t ? (CHAMPION_TAG_LABELS[t] ?? t) : "全部"}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-3 text-xs text-muted" aria-live="polite">
        共 {shown.length} 位英雄
      </p>
      <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-3">
        {shown.map((c) => (
          <li key={c.id}>
            <Link
              href={`/champions/${c.slug}${versionQuery}`}
              className="flex flex-col items-center gap-2 rounded-lg border border-border bg-surface p-3 text-center hover:border-muted"
            >
              <GameImage
                src={championImageUrl(c.version, c.image)}
                alt=""
                label={c.name}
                size={56}
              />
              <span className="text-sm font-medium">{c.name}</span>
              <span className="text-xs text-muted">
                {c.tags.map((t) => CHAMPION_TAG_LABELS[t] ?? t).join("・")}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && (
        <p className="mt-6 text-center text-sm text-muted">沒有符合條件的英雄。</p>
      )}
    </div>
  );
}
