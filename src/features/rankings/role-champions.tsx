/**
 * 每日戰況右欄（使用者 2026-11-26，賽區強度下面）：每條路線「選用多、勝率也高」的前三隻英雄。
 * 做法：同一路線、期間內（跟著每日戰況的天數與賽區篩選）職業選手的單排對局合計，
 * 只算本站有選手紀錄的職業選手；先取場數前 12 名（夠熱門），再依勝率排、取前五；至少 3 場才列入。伺服器端元件。
 */
import { ChampionIcon } from "@/features/catalog/champion-icon";
import { RoleIcon } from "@/features/common/viz";
import type { Role } from "@/lib/domain/esports";
import { midpointTone } from "@/lib/stats/metric-tone";
import type { DailyBoard } from "@/server/services/soloq/pro-soloq-daily";
import type { ChampionStat } from "@/server/services/stats/stats-service";
import type { ChampionMeta } from "./pro-soloq-view";
import { Missing } from "@/features/common/missing";

const ROLES: Role[] = ["top", "jungle", "mid", "bot", "support"];
const ROLE_LABEL: Record<Role, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};
const POPULAR = 12;
const MIN_GAMES = 3;

export function RoleChampions({
  board,
  champions,
}: {
  board: DailyBoard;
  champions: Record<string, ChampionMeta>;
}) {
  const byRole = new Map<string, Map<string, { games: number; wins: number }>>();
  const roleGames = new Map<string, number>();
  for (const t of board.teams)
    for (const p of t.players) {
      // 只算職業選手（使用者 2026-11-26）：本站有選手紀錄的人，排除名單上的實況主等。
      if (!p.role || !p.playerId) continue;
      const m = byRole.get(p.role) ?? new Map();
      for (const c of p.champions) {
        const cur = m.get(c.championId) ?? { games: 0, wins: 0 };
        cur.games += c.games;
        cur.wins += c.wins;
        m.set(c.championId, cur);
      }
      byRole.set(p.role, m);
      roleGames.set(p.role, (roleGames.get(p.role) ?? 0) + p.games);
    }
  const groups = ROLES.map((role) => {
    const list = [...(byRole.get(role)?.entries() ?? [])]
      .map(([id, v]) => ({ id, ...v, rate: v.wins / v.games }))
      .filter((x) => x.games >= MIN_GAMES)
      .sort((a, b) => b.games - a.games)
      .slice(0, POPULAR)
      .sort((a, b) => b.rate - a.rate || b.games - a.games)
      .slice(0, 5);
    return { role, list, total: roleGames.get(role) ?? 0 };
  }).filter((g) => g.list.length > 0);
  if (groups.length === 0) return null;
  return (
    <div className="divide-y divide-border/50 rounded-xl bg-surface px-4 py-1">
      {groups.map((g) => (
        // 每路五隻（使用者 2026-11-26）：路線標題放上面，下面五格一排。
        <div key={g.role} className="py-3">
          <p className="mb-3 flex items-center gap-1.5 text-xs text-muted">
            <RoleIcon role={g.role} size={13} />
            {ROLE_LABEL[g.role]}
          </p>
          <span className="grid grid-cols-5 gap-1">
            {g.list.map((c) => {
              const meta = champions[c.id];
              const pct = Math.round(c.rate * 100);
              return (
                <span key={c.id} className="flex flex-col items-center gap-0.5">
                  {meta ? (
                    <ChampionIcon
                      slug={meta.slug}
                      version={meta.version}
                      src={meta.image}
                      name={meta.name}
                      size={30}
                      note={`${ROLE_LABEL[g.role]} · ${c.games} G（選用 ${g.total > 0 ? Math.round((c.games / g.total) * 100) : 0}%） · 勝率 ${pct}%`}
                    />
                  ) : (
                    <span className="size-7 rounded bg-surface-raised" />
                  )}
                  <span className="text-[0.625rem] leading-tight text-muted tabular-nums">
                    {c.games}G
                  </span>
                  <span
                    className={`text-[0.625rem] leading-tight tabular-nums ${midpointTone(pct, 50, 15)}`}
                  >
                    {pct}%
                  </span>
                </span>
              );
            })}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * 各路熱門 BP 前五（使用者 2026-11-26，Hot Picks 下面）：職業比賽的 BP%（被選、被禁或被 Fearless 鎖定的局數比例，
 * stats-service 的 presence），每隻英雄歸到它最常被選的路線，各路取 BP% 最高的五隻；附選用勝率。
 */
export function RoleBp({
  stats,
  champions,
}: {
  stats: ChampionStat[];
  champions: Record<string, ChampionMeta>;
}) {
  const byRole = new Map<string, ChampionStat[]>();
  for (const c of stats) {
    const main = [...c.roles].sort((a, b) => b.picks - a.picks)[0]?.role;
    if (!main) continue;
    byRole.set(main, [...(byRole.get(main) ?? []), c]);
  }
  const groups = ROLES.map((role) => ({
    role,
    list: [...(byRole.get(role) ?? [])].sort((a, b) => b.presence - a.presence).slice(0, 5),
  })).filter((g) => g.list.length > 0);
  if (groups.length === 0) return null;
  return (
    <div className="divide-y divide-border/50 rounded-xl bg-surface px-4 py-1">
      {groups.map((g) => (
        <div key={g.role} className="py-3">
          <p className="mb-3 flex items-center gap-1.5 text-xs text-muted">
            <RoleIcon role={g.role} size={13} />
            {ROLE_LABEL[g.role]}
          </p>
          <span className="grid grid-cols-5 gap-1">
            {g.list.map((c) => {
              const meta = champions[c.championId];
              const bp = Math.round(c.presence * 100);
              const wr = c.picks > 0 ? Math.round((c.wins / c.picks) * 100) : null;
              return (
                <span key={c.championId} className="flex flex-col items-center gap-0.5">
                  {meta ? (
                    <ChampionIcon
                      slug={meta.slug}
                      version={meta.version}
                      src={meta.image}
                      name={meta.name}
                      size={30}
                      note={`BP ${bp}% · 選 ${c.picks} 次、禁 ${c.bans} 次 · 勝率 ${wr ?? "–"}%（${c.games} 局）`}
                    />
                  ) : (
                    <span className="size-7 rounded bg-surface-raised" />
                  )}
                  <span className="text-[0.625rem] leading-tight font-semibold text-foreground/85 tabular-nums">
                    {bp}%
                  </span>
                  <span
                    className={`text-[0.625rem] leading-tight tabular-nums ${wr === null ? "text-muted" : midpointTone(wr, 50, 15)}`}
                  >
                    {wr === null ? <Missing /> : `${wr}%`}
                  </span>
                </span>
              );
            })}
          </span>
        </div>
      ))}
    </div>
  );
}
