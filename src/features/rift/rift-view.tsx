"use client";

/**
 * 地圖內容頁的第二列與內容（ADR-078、079，使用者 2026-11-05）：
 * 右邊依序為搜尋、三個分頁（去背圖示，未選中變灰）、來源備註。搜尋只篩選目前分頁的內容；
 * 符文分頁沒有搜尋時為符文配置（RuneBuilder，符文系切換在其中），有搜尋時跨符文系列出結果。
 */
import Link from "next/link";
import { useState } from "react";
import { RIFT_MAP_ICON } from "@/features/common/game-icons";
import { SummonerSpell } from "@/features/common/icons";
import { SearchToggle } from "@/features/common/search-toggle";
import { Tip, InfoTip } from "@/features/common/tip";
import { OBJECTIVES_SOURCE } from "@/lib/map/objectives";
import type { PerkData } from "@/lib/map/perks";
import type { SpellRef } from "@/server/services/catalog/rune-catalog";
import { ObjectiveList, SpellList } from "./rift-sections";
import { PerkSearch, RuneBuilder } from "./rune-builder";
import { RankSection } from "./rank-section";
import { RankEmblem } from "@/features/rankings/rank-emblem";
import type { ApexCutoffsFile } from "@/server/services/rankings/apex-cutoffs-service";
import type { RankDistributionFile } from "@/server/services/rankings/rank-distribution-service";

export type RiftTab = "runes" | "spells" | "objectives" | "rank";

/** 分頁名稱用官方英文（UI_DESIGN 第 36 條），懸停時從圖示右側展開（使用者 2026-11-06）。 */
const TAB_LABELS: Record<RiftTab, string> = {
  runes: "Runes",
  spells: "Summoner Spells",
  objectives: "Objectives",
  rank: "Rank",
};

const NOTES: Record<RiftTab, string> = {
  runes:
    "來源：遊戲用戶端符文資料（CommunityDragon perkstyles／perks，台服文字，個人非商用），背景影片與雕塑為用戶端符文頁素材；背景故事引言不列。搜尋會跨所有符文系。配置會寫進網址，可複製分享。",
  spells:
    "來源：Data Dragon summoner.json＋CommunityDragon 遊戲數值與技能圖示（個人非商用）；升級版名稱取自遊戲用戶端台服字串表，升級條件依 LoL Wiki（2026-11-05 查證）。只列召喚峽谷（CLASSIC）可用的技能；隨等級變化算到 18 級（上路角色任務的 19–20 級未列）。",
  objectives: `來源：${OBJECTIVES_SOURCE.name}（個人非商用），${OBJECTIVES_SOURCE.verifiedAt} 查證；只列關鍵數字，隨時間或等級變化的細節請點各卡片的 Wiki 連結。元素龍 Buff 每層數值依序為 1／2／3／4 層；龍魂由第一個拿到第 4 條元素龍的隊伍取得。阿塔坎已於 26.01 移除。`,
  rank: "段位規則以 Riot 官方支援頁為準（2026-11-11 查證）；段位分布為 OP.GG 段位統計（各伺服器每日抓取，npm run sync:rank-distribution）；頂尖段位門檻由 Riot API 每日抓取（npm run sync:apex-cutoffs）。來源與時間見各區塊的 i 圖示。",
};

const PLACEHOLDERS: Record<RiftTab, string> = {
  runes: "Search runes",
  spells: "Search spells",
  objectives: "Search objectives",
  rank: "",
};

export function RiftView({
  tab,
  tabHrefs,
  runeIcon,
  perks,
  initialPage,
  spells,
  cutoffs,
  distribution,
}: {
  tab: RiftTab;
  tabHrefs: Record<RiftTab, string>;
  /** 符文分頁的圖示（精準符文系，Data Dragon）。 */
  runeIcon: string;
  perks: PerkData | null;
  /** 網址的符文配置（`?p=`）。 */
  initialPage: string;
  spells: SpellRef[] | null;
  /** Rank 分頁的頂尖段位門檻（data/cache 快照）。 */
  cutoffs: ApexCutoffsFile | null;
  /** Rank 分頁的段位分布（OP.GG 快照）。 */
  distribution: RankDistributionFile | null;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="-mr-2 ml-auto flex items-center gap-1">
          {tab !== "rank" && (
            <SearchToggle
              value={query}
              onChange={setQuery}
              label={`Search ${TAB_LABELS[tab].toLowerCase()}`}
              placeholder={PLACEHOLDERS[tab]}
            />
          )}
          <nav aria-label="地圖內容分類" className="flex gap-1">
            {(Object.keys(TAB_LABELS) as RiftTab[]).map((t) => {
              const on = t === tab;
              return (
                <Tip key={t} label={TAB_LABELS[t]}>
                  <Link
                    href={tabHrefs[t]}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    aria-label={TAB_LABELS[t]}
                    onClick={() => setQuery("")}
                    // 選中原色亮起，其他變灰半透明（去背圖示，不加底色）。
                    className={`flex size-8 items-center justify-center rounded-full transition ${on ? "glow-on text-foreground" : "text-muted opacity-60 grayscale hover:opacity-100 hover:grayscale-0"}`}
                  >
                    {t === "runes" ? (
                      // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文系圖示（去背）
                      <img src={runeIcon} alt="" width={20} height={20} className="size-5" />
                    ) : t === "spells" ? (
                      <SummonerSpell size={18} />
                    ) : t === "rank" ? (
                      <span className="flex size-5 items-center justify-center">
                        <RankEmblem tier="challenger" height={20} />
                      </span>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element -- 用戶端召喚峽谷地圖圖示（去背）
                      <img src={RIFT_MAP_ICON} alt="" width={18} height={18} className="size-4.5" />
                    )}
                  </Link>
                </Tip>
              );
            })}
          </nav>
          <span className="flex size-8 items-center justify-center">
            <InfoTip align="right" label={NOTES[tab]} />
          </span>
        </span>
      </div>
      {tab === "rank" ? (
        <RankSection cutoffs={cutoffs} distribution={distribution} />
      ) : tab === "objectives" ? (
        <ObjectiveList query={q} />
      ) : tab === "spells" ? (
        spells ? (
          <SpellList spells={spells} query={q} />
        ) : (
          <Unavailable what="召喚師技能" />
        )
      ) : perks ? (
        q ? (
          <PerkSearch data={perks} query={q} />
        ) : (
          <RuneBuilder data={perks} initial={initialPage} />
        )
      ) : (
        <Unavailable what="符文" />
      )}
    </div>
  );
}

function Unavailable({ what }: { what: string }) {
  return (
    <p className="rounded-xl bg-surface p-6 text-sm text-muted">
      目前取不到{what}資料（Data Dragon 連不上且本機沒有快取），稍後再試。
    </p>
  );
}
