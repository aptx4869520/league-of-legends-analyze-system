"use client";

import Link from "next/link";
import { useState } from "react";
import { itemImageUrl } from "@/lib/catalog/images";
import type { Item } from "@/lib/domain/catalog";
import { GameImage } from "./game-image";

export function ItemBrowser({ items, versionQuery }: { items: Item[]; versionQuery: string }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (i) => !q || i.name.toLowerCase().includes(q) || i.plaintext.toLowerCase().includes(q),
  );
  return (
    <div>
      <label className="sr-only" htmlFor="item-search">
        搜尋裝備
      </label>
      <input
        id="item-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜尋裝備"
        className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm placeholder:text-muted sm:w-72"
      />
      <p className="mt-3 text-xs text-muted" aria-live="polite">
        共 {shown.length} 件裝備
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {shown.map((i) => (
          <li key={i.id}>
            <Link
              href={`/items/${i.id}${versionQuery}`}
              className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3 hover:border-muted"
            >
              <GameImage src={itemImageUrl(i.version, i.image)} alt="" label={i.name} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{i.name}</span>
                <span className="block truncate text-xs text-muted">{i.plaintext}</span>
              </span>
              <span className="text-sm tabular-nums text-accent">{i.gold.total}</span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length === 0 && (
        <p className="mt-6 text-center text-sm text-muted">沒有符合條件的裝備。</p>
      )}
    </div>
  );
}
