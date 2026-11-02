import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { ROLE_LABELS, type Role } from "@/lib/domain/esports";
import { pct } from "@/lib/stats/rates";
import type { StatsResult } from "@/server/services/stats/stats-service";
import { CompetitionTabs } from "./competition-tabs";
import { WinRate } from "./win-rate";

/** 英雄詳情頁的職業賽數據（H-03）。 */
export function ChampionProStats({
  championId,
  slug,
  comp,
  result,
  versionQuery,
}: {
  championId: string;
  slug: string;
  comp: string | null;
  result: StatsResult;
  versionQuery: Record<string, string>;
}) {
  const s = result.champions.find((c) => c.championId === championId);
  const compName = comp ? SUPPORTED_COMPETITIONS.find((c) => c.id === comp)?.code : "全部賽事";
  return (
    <section aria-labelledby="pro-stats-heading" className="mt-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id="pro-stats-heading" className="text-sm text-muted">
          職業賽數據 · {compName}
        </h2>
        <CompetitionTabs basePath={`/champions/${slug}`} current={comp} extra={versionQuery} />
      </div>
      <div className="rounded-lg border border-border bg-surface p-4 text-sm">
        {result.games === 0 ? (
          <p className="text-muted">此範圍尚無已匯入的比賽資料。</p>
        ) : !s ? (
          <p className="text-muted">在 {result.games} 局已匯入比賽中未出場。</p>
        ) : (
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
            <dt className="text-muted">出場</dt>
            <dd className="tabular-nums">
              {s.picks} / {result.games} 局（{pct(s.pickRate)}）
            </dd>
            <dt className="text-muted">勝率</dt>
            <dd>
              <WinRate value={s.winRate} />
            </dd>
            <dt className="text-muted">禁用</dt>
            <dd className="tabular-nums">
              {result.gamesWithBans === 0 ? (
                <span className="text-muted">無 BP 紀錄</span>
              ) : (
                <>
                  {s.bans} / {result.gamesWithBans} 局（{pct(s.banRate)}）
                </>
              )}
            </dd>
            <dt className="text-muted">Presence</dt>
            <dd className="tabular-nums">{pct(s.presence)}</dd>
            <dt className="text-muted">位置</dt>
            <dd>
              {s.roles.map((r) => `${ROLE_LABELS[r.role as Role] ?? r.role} ${r.picks}`).join("、")}
            </dd>
          </dl>
        )}
        <p className="mt-3 text-xs text-muted">
          只計已匯入且已結束的對局；禁用只來自 BP 看板紀錄（{result.gamesWithBans} 局）。
        </p>
      </div>
    </section>
  );
}
