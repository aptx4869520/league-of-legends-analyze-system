"use client";

import { SearchToggle } from "@/features/common/search-toggle";
import Link from "next/link";
import { useMemo, useState } from "react";
import { championImageUrl } from "@/lib/catalog/images";
import type { Champion } from "@/lib/domain/catalog";
import { CHAMPION_TAG_ICONS, Crown, IconText, Users } from "@/features/common/icons";
import { ScrollArea } from "@/features/common/scroll-area";
import { Tip } from "@/features/common/tip";
import { GameImage } from "./game-image";

export function ChampionBrowser({
  champions,
  versionQuery,
  version,
  actions,
}: {
  champions: Champion[];
  versionQuery: string;
  /** 版本切換（頁面標題隱藏後移到篩選列，放在搜尋左邊，使用者 2026-11-05）。 */
  version?: React.ReactNode;
  /** 篩選列最右側的其他控制（英雄列表頁傳入檢視切換）。 */
  actions?: React.ReactNode;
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
        {/* 英雄數放最前面（使用者 2026-11-05），固定三位數寬：173 → 46 → 9 時後面的職業按鈕不會左右跳。 */}
        {/* mr-3：數量與職業篩選分成兩組，不黏在一起（使用者 2026-11-05）。 */}
        <span className="mr-3 text-xs text-muted" aria-live="polite">
          {/* 「N 位英雄」懸停浮出（與裝備頁一致）。 */}
          <Tip label={`${shown.length} 位英雄`} mode="float">
            {/* 皇冠＝導覽列的「英雄」（使用者 2026-11-05：人形與「全部」篩選重複）；裝備頁同樣用導覽列的胸甲。 */}
            <IconText icon={Crown}>
              <span className="inline-block min-w-[3ch] text-sm font-semibold text-foreground tabular-nums">
                {shown.length}
              </span>
            </IconText>
          </Tip>
        </span>
        <div role="group" aria-label="職業篩選" className="flex flex-wrap gap-1">
          {[null, ...tags].map((t) => (
            <button
              key={t ?? "all"}
              type="button"
              aria-pressed={tag === t}
              onClick={() => setTag(t)}
              className={`h-8 rounded-full px-2 text-sm ${
                tag === t ? "glow-on" : "text-muted hover:text-foreground"
              }`}
            >
              <TagIcon tag={t} />
            </button>
          ))}
        </div>
        {/* 右側：搜尋（篩選列最右側的篩選控制，UI_DESIGN 原則 26）＋檢視切換；-mr-2 抵掉按鈕內距，
            最後一個圖示右緣對齊英雄格。 */}
        <span className="-mr-2 ml-auto flex items-center gap-1">
          {version}
          <SearchToggle
            value={query}
            onChange={setQuery}
            label="搜尋英雄"
            placeholder="Search champions"
          />
          {actions}
        </span>
      </div>
      {/* 英雄格固定在第一屏內捲動（使用者 2026-11-04）：整頁不再往下長，捲動時邊緣漸隱＋模糊（ScrollArea，原則 23）。 */}
      <ScrollArea
        as="ul"
        snap="proximity"
        className="mt-2 grid max-h-[calc(100dvh-9.25rem)] grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-3 pr-1 scroll-py-1"
      >
        {shown.map((c) => (
          <li key={c.id}>
            <Link
              href={`/champions/${c.slug}${versionQuery}`}
              className="champ-card motion-lift flex flex-col items-center gap-2 rounded-xl bg-surface p-3 text-center hover-glow"
            >
              <GameImage
                src={championImageUrl(c.version, c.image)}
                alt=""
                label={c.name}
                size={56}
              />
              <span className="text-sm font-medium">{c.name}</span>
              <span className="flex gap-1.5 text-muted">
                {c.tags.map((t) => {
                  const Icon = CHAMPION_TAG_ICONS[t];
                  // 職業標籤用英文（Data Dragon 職業代碼即官方英文名，使用者 2026-11-06）。
                  const label = t;
                  return Icon ? (
                    <Tip key={t} label={label} mode="float">
                      <Icon size={14} />
                    </Tip>
                  ) : (
                    <span key={t} className="text-xs">
                      {label}
                    </span>
                  );
                })}
              </span>
            </Link>
          </li>
        ))}
      </ScrollArea>
      {shown.length === 0 && (
        <p className="mt-6 text-center text-sm text-muted">沒有符合條件的英雄。</p>
      )}
    </div>
  );
}

function TagIcon({ tag }: { tag: string | null }) {
  const Icon = tag ? (CHAMPION_TAG_ICONS[tag] ?? Users) : Users;
  return (
    <Tip label={tag ?? "All"}>
      <Icon size={16} />
    </Tip>
  );
}
