import Link from "next/link";
import { ChampionIcon } from "@/features/catalog/champion-icon";
import { Tip } from "@/features/common/tip";
import { MiniBar, RoleIcon } from "@/features/common/viz";
import { RankRow } from "@/features/rankings/rank-row";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import { PLATFORM_SHORT, tierLabel, type ProSoloqRow } from "@/lib/domain/pro-soloq";

/** 英雄數字 key → 圖示需要的資料。 */
export interface ChampionMeta {
  slug: string;
  version: string;
  image: string;
  name: string;
}

const HEAD = "px-2 py-0 font-normal";
const TOP_CHAMPIONS = 5;

/** OP.GG 的位置寫法與本機出賽紀錄的位置統一成 RoleIcon 的代稱。 */
const ROLE_KEY: Record<string, string> = {
  top: "top",
  jungle: "jungle",
  mid: "mid",
  middle: "mid",
  bot: "bot",
  adc: "bot",
  bottom: "bot",
  support: "support",
  utility: "support",
};
export const roleKey = (p: string | null) => (p ? (ROLE_KEY[p.toLowerCase()] ?? null) : null);

const rate = (w: number, n: number) => (n > 0 ? w / n : null);
/** 勝率只讓該注意的跳出來（UI_DESIGN 第 40 條）：60% 以上綠、45% 以下紅，其餘白色。 */
const rateTone = (r: number | null, n: number) =>
  r === null || n < 5 ? "text-muted" : r >= 0.6 ? "text-win" : r <= 0.45 ? "text-loss" : "";

function ago(iso: string | null, now: Date): string {
  if (!iso) return "—";
  const h = Math.floor((now.getTime() - Date.parse(iso)) / 3_600_000);
  if (h < 1) return "<1h";
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function Crest({ tier, size }: { tier: string | null; size: number }) {
  if (!tier) return <span style={{ width: size }} className="inline-block shrink-0" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 本機的段位徽章 SVG（CommunityDragon ranked-mini-crests）
    <img
      src={`/ranked-crests/${tier.toLowerCase()}.svg`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}

export function ProSoloqTableView({
  rows,
  champions,
  teams,
  logos,
  scopeLabel,
  days,
  now = new Date(),
}: {
  rows: ProSoloqRow[];
  champions: Record<string, ChampionMeta>;
  teams: Record<string, Team>;
  /** 隊伍 ID → Logo 網址（滑過時的隊伍色光暈）。 */
  logos: Record<string, string | null>;
  scopeLabel: string;
  days: number;
  now?: Date;
}) {
  const td = "px-2 py-1.5";
  return (
    <div
      data-region
      className="overflow-x-auto rounded-xl bg-surface min-[1280px]:overflow-visible"
    >
      <table className="w-full min-w-[52rem] table-fixed text-sm">
        <caption className="sr-only">Pro SoloQ · {scopeLabel}</caption>
        <colgroup>
          <col className="w-10" />
          <col />
          <col className="w-10" />
          <col className="w-56" />
          <col className="w-52" />
          <col className="w-72" />
          <col className="w-14" />
        </colgroup>
        <thead className="sticky top-14 z-20">
          <tr className="h-8 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
            <th scope="col" className={`${HEAD} text-right`}>
              #
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Player
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <span className="sr-only">Role</span>
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Rank
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Season
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              <Tip label={`近 ${days} 天的單排常用英雄（這一類的所有帳號合計）`} mode="float">
                <span>Champions · {days}d</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-right`}>
              <Tip label="最後一場單排距今" mode="float">
                <span>Last</span>
              </Tip>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const team = r.teamId ? (teams[r.teamId] ?? null) : null;
            const role = roleKey(r.position);
            const seasonGames = r.best.wins + r.best.losses;
            const seasonRate = rate(r.best.wins, seasonGames);
            const accountsTip = r.accounts
              .map(
                (a) =>
                  `${a.gameName}#${a.tagline} · ${PLATFORM_SHORT[a.platform] ?? a.platform} · ${
                    a.tier ? `${tierLabel(a.tier, a.division)} ${a.lp ?? 0} LP` : "Unranked"
                  } · ${a.wins}–${a.losses}`,
              )
              .join("\n");
            const name = (
              <>
                <TeamMark team={team} size={24} />
                <span className="min-w-0">
                  <span className="block truncate">{r.playerName}</span>
                  <span className="block truncate text-[0.6875rem] text-muted">
                    {team?.name ?? r.teamName}
                  </span>
                </span>
              </>
            );
            return (
              <RankRow
                key={`${r.teamName}-${r.playerName}`}
                logo={r.teamId ? (logos[r.teamId] ?? null) : null}
                search={[r.playerName, r.teamName, team?.code, ...r.accounts.map((a) => a.gameName)]
                  .filter(Boolean)
                  .join(" ")
                  .toLowerCase()}
              >
                <td className={`${td} text-right text-base font-semibold tabular-nums`}>{i + 1}</td>
                <td className={td}>
                  {r.playerId ? (
                    <Link
                      href={`/players/${r.playerId}`}
                      className="flex items-center gap-2.5 hover:text-accent"
                    >
                      {name}
                    </Link>
                  ) : (
                    <span className="flex items-center gap-2.5">{name}</span>
                  )}
                </td>
                <td className={`${td} text-center`}>
                  {role && (
                    <Tip label={role.toUpperCase()} mode="float">
                      <RoleIcon role={role} size={18} />
                    </Tip>
                  )}
                </td>
                <td className={`${td} overflow-hidden`}>
                  <Tip label={accountsTip} mode="float" className="block min-w-0">
                    <span className="flex min-w-0 items-center gap-2">
                      <Crest tier={r.best.tier} size={22} />
                      <span className="min-w-0">
                        <span className="block truncate tabular-nums">
                          {r.best.tier ? (
                            <>
                              <span className="font-semibold">
                                {tierLabel(r.best.tier, r.best.division)}
                              </span>{" "}
                              <span>{r.best.lp ?? 0} LP</span>
                            </>
                          ) : (
                            <span className="text-muted">Unranked</span>
                          )}
                        </span>
                        <span className="block truncate text-[0.6875rem] text-muted">
                          {PLATFORM_SHORT[r.best.platform] ?? r.best.platform} · {r.best.gameName}#
                          {r.best.tagline}
                          {r.accounts.length > 1 && ` · +${r.accounts.length - 1}`}
                        </span>
                      </span>
                    </span>
                  </Tip>
                </td>
                <td className={`${td} tabular-nums`}>
                  {seasonGames > 0 ? (
                    <span className="grid grid-cols-[5rem_3rem_minmax(0,1fr)] whitespace-nowrap items-center gap-1.5">
                      <span>
                        {r.best.wins}–{r.best.losses}
                      </span>
                      <span className={`text-xs ${rateTone(seasonRate, seasonGames)}`}>
                        {seasonRate === null ? "—" : `${(seasonRate * 100).toFixed(1)}%`}
                      </span>
                      <MiniBar
                        ratio={seasonRate}
                        className={seasonRate !== null && seasonRate >= 0.5 ? "bg-win" : "bg-loss"}
                        width="w-full"
                      />
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className={td}>
                  {r.champions.length === 0 ? (
                    <span className="text-xs text-muted">No games in {days}d</span>
                  ) : (
                    <span className="flex items-start gap-2">
                      {r.champions.slice(0, TOP_CHAMPIONS).map((c) => {
                        const meta = champions[c.championId];
                        const cr = rate(c.wins, c.games);
                        return (
                          <span key={c.championId} className="flex w-9 flex-col items-center">
                            {meta ? (
                              <ChampionIcon
                                slug={meta.slug}
                                version={meta.version}
                                src={meta.image}
                                name={meta.name}
                                size={28}
                                note={`${r.playerName} · ${c.games} G · ${c.wins}–${c.games - c.wins}`}
                              />
                            ) : (
                              <span className="size-7 rounded bg-surface-raised" />
                            )}
                            {/* 場次與勝率固定兩行，寬度不同也對齊。 */}
                            <span className="mt-0.5 text-[0.625rem] leading-tight tabular-nums text-muted">
                              {c.games}G
                            </span>
                            <span
                              className={`text-[0.625rem] leading-tight tabular-nums ${rateTone(cr, c.games) || "text-muted"}`}
                            >
                              {cr === null ? "" : `${Math.round(cr * 100)}%`}
                            </span>
                          </span>
                        );
                      })}
                      {r.games > 0 && (
                        <Tip
                          label={`近 ${days} 天 ${r.games} 場，${r.gameWins} 勝 ${r.games - r.gameWins} 敗`}
                          mode="float"
                        >
                          <span className="self-center text-[0.6875rem] tabular-nums text-muted">
                            {r.games}G
                          </span>
                        </Tip>
                      )}
                    </span>
                  )}
                </td>
                <td className={`${td} text-right text-xs tabular-nums text-muted`}>
                  {ago(r.lastPlayed, now)}
                </td>
              </RankRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
