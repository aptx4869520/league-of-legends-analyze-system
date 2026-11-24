import Link from "next/link";
import { Trophy, Award } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { Panel } from "@/features/shell/page-shell";
import type { TeamHonor, TeamPlacement } from "@/server/services/esports/team-service";

/** 冠亞季的獎盃顏色：金（站內暗黃色）、銀、銅。 */
const MEDAL = {
  1: { tone: "text-kw-gold", name: "Champion" },
  2: { tone: "text-[#aab4c0]", name: "Runner-up" },
  3: { tone: "text-[#c47f45]", name: "3rd Place" },
} as const;

/** 全站的金銀銅獎盃都用這個元件；光芒跟著圖示本身的顏色（currentColor，使用者 2026-11-06）。 */
export function MedalTrophy({ place, size = 16 }: { place: 1 | 2 | 3; size?: number }) {
  return (
    <Trophy
      size={size}
      aria-hidden="true"
      className={`shrink-0 [filter:drop-shadow(0_0_3px_color-mix(in_srgb,currentColor_45%,transparent))] ${MEDAL[place].tone}`}
    />
  );
}

/**
 * 賽事歷程的名次（接在賽事名稱後）：最終名次前三名用金銀銅獎盃（名稱懸停出現），其餘顯示「第 N」；
 * 例行賽排名（同分段另有季後賽）加 Regular 前綴（官方用語 Regular Season）並調淡，與最終名次區分。
 */
export function PlacementMark({ placement }: { placement: TeamPlacement | null }) {
  // 緊接在賽事名稱後面，沒有名次時不留佔位符號。
  if (!placement) return null;
  const { place, placeNumber: n, decisive } = placement;
  if (decisive && n !== null && n <= 3) {
    const medal = n as 1 | 2 | 3;
    const label = place.includes("-") ? `${MEDAL[medal].name} (tied ${place})` : MEDAL[medal].name;
    return (
      <Tip label={label} mode="float" nowrap align="right">
        <MedalTrophy place={medal} />
      </Tip>
    );
  }
  if (n === null) return <span className="text-muted">{place === "Q" ? "晉級" : place}</span>;
  return (
    <span className={`tabular-nums ${decisive ? "" : "text-muted"}`}>
      {decisive ? "" : "Regular "}#{place}
    </span>
  );
}

/**
 * 榮譽區塊（全球排行下方）：每個賽事一列，Logo 後接冠亞季獎盃與次數；懸停次數看年份，點年份篩選該分段。
 */
export function HonorsCard({
  honors,
  href,
}: {
  honors: TeamHonor[];
  href: (key: string) => string;
}) {
  const byCompetition = new Map<string, TeamHonor[]>();
  for (const h of honors) {
    const list = byCompetition.get(h.competition.id) ?? [];
    list.push(h);
    byCompetition.set(h.competition.id, list);
  }
  return (
    // 標題放卡片外，與其他側欄區塊一致（Panel）。
    <Panel label="Honors" sub="榮譽" id="honors-heading" icon={Award}>
      <ul className="space-y-2.5 text-sm">
        {[...byCompetition.values()].map((list) => (
          <li key={list[0].competition.id} className="flex items-start gap-3">
            <Tip label={list[0].competition.code} mode="float">
              <CompetitionMark competition={list[0].competition} size={22} />
            </Tip>
            <div className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1">
              {list.map((h) => (
                <details key={h.place} className="group">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 tabular-nums [&::-webkit-details-marker]:hidden">
                    <MedalTrophy place={h.place} />
                    <span className="font-semibold">×{h.items.length}</span>
                  </summary>
                  <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted">
                    {h.items.map((i) => (
                      <Link key={i.key} href={href(i.key)} className="hover:text-foreground">
                        {i.label}
                      </Link>
                    ))}
                  </span>
                </details>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
