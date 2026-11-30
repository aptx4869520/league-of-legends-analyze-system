/**
 * 職業選手的單排段位組成（使用者 2026-11-26，排行頁右欄、賽區強度下面）：
 * - 依伺服器分開、一張卡上方切換伺服器（段位門檻各伺服器不同，只比較同一個伺服器上的賽區）：每個賽區一條段位堆疊條（比例）＋
 *   改成只有各段位的徽章與人數（B，使用者 2026-11-26：堆疊條太花）。每位選手取他在該伺服器上段位最高的帳號；少於 3 人的賽區不列。資料跟著主表的篩選（本地／國際伺服器、賽區、路線、賽事）。
 * - 段位比例表：每個賽區一列，各段位佔該賽區選手的百分比（每位選手取所有伺服器裡段位最高的帳號）。
 * 伺服器端元件。
 */
import Link from "next/link";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import { midpointTone, topRankTone } from "@/lib/stats/metric-tone";
import type { ReactNode } from "react";
import { Tip } from "@/features/common/tip";
import { PLATFORM_SHORT, type ProSoloqRow } from "@/lib/domain/pro-soloq";
import { RankEmblem } from "./rank-emblem";
import { ServerTabs } from "./server-tabs";

type Bucket = "CHALLENGER" | "GRANDMASTER" | "MASTER" | "DIAMOND" | "LOWER";
const BUCKETS: Array<{ key: Bucket; label: string; short: string; bar: string; tier: string }> = [
  {
    key: "CHALLENGER",
    label: "Challenger",
    short: "C",
    bar: "from-[#f4d36b] to-[#e0a92e]",
    tier: "CHALLENGER",
  },
  {
    key: "GRANDMASTER",
    label: "Grandmaster",
    short: "GM",
    bar: "from-[#e86a6a] to-[#c2414b]",
    tier: "GRANDMASTER",
  },
  {
    key: "MASTER",
    label: "Master",
    short: "M",
    bar: "from-[#b77be6] to-[#8a4fc4]",
    tier: "MASTER",
  },
  {
    key: "DIAMOND",
    label: "Diamond",
    short: "D",
    bar: "from-[#6aa4f0] to-[#3f73c8]",
    tier: "DIAMOND",
  },
  {
    key: "LOWER",
    label: "Emerald 以下",
    short: "E-",
    bar: "from-[#5ccf9a] to-[#2f9a6b]",
    tier: "EMERALD",
  },
];
const RANK: Record<string, number> = {
  CHALLENGER: 9,
  GRANDMASTER: 8,
  MASTER: 7,
  DIAMOND: 6,
  EMERALD: 5,
  PLATINUM: 4,
  GOLD: 3,
  SILVER: 2,
  BRONZE: 1,
  IRON: 0,
};
const bucketOf = (tier: string): Bucket =>
  tier === "CHALLENGER" || tier === "GRANDMASTER" || tier === "MASTER" || tier === "DIAMOND"
    ? tier
    : "LOWER";

type Counts = Record<Bucket, number>;
const empty = (): Counts => ({ CHALLENGER: 0, GRANDMASTER: 0, MASTER: 0, DIAMOND: 0, LOWER: 0 });
const total = (c: Counts) => BUCKETS.reduce((s, b) => s + c[b.key], 0);

/** 每位選手（賽區＋名字）在 platform（省略＝全部伺服器）上段位最高的帳號的段位。 */
function bestTiers(rows: ProSoloqRow[], platform?: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>(); // league → player → tier
  for (const r of rows) {
    if (!r.leagueSlug) continue;
    for (const a of r.accounts) {
      if (!a.tier || (platform && a.platform !== platform)) continue;
      const byPlayer = out.get(r.leagueSlug) ?? new Map<string, string>();
      const prev = byPlayer.get(r.playerName);
      if (!prev || (RANK[a.tier] ?? -1) > (RANK[prev] ?? -1)) byPlayer.set(r.playerName, a.tier);
      out.set(r.leagueSlug, byPlayer);
    }
  }
  return out;
}

function countsOf(tiers: Map<string, string>): Counts {
  const c = empty();
  for (const t of tiers.values()) c[bucketOf(t)]++;
  return c;
}

export interface TierMixLeague {
  slug: string;
  name: string;
  mark: ReactNode;
}

const MIN_PLAYERS = 3;

export function TierMixByServer({
  rows,
  leagues,
}: {
  /** 本地與海外兩類的列合併（同一位選手可能出現兩次，帳號各自不同）。 */
  rows: ProSoloqRow[];
  leagues: TierMixLeague[];
}) {
  const platforms = [...new Set(rows.flatMap((r) => r.accounts.map((a) => a.platform)))];
  const cards = platforms
    .map((platform) => {
      const byLeague = bestTiers(rows, platform);
      const list = leagues
        .map((l) => ({ league: l, counts: countsOf(byLeague.get(l.slug) ?? new Map()) }))
        .filter((x) => total(x.counts) >= MIN_PLAYERS)
        .sort((a, b) => total(b.counts) - total(a.counts));
      return { platform, list, players: list.reduce((s, x) => s + total(x.counts), 0) };
    })
    // 篩選單一賽區時每個伺服器只剩一個賽區，仍然要顯示（使用者 2026-11-26：跟著篩選變）。
    .filter((c) => c.list.length >= 1)
    .sort((a, b) => b.players - a.players);
  if (cards.length === 0) return null;
  // 一張卡、上方切換伺服器（使用者 2026-11-26），預設人數最多的伺服器。
  return (
    <ServerTabs
      tabs={cards.map((c) => ({
        key: c.platform,
        label: PLATFORM_SHORT[c.platform] ?? c.platform,
        players: c.players,
      }))}
      panes={cards.map((c) => (
        <ul key={c.platform} className="divide-y divide-border/50">
          {c.list.map(({ league, counts }) => {
            const n = total(counts);
            // 每個段位欄位裡人數最多的賽區暗黃（使用者 2026-11-26，同數並列都標）。
            const isTop = (k: Bucket) =>
              counts[k] > 0 && counts[k] === Math.max(...c.list.map((x) => x.counts[k]));
            return (
              // B 版（使用者 2026-11-26：堆疊條太花）：一個賽區一行、行與行之間淡分隔線，名字後面是固定五格的徽章＋人數，
              // 同一段位在每個賽區都落在同一欄，0 人留白；懸停看百分比，總人數在賽區名字的懸停。
              <li
                key={league.slug}
                className="flex items-center gap-2 py-2 text-sm first:pt-0 last:pb-0"
              >
                <Tip label={`${league.name} ${n} 人`} mode="float">
                  <span className="flex w-[4.5rem] shrink-0 items-center gap-1.5">
                    {league.mark}
                    <span className="truncate">{league.name}</span>
                  </span>
                </Tip>
                {/* 只列鑽石以上四格（使用者 2026-11-26：不要翡翠以下，欄距才寬鬆、兩位數不擠到下一格）。 */}
                {/* 四個段位固定出現（使用者 2026-11-26：切換伺服器時徽章不要跳位置）：0 人的暗掉、不拿掉。 */}
                <span className="grid flex-1 grid-cols-4 justify-items-center">
                  {BUCKETS.filter((b) => b.key !== "LOWER").map((b) => {
                    const c = counts[b.key];
                    return (
                      <Tip
                        key={b.key}
                        label={`${b.label} ${c} 人（${Math.round((c / n) * 100)}%）`}
                        mode="float"
                      >
                        <span
                          className={`inline-flex items-center gap-0.5 text-xs tabular-nums ${c === 0 ? "opacity-25" : ""}`}
                        >
                          <RankEmblem tier={b.tier} height={12} />
                          <span
                            className={
                              c === 0
                                ? "text-muted"
                                : isTop(b.key)
                                  ? "font-semibold text-accent"
                                  : ""
                            }
                          >
                            {c}
                          </span>
                        </span>
                      </Tip>
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      ))}
    />
  );
}

/** 段位比例表：每個賽區各段位佔多少％（每位選手取所有伺服器裡段位最高的帳號）。 */
export function TierShareTable({
  rows,
  leagues,
}: {
  rows: ProSoloqRow[];
  leagues: TierMixLeague[];
}) {
  const byLeague = bestTiers(rows);
  const list = leagues
    .map((l) => ({ league: l, counts: countsOf(byLeague.get(l.slug) ?? new Map()) }))
    .filter((x) => total(x.counts) >= MIN_PLAYERS);
  if (list.length === 0) return null;
  // 每欄最高的比例暗黃（UI 第 40 條：只讓值得注意的跳出來）。
  const best = Object.fromEntries(
    BUCKETS.map((b) => [b.key, Math.max(...list.map((x) => x.counts[b.key] / total(x.counts)))]),
  ) as Record<Bucket, number>;
  return (
    <div className="rounded-xl bg-surface px-3 py-3">
      <table className="w-full table-fixed text-sm">
        <thead>
          {/* 表頭只有徽章，不要全站表頭底色（使用者 2026-11-26）。 */}
          <tr className="text-muted [&>th]:!bg-transparent">
            <th scope="col" className="w-[4.5rem] pb-2 text-left font-normal">
              <span className="sr-only">賽區</span>
            </th>
            {BUCKETS.map((b) => (
              <th key={b.key} scope="col" className="pb-2 font-normal">
                <Tip label={b.label} mode="float">
                  <span className="flex justify-center">
                    <RankEmblem tier={b.tier} height={16} />
                  </span>
                </Tip>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map(({ league, counts }) => {
            const n = total(counts);
            return (
              <tr key={league.slug} className="border-t border-border/60">
                <th scope="row" className="py-2 text-left font-normal">
                  <span className="flex items-center gap-1.5">
                    {league.mark}
                    <span className="truncate">{league.name}</span>
                  </span>
                </th>
                {BUCKETS.map((b) => {
                  const v = counts[b.key] / n;
                  return (
                    <td
                      key={b.key}
                      className={`py-2 text-center tabular-nums ${
                        counts[b.key] === 0
                          ? "text-muted/50"
                          : v === best[b.key]
                            ? "font-semibold text-accent"
                            : "text-foreground/85"
                      }`}
                    >
                      {/* 0 人畫一條正中間的細線（使用者 2026-11-26：文字「–」看起來沒對齊）。 */}
                      {counts[b.key] === 0 ? (
                        <span aria-label="0" className="mx-auto block h-px w-3 bg-current" />
                      ) : (
                        // 數字與 % 分開、% 縮小變淡（使用者 2026-11-26：欄距太擠，空間不夠可以縮小）。
                        <span className="text-[0.8125rem]">
                          {Math.round(v * 100)}
                          <span className="ml-px text-[0.625rem] text-muted">%</span>
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 單排勝率前五（使用者 2026-11-26，Pro SoloQ 右欄、段位組成上面）：本季牌位最高帳號的勝率，
 * 本季至少 MIN_SEASON_GAMES 場才列入（場數太少的高勝率沒意義）；同一位選手只取一次。
 */
const MIN_SEASON_GAMES = 100;

export function SoloqWinLeaders({
  rows,
  teams,
}: {
  rows: ProSoloqRow[];
  teams: Record<string, Team>;
}) {
  const seen = new Set<string>();
  const list = rows
    .filter((r) => {
      const key = `${r.teamName}|${r.playerName}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return r.best.wins + r.best.losses >= MIN_SEASON_GAMES;
    })
    .map((r) => {
      const games = r.best.wins + r.best.losses;
      return { r, games, rate: r.best.wins / games };
    })
    .sort((a, b) => b.rate - a.rate || b.games - a.games)
    .slice(0, 5);
  if (list.length === 0) return null;
  return (
    <ol className="space-y-1.5 rounded-xl bg-surface px-4 py-3">
      {list.map(({ r, games, rate }, i) => {
        const pct = Math.round(rate * 100);
        const team = r.teamId ? (teams[r.teamId] ?? null) : null;
        const name = <span className="min-w-0 flex-1 truncate">{r.playerName}</span>;
        return (
          <li
            key={`${r.teamName}-${r.playerName}`}
            className="flex items-center gap-2.5 text-[0.9375rem]"
          >
            <span className={`w-3.5 text-sm font-semibold tabular-nums ${topRankTone(i + 1)}`}>
              {i + 1}
            </span>
            <TeamMark team={team} size={18} />
            {r.playerId ? (
              <Link
                href={`/players/${r.playerId}`}
                className="flex min-w-0 flex-1 hover:text-accent"
              >
                {name}
              </Link>
            ) : (
              name
            )}
            <Tip
              label={`本季單排 ${r.best.wins} 勝 ${r.best.losses} 敗（${games} 場，牌位最高的帳號 ${r.best.gameName}）`}
              mode="float"
              align="right"
            >
              <span className={`text-sm font-semibold tabular-nums ${midpointTone(pct, 50, 8)}`}>
                {pct}%
              </span>
            </Tip>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * LP 前五（使用者 2026-11-26，Pro SoloQ 右欄、勝率前五上面）：牌位最高帳號的段位與 LP，
 * 先比段位再比 LP（同主表的排序），跟著主表的篩選；同一位選手只取一次。
 */
const TIER_RANK: Record<string, number> = {
  CHALLENGER: 9,
  GRANDMASTER: 8,
  MASTER: 7,
  DIAMOND: 6,
  EMERALD: 5,
  PLATINUM: 4,
  GOLD: 3,
  SILVER: 2,
  BRONZE: 1,
  IRON: 0,
};

export function SoloqLpLeaders({
  rows,
  teams,
}: {
  rows: ProSoloqRow[];
  teams: Record<string, Team>;
}) {
  const seen = new Set<string>();
  const list = rows
    .filter((r) => {
      const key = `${r.teamName}|${r.playerName}`;
      if (seen.has(key) || !r.best.tier) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        (TIER_RANK[b.best.tier!] ?? -1) - (TIER_RANK[a.best.tier!] ?? -1) ||
        (b.best.lp ?? 0) - (a.best.lp ?? 0),
    )
    .slice(0, 5);
  if (list.length === 0) return null;
  return (
    <ol className="space-y-1.5 rounded-xl bg-surface px-4 py-3">
      {list.map((r, i) => {
        const team = r.teamId ? (teams[r.teamId] ?? null) : null;
        const name = <span className="min-w-0 flex-1 truncate">{r.playerName}</span>;
        return (
          <li
            key={`${r.teamName}-${r.playerName}`}
            className="flex items-center gap-2.5 text-[0.9375rem]"
          >
            <span className={`w-3.5 text-sm font-semibold tabular-nums ${topRankTone(i + 1)}`}>
              {i + 1}
            </span>
            <TeamMark team={team} size={18} />
            {r.playerId ? (
              <Link
                href={`/players/${r.playerId}`}
                className="flex min-w-0 flex-1 hover:text-accent"
              >
                {name}
              </Link>
            ) : (
              name
            )}
            <Tip
              label={`${r.best.gameName} · ${PLATFORM_SHORT[r.best.platform] ?? r.best.platform} · ${r.best.tier} ${r.best.lp ?? 0} LP`}
              mode="float"
              align="right"
            >
              <span className="flex items-center gap-1 text-sm font-semibold tabular-nums">
                <RankEmblem tier={r.best.tier} height={14} />
                {(r.best.lp ?? 0).toLocaleString("en-US")}
              </span>
            </Tip>
          </li>
        );
      })}
    </ol>
  );
}
