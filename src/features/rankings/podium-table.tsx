/**
 * 各賽區戰隊的國際賽冠亞季軍次數（使用者 2026-11-26，排行頁右欄、賽區強度下面）。
 * 一張卡、上方用賽區 Logo 切換；表格一隊一列，欄位是 Worlds／MSI／First Stand／EWC（表頭賽事 Logo），
 * 每格依序為冠、亞、季次數（金、銀、銅色；0 淡灰），懸停看完整說明。伺服器端元件。
 */
import { Tip } from "@/features/common/tip";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { PODIUM_EVENTS, type RegionPodiums } from "@/server/services/esports/international-podiums";
import { ServerTabs } from "./server-tabs";

const TONES = ["text-kw-gold", "text-[light-dark(#7c8794,#aab4c0)]", "text-[#c47f45]"] as const;
const PLACES = ["冠軍", "亞軍", "季軍"] as const;

export function PodiumTable({ regions }: { regions: RegionPodiums[] }) {
  if (regions.length === 0) return null;
  return (
    <ServerTabs
      storageKey="lol.podiumRegion"
      ariaLabel="賽區"
      // 不放前導圖示，賽區 Logo 置中（使用者 2026-11-26）。
      lead={null}
      center
      tabs={regions.map((r) => ({
        key: r.league.id,
        title: r.league.code,
        label: <CompetitionMark competition={{ id: r.league.id }} size={20} />,
      }))}
      panes={regions.map((r) => (
        <table key={r.league.id} className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-muted [&>th]:!bg-transparent">
              <th scope="col" className="w-[4.5rem] pt-2 pb-1 text-left font-normal">
                <span className="sr-only">戰隊</span>
              </th>
              {PODIUM_EVENTS.map((e) => (
                // 賽事 Logo 往下貼近數字、和上方的賽區 Logo 拉開（使用者 2026-11-26）。
                <th key={e.id} scope="col" className="pt-2 pb-1 font-normal">
                  <Tip label={e.code} mode="float">
                    <span className="flex justify-center">
                      <CompetitionMark competition={{ id: e.id }} size={18} />
                    </span>
                  </Tip>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {r.teams.map((t) => (
              <tr key={t.team.id}>
                <th scope="row" className="py-2 text-left font-normal">
                  <span className="flex items-center gap-1.5">
                    <TeamMark team={t.team} size={18} />
                    <span className="truncate">{t.team.code}</span>
                  </span>
                </th>
                {PODIUM_EVENTS.map((e) => {
                  const c = t.counts[e.id];
                  const any = c.some((n) => n > 0);
                  return (
                    <td key={e.id} className="py-2 text-center tabular-nums">
                      {any ? (
                        <Tip
                          label={`${t.team.name} · ${e.code}：${c.map((n, i) => `${PLACES[i]} ${n}`).join("、")}`}
                          mode="float"
                        >
                          {/* 組內三個數字靠緊、字稍小，組與組之間的空白才拉得開（使用者 2026-11-26）。 */}
                          <span className="inline-flex gap-[3px] text-[0.8125rem]">
                            {c.map((n, i) => (
                              <span
                                key={i}
                                className={n > 0 ? `font-semibold ${TONES[i]}` : "text-muted/40"}
                              >
                                {n}
                              </span>
                            ))}
                          </span>
                        </Tip>
                      ) : (
                        <span aria-label="0" className="mx-auto block h-px w-3 bg-muted/40" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    />
  );
}
