import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { connection } from "next/server";
import { Suspense } from "react";
import { PatchBoard } from "@/features/catalog/patch-board";
import { FilterMenu } from "@/features/common/filter-menu";
import { RefreshCw, ScrollText } from "@/features/common/icons";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { PageShell } from "@/features/shell/page-shell";
import {
  championImageUrl,
  itemImageUrl,
  localDdragonUrl,
  spellImageUrl,
} from "@/lib/catalog/images";
import { mapObjectIcon, summonerSpellKey } from "@/lib/catalog/patch-icons";
import type { Item } from "@/lib/domain/catalog";
import { LEAGUE_ICON, minimapIcon } from "@/features/common/game-icons";
import type { BoardEntity } from "@/features/catalog/patch-board";
import { formatDateTime } from "@/lib/format";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { readPatchNotes, type PatchEntity } from "@/server/services/catalog/patch-notes-service";

export const metadata: Metadata = { title: "改版 · Wardlight" };

/**
 * 改版頁（ADR-056）：官方台服 patch notes 的英雄與道具改動（近 12 個版本，`npm run sync:patches`）。
 * 版本用下拉選單切換；依加強／削弱／調整／重製分類只列圖示，點圖示在右側面板看完整改動（PatchBoard）。
 * 公告首圖當成極淡的整頁背景；官方「版本概要」總覽圖從標題列的圖示展開。
 */
export default function PatchesPage(props: PageProps<"/patches">) {
  return (
    <PageShell className="backdrop-glass">
      <Suspense fallback={<PageSkeleton className="" />}>
        <Patches searchParams={props.searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function Patches({ searchParams }: Pick<PageProps<"/patches">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const notes = readPatchNotes();
  const note = notes.find((n) => n.version === sp.v) ?? notes[0];
  const catalog = getCatalogService();
  const version = catalog.status().activePatch?.version ?? null;
  // 本機 Data Dragon 有這位英雄才用站內頭像（可懸停看卡片）；新英雄或還沒同步的版本改用官方說明附的圖。
  const known = new Set(version ? catalog.champions(version).map((c) => c.slug) : []);
  const items = version ? catalog.items(version) : [];
  return (
    <>
      {note?.heroImage && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element -- 官方公告首圖，只當背景 */}
          <img src={note.heroImage} alt="" className="size-full object-cover opacity-[0.07]" />
          <div className="absolute inset-0 bg-gradient-to-b from-background/40 via-transparent to-background" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="sr-only">改版</h1>
        {note && (
          <FilterMenu
            label="Patch"
            icon={<ScrollText size={13} aria-hidden="true" />}
            items={notes.map((n) => ({
              key: n.version,
              label: `${n.version}${n.publishedAt ? ` · ${formatDateTime(n.publishedAt).slice(0, 5)}` : ""}`,
              href: `/patches?v=${n.version}`,
              active: n.version === note.version,
            }))}
          />
        )}
        {note?.overviewImage && (
          <details className="group/overview relative">
            <summary className="flex cursor-pointer list-none items-center text-muted hover:text-foreground group-open/overview:text-warn [&::-webkit-details-marker]:hidden">
              {/* 英雄聯盟徽章＋右下角循環箭頭（版本更新）；原本的圖片圖示像「上傳圖片」（使用者 2026-11-05）。 */}
              <Tip label="版本概要圖（官方）" mode="float">
                <span className="relative inline-flex size-5 items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 遊戲用戶端的英雄聯盟徽章 */}
                  <img
                    src={LEAGUE_ICON}
                    alt=""
                    width={18}
                    height={19}
                    className="h-[19px] w-[18px]"
                  />
                  <RefreshCw
                    size={9}
                    strokeWidth={3}
                    aria-hidden="true"
                    className="absolute -right-1 -bottom-0.5 rounded-full bg-background p-px"
                  />
                </span>
              </Tip>
              <span className="sr-only">版本概要圖</span>
            </summary>
            <div className="absolute left-0 top-full z-30 mt-2 w-[min(56rem,calc(100vw-2rem))] overflow-hidden rounded-lg shadow-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element -- 官方版本概要圖 */}
              <img src={note.overviewImage} alt={`${note.version} 版本概要`} className="w-full" />
            </div>
          </details>
        )}
        {note && (
          <span className="ml-auto flex items-center gap-2 text-xs text-muted">
            <a
              href={note.url}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground"
            >
              {/* 連到 Riot 官方改版說明，用官方英文名稱 Patch Notes（UI_DESIGN 第 36 條，使用者 2026-11-06）。 */}
              Patch Notes
            </a>
            <InfoTip
              align="right"
              label={`來源：英雄聯盟台服官網 ${note.version} 版本更新說明（個人非商用，ADR-056）。只整理「英雄」「道具」「符文」「召喚師技能」「系統」段落，其他模式與造型請看官方原文。顏色依數值前後平均判斷（冷卻、消耗、價格變大算削弱），僅供快速瀏覽。取得時間 ${formatDateTime(note.fetchedAt)}；npm run sync:patches 更新。`}
            />
          </span>
        )}
      </div>
      {!note ? (
        <div className="mt-6">
          <NoteTip label="尚未同步改版說明。執行 npm run sync:patches 取得近 12 個版本（約半年）。" />
        </div>
      ) : (
        <div className="mt-5">
          <PatchBoard
            key={note.version}
            entities={[...note.champions, ...note.items, ...(note.others ?? [])].map((e, i) =>
              toBoardEntity(e, i, version, known, items),
            )}
          />
        </div>
      )}
    </>
  );
}

/**
 * 官方項目轉成看板項目，並補圖（使用者 2026-11-04：每項都要有圖）：
 * - 英雄：本機 Data Dragon 有才用站內頭像（可懸停看卡片），否則用官方說明附的圖；
 * - 道具：官方附圖；沒有時用本機道具資料裡名稱被提到的那件（例如「世界地圖與符文指針」→ 世界地圖）；
 * - 符文、召喚師技能歸「符文與召喚師技能」；系統段落提到召喚師技能（傳送、打野夥伴→重擊）的也歸這類，
 *   其他歸「地圖物件與系統」，用小地圖圖示或路線圖示（`patch-icons.ts`）。
 */
function toBoardEntity(
  e: PatchEntity,
  i: number,
  version: string | null,
  known: Set<string>,
  items: Item[],
): BoardEntity {
  const base = {
    id: `${e.kind}-${e.key ?? e.name}-${i}`,
    name: e.name,
    href: null,
    summary: e.summary,
    groups: e.groups.map((g) => ({ ...g, icon: localDdragonUrl(g.icon) })),
  };
  if (e.kind === "champion") {
    const local = e.key && version && known.has(e.key);
    return {
      ...base,
      kind: "champion",
      icon: local ? championImageUrl(version, `${e.key}.png`) : localDdragonUrl(e.image),
      href: e.key ? `/champions/${e.key}` : null,
    };
  }
  if (e.kind === "item") {
    const mentioned = localDdragonUrl(e.image)
      ? null
      : items
          .filter((it) => e.name.includes(it.name))
          .sort((a, b) => b.name.length - a.name.length)[0];
    const id = e.key ?? mentioned?.id ?? null;
    return {
      ...base,
      kind: "item",
      icon:
        localDdragonUrl(e.image) ??
        (mentioned && version ? itemImageUrl(version, mentioned.image) : null),
      href: id ? `/items/${id}` : null,
    };
  }
  if (e.kind === "rune" || e.kind === "spell")
    return { ...base, kind: "rune", icon: localDdragonUrl(e.image) };
  const spell = summonerSpellKey(e.name);
  if (spell) {
    return {
      ...base,
      kind: "rune",
      icon: localDdragonUrl(e.image) ?? (version ? spellImageUrl(version, `${spell}.png`) : null),
    };
  }
  const mapIcon = mapObjectIcon(e.name);
  return {
    ...base,
    kind: "map",
    icon:
      localDdragonUrl(e.image) ??
      (mapIcon && "minimap" in mapIcon ? minimapIcon(mapIcon.minimap) : null),
    role: mapIcon && "role" in mapIcon ? mapIcon.role : null,
    iconFramed: !localDdragonUrl(e.image),
  };
}
