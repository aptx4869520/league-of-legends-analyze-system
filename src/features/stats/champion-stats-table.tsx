import Link from "next/link";
import { pct } from "@/lib/stats/rates";
import type { StatsResult } from "@/server/services/stats/stats-service";
import { WinRate } from "./win-rate";

/** 英雄列表的「數據」檢視：依 Presence 排序。 */
export function ChampionStatsTable({
  result,
  names,
  versionQuery,
}: {
  result: StatsResult;
  names: Map<string, { name: string; slug: string }>;
  versionQuery: string;
}) {
  if (result.games === 0) {
    return (
      <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
        此範圍尚無已匯入的比賽資料。
      </p>
    );
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full min-w-[40rem] text-sm">
        <caption className="sr-only">英雄職業賽數據</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="px-4 py-2 text-left font-normal">
              英雄
            </th>
            <th scope="col" className="px-4 py-2 text-right font-normal">
              Presence
            </th>
            <th scope="col" className="px-4 py-2 text-right font-normal">
              出場
            </th>
            <th scope="col" className="px-4 py-2 text-right font-normal">
              禁用
            </th>
            <th scope="col" className="px-4 py-2 text-left font-normal">
              勝率
            </th>
          </tr>
        </thead>
        <tbody>
          {result.champions.map((c) => {
            const n = names.get(c.championId);
            return (
              <tr key={c.championId} className="border-t border-border">
                <td className="px-4 py-2">
                  {n ? (
                    <Link href={`/champions/${n.slug}${versionQuery}`} className="hover:underline">
                      {n.name}
                    </Link>
                  ) : (
                    <span className="text-muted">#{c.championId}</span>
                  )}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{pct(c.presence)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{c.picks}</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {result.gamesWithBans ? c.bans : "—"}
                </td>
                <td className="px-4 py-2">
                  <WinRate value={c.winRate} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t border-border px-4 py-2 text-xs text-muted">
        共 {result.games} 局；禁用只來自 BP 看板紀錄（{result.gamesWithBans} 局）。勝率樣本少於 10
        局顯示「樣本不足」。
      </p>
    </div>
  );
}
