import Link from "next/link";
import { GameImage } from "@/features/catalog/game-image";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { RoleIcon, roleName } from "@/features/common/viz";
import { championImageUrl } from "@/lib/catalog/images";
import { midpointTone, outlierMidpointTone } from "@/lib/stats/metric-tone";
import { pct } from "@/lib/stats/rates";
import type { MatchupRow } from "@/server/services/stats/stats-service";
import type { ChampionStatsName } from "./champion-stats-table";

const WR_STRONG = 0.1;
const LANE_STRONG = 0.1;
const GD_STRONG = 300;
const CSD_STRONG = 10;

const COLUMNS: ReadonlyArray<{ label: string; tip: string }> = [
  { label: "Games", tip: "這個對位的局數。" },
  { label: "WR", tip: "左邊英雄的勝率與勝敗場。" },
  { label: "Lane WR", tip: "左邊英雄 15 分鐘對位金錢領先的比例。" },
  { label: "GD@15", tip: "左邊英雄 15 分鐘對位金差的場均。" },
  { label: "CSD@15", tip: "左邊英雄 15 分鐘對位補刀差的場均。" },
  { label: "KDA", tip: "左邊英雄的 KDA。" },
  { label: "Opp KDA", tip: "右邊英雄的 KDA。" },
];

function Champ({
  id,
  names,
  versionQuery,
}: {
  id: string;
  names: Map<string, ChampionStatsName>;
  versionQuery: string;
}) {
  const n = names.get(id);
  if (!n) return <span className="text-muted">#{id}</span>;
  return (
    <Link
      href={`/champions/${n.slug}${versionQuery}`}
      className="flex min-w-0 items-center gap-2 hover:text-accent"
    >
      <GameImage src={championImageUrl(n.version, n.image)} alt="" label={n.name} size={26} />
      <span className="truncate">{n.name}</span>
    </Link>
  );
}

/**
 * Matchups：同路對位的數據。沒指定英雄時每組只列一次（左邊是勝率較高的一方）；
 * 指定英雄時左邊固定是該英雄。顏色只標該注意的（UI_DESIGN §1 第 40 條）。
 */
export function MatchupTable({
  rows,
  total,
  minGames,
  names,
  versionQuery,
}: {
  rows: readonly MatchupRow[];
  total: number;
  minGames: number;
  names: Map<string, ChampionStatsName>;
  versionQuery: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl bg-surface p-6">
        <NoteTip label={`此範圍沒有達到 ${minGames} 局的對位。`} />
      </div>
    );
  }
  const th = "px-2 py-2 font-normal";
  const td = "px-2 py-1.5 text-center tabular-nums whitespace-nowrap";
  return (
    <div className="overflow-x-auto rounded-xl bg-surface">
      <table className="w-full min-w-[56rem] text-sm">
        <caption className="sr-only">英雄對位數據</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className={`${th} text-center`}>
              Role
            </th>
            <th scope="col" className={`${th} text-left`}>
              Champion
            </th>
            <th scope="col" className={`${th} text-left`}>
              Opponent
            </th>
            {COLUMNS.map((col) => (
              <th key={col.label} scope="col" className={`${th} text-center whitespace-nowrap`}>
                <Tip label={col.tip} mode="float" side="bottom">
                  <span>{col.label}</span>
                </Tip>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={`${r.role}-${r.championId}-${r.opponentId}`}
              className="border-t border-border/60 hover-glow"
            >
              <td className="px-2 py-1.5">
                <span className="flex justify-center">
                  <Tip label={roleName(r.role)} mode="float">
                    <RoleIcon role={r.role} size={14} className="text-muted" />
                  </Tip>
                </span>
              </td>
              <td className="px-2 py-1.5">
                <Champ id={r.championId} names={names} versionQuery={versionQuery} />
              </td>
              <td className="px-2 py-1.5">
                <Champ id={r.opponentId} names={names} versionQuery={versionQuery} />
              </td>
              <td className={td}>{r.games}</td>
              <td className={td}>
                <span className="flex flex-col items-center gap-1 leading-none">
                  <span className={`${midpointTone(r.winRate, 0.5, WR_STRONG)}`}>
                    {pct(r.winRate, 0)}
                  </span>
                  <span className="text-[11px] text-muted">
                    ({r.wins}-{r.games - r.wins})
                  </span>
                </span>
              </td>
              <td className={td}>
                {r.laneWinRate === null ? (
                  <span className="text-muted">—</span>
                ) : (
                  <span className={outlierMidpointTone(r.laneWinRate, 0.5, LANE_STRONG)}>
                    {pct(r.laneWinRate, 0)}
                  </span>
                )}
              </td>
              <td className={td}>
                {r.gd15 === null ? (
                  <span className="text-muted">—</span>
                ) : (
                  <span className={outlierMidpointTone(r.gd15, 0, GD_STRONG)}>
                    {r.gd15 > 0 ? "+" : ""}
                    {Math.round(r.gd15)}
                  </span>
                )}
              </td>
              <td className={td}>
                {r.csd15 === null ? (
                  <span className="text-muted">—</span>
                ) : (
                  <span className={outlierMidpointTone(r.csd15, 0, CSD_STRONG)}>
                    {r.csd15 > 0 ? "+" : ""}
                    {r.csd15.toFixed(1)}
                  </span>
                )}
              </td>
              <td className={td}>{r.kda.toFixed(1)}</td>
              <td className={`${td} text-muted`}>{r.opponentKda.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex items-center gap-1.5 border-t border-border px-4 py-2 text-xs text-muted">
        {rows.length < total ? `${rows.length} / ${total} Matchups` : `${total} Matchups`}
        <InfoTip
          label={`只列 ${minGames} 局以上的同路對位，依局數排序。沒指定英雄時每組只列一次，左邊是勝率較高的一方；可在更多篩選指定英雄、調整最少場數。`}
        />
      </p>
    </div>
  );
}
