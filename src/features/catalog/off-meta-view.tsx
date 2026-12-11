import type { ReactNode } from "react";
import { championImageUrl, itemImageUrl } from "@/lib/catalog/images";
import type { Champion, Item } from "@/lib/domain/catalog";
import { InfoTip } from "@/features/common/tip";
import type { OffMetaSnapshot } from "@/lib/stats/build-paths";
import { OffMetaMap } from "./off-meta-map";

const day = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Taipei",
  month: "numeric",
  day: "numeric",
});

/** 英雄列表的 Off-meta 檢視（ADR-518）：把事先算好的快照畫成探索圖。 */
export function OffMetaView({
  snapshot,
  champions,
  items,
  versionQuery,
  actions,
}: {
  snapshot: OffMetaSnapshot | null;
  champions: Champion[];
  items: Item[];
  versionQuery: string;
  actions: ReactNode;
}) {
  const championById = new Map(champions.map((c) => [c.id, c]));
  const itemById = new Map(items.map((i) => [i.id, i]));
  const version = versionQuery ? `&${versionQuery.slice(1)}` : "";
  const points = (snapshot?.entries ?? []).flatMap((e) => {
    const c = championById.get(e.championId);
    if (!c) return [];
    return [
      {
        id: `${e.championId}-${e.path}`,
        name: c.name,
        image: championImageUrl(c.version, c.image),
        href: `/champions/${c.slug}?src=soloq&win=14d&path=${e.path}${version}`,
        path: e.path,
        games: e.games,
        wins: e.wins,
        share: e.share,
        core: e.core.map((id) => {
          const item = itemById.get(id);
          return {
            id,
            name: item?.name ?? id,
            image: item ? itemImageUrl(item.version, item.image) : null,
          };
        }),
      },
    ];
  });
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        {snapshot && (
          <span className="text-xs text-muted tabular-nums">
            {day.format(new Date(snapshot.from))}–{day.format(new Date(snapshot.to))}
            <span className="mx-1">｜</span>
            {snapshot.matches.toLocaleString()} Games
          </span>
        )}
        <span className="-mr-2 ml-auto flex items-center gap-1">{actions}</span>
      </div>
      <section className="rounded-xl bg-surface p-4">
        <h2 className="section-label mb-2 flex min-h-9 items-center gap-1.5 text-sm text-muted">
          Off-meta Builds<span className="section-sub">冷門流派</span>
          <InfoTip label="同一隻英雄裡使用率 15% 以下、至少 30 場的出裝流派。頭像越大場數越多，越靠左越少人玩。" />
        </h2>
        {points.length > 0 ? (
          <OffMetaMap points={points} />
        ) : (
          <p className="py-10 text-center text-sm text-muted">
            單排對局還不夠，暫時沒有可列的流派。
          </p>
        )}
      </section>
    </>
  );
}
