import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { Suspense } from "react";
import { loadCatalog } from "@/features/catalog/load";
import { RiftView, type RiftTab } from "@/features/rift/rift-view";
import { PageShell } from "@/features/shell/page-shell";
import { loadPerkData, loadRuneCatalog } from "@/server/services/catalog/rune-catalog";
import { readApexCutoffs } from "@/server/services/rankings/apex-cutoffs-service";
import { readRankDistribution } from "@/server/services/rankings/rank-distribution-service";

export const metadata: Metadata = { title: "地圖 · Wardlight" };

const TABS: readonly RiftTab[] = ["runes", "spells", "objectives", "rank"];
const LOCALE = "zh_TW";
/** 符文分頁的去背圖示：精準符文系（Data Dragon，經本機快取）。 */
const RUNE_TAB_ICON = "/ddragon/cdn/img/perk-images/Styles/7201_Precision.png";

/** 地圖內容（ADR-078）：符文、召喚師技能、地圖物件；資料在伺服器準備，搜尋與切換在 RiftView。 */
export default function RiftPage({ searchParams }: PageProps<"/rift">) {
  return (
    <PageShell>
      <h1 className="sr-only">地圖</h1>
      <Suspense fallback={<PageSkeleton />}>
        <RiftContent searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function RiftContent({ searchParams }: Pick<PageProps<"/rift">, "searchParams">) {
  const sp = await searchParams;
  const tab: RiftTab = TABS.includes(sp.tab as RiftTab) ? (sp.tab as RiftTab) : "runes";
  const { resolution, versionQuery } = await loadCatalog(searchParams);
  const version = resolution.version;
  const href = (t: RiftTab, extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ ...(t === "runes" ? {} : { tab: t }), ...extra });
    if (versionQuery && version) p.set("version", version);
    const q = p.toString();
    return q ? `/rift?${q}` : "/rift";
  };
  // 只載入目前分頁需要的資料。
  const perks = tab === "runes" && version ? await loadPerkData(version) : null;
  const spells = tab === "spells" && version ? await riftSpells(version) : null;
  const cutoffs = tab === "rank" ? readApexCutoffs() : null;
  const distribution = tab === "rank" ? readRankDistribution() : null;
  return (
    <div className="mt-3">
      <RiftView
        tab={tab}
        tabHrefs={{
          runes: href("runes"),
          spells: href("spells"),
          objectives: href("objectives"),
          rank: href("rank"),
        }}
        runeIcon={RUNE_TAB_ICON}
        perks={perks}
        initialPage={typeof sp.p === "string" ? sp.p : ""}
        spells={spells}
        cutoffs={cutoffs}
        distribution={distribution}
      />
    </div>
  );
}

/** 召喚峽谷（CLASSIC）可用的召喚師技能，同名只留一個，依冷卻排序。 */
async function riftSpells(version: string) {
  const catalog = await loadRuneCatalog(version, LOCALE);
  if (!catalog) return null;
  const seen = new Set<string>();
  return Object.values(catalog.spells)
    .filter((s) => s.modes.includes("CLASSIC"))
    .filter((s) => (seen.has(s.name) ? false : (seen.add(s.name), true)))
    .sort(
      (a, b) => Number(a.cooldown) - Number(b.cooldown) || a.name.localeCompare(b.name, "zh-Hant"),
    );
}
