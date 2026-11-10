import Link from "next/link";
import { ChampionIcon } from "@/features/catalog/champion-icon";
import { Tip } from "@/features/common/tip";
import { RoleIcon } from "@/features/common/viz";
import { CompareToggle } from "@/features/compare/compare-select";
import { RankRow } from "@/features/rankings/rank-row";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import {
  dailyPlayerAnchor,
  PLATFORM_SHORT,
  previousRanks,
  tierLabel,
  type ProSoloqRow,
} from "@/lib/domain/pro-soloq";
import { RankMovement } from "./rank-movement";
import { RankEmblem } from "./rank-emblem";

/** 英雄數字 key → 圖示需要的資料。 */
export interface ChampionMeta {
  slug: string;
  version: string;
  image: string;
  name: string;
}

/** 表頭標題置中；Player 靠左、對齊隊伍 Logo（使用者 2026-11-08）。 */
const HEAD = "px-2 py-0 font-normal";
/** 常用英雄最多畫幾個；實際顯示幾個由欄寬決定（放不下的換行後被裁掉，使用者 2026-11-08）。 */
const MAX_CHAMPIONS = 14;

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
/**
 * 本季勝率的色階依場次調整（使用者 2026-11-08，ADR-187）：職業選手多在 Challenger／GM，60% 一刀切會讓一半的列變綠。
 * 綠：100 場以上且 ≥60%，或 ≥70%；紅：低於 50%（在高分段輸多贏少值得注意）；不到 20 場灰色；其餘白色。
 */
export const seasonRateTone = (r: number | null, n: number) =>
  r === null || n < 20
    ? "text-muted"
    : r < 0.5
      ? "text-loss"
      : (n >= 100 && r >= 0.6) || r >= 0.7
        ? "text-win"
        : "";

function ago(iso: string | null, now: Date): string {
  if (!iso) return "—";
  const h = Math.floor((now.getTime() - Date.parse(iso)) / 3_600_000);
  if (h < 1) return "<1h";
  if (h < 48) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/**
 * 本季勝敗條（參考 OP.GG 排行，使用者 2026-11-08）：勝場由左、敗場由右，各自長到所占比例，
 * 數字疊在條上；條用半透明底色，白字才讀得清楚（UI_DESIGN 第 37 條：W 白、L 灰）。
 */
function WinLossBar({ wins, losses }: { wins: number; losses: number }) {
  const total = wins + losses;
  const w = total > 0 ? (wins / total) * 100 : 0;
  return (
    <span className="relative flex h-5 overflow-hidden rounded-[5px] text-[0.6875rem] tabular-nums">
      <span aria-hidden="true" className="absolute inset-0 flex gap-px">
        <span className="motion-grow-x h-full bg-win/45" style={{ width: `${w}%` }} />
        <span
          className="motion-grow-x h-full flex-1 bg-loss/40"
          style={{ transformOrigin: "right" }}
        />
      </span>
      <span className="relative flex w-full items-center justify-between px-1.5">
        <span className="font-semibold">{wins}W</span>
        <span className="text-foreground/75">{losses}L</span>
      </span>
    </span>
  );
}

export function ProSoloqTableView({
  rows,
  champions,
  teams,
  logos,
  scopeLabel,
  days,
  showEvents = false,
  eventFilter = null,
  now = new Date(),
}: {
  rows: ProSoloqRow[];
  champions: Record<string, ChampionMeta>;
  teams: Record<string, Team>;
  /** 隊伍 ID → Logo 網址（滑過時的隊伍色光暈）。 */
  logos: Record<string, string | null>;
  scopeLabel: string;
  days: number;
  /** 海外分類：顯示對到的國際賽（ADR-184）。 */
  showEvents?: boolean;
  /** 目前的賽事篩選；選了特定賽事時英雄改看該賽事期間。 */
  eventFilter?: string | null;
  now?: Date;
}) {
  const td = "px-2 py-1.5";
  const byEvent = !!eventFilter && eventFilter !== "other";
  // 升降以「目前這份清單」重排前一天分數，篩選賽區、路線後名次仍對得上。
  const previousRank = previousRanks(rows);
  return (
    <div
      data-region
      className="overflow-x-auto rounded-xl bg-surface min-[1280px]:overflow-visible"
    >
      <table className="w-full min-w-[62rem] table-fixed text-sm">
        <caption className="sr-only">Pro SoloQ · {scopeLabel}</caption>
        <colgroup>
          <col className="w-10" />
          <col className="w-9" />
          <col className="w-44" />
          <col className="w-10" />
          {showEvents && <col className="w-12" />}
          <col className="w-48" />
          <col className="w-20" />
          <col className="w-44" />
          <col className="w-20" />
          <col />
          <col className="w-12" />
        </colgroup>
        <thead className="sticky top-14 z-20">
          <tr className="h-8 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
            <th scope="col" className={`${HEAD} text-center`}>
              #
            </th>
            <th scope="col" className={HEAD}>
              <span className="sr-only">Rank change</span>
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Player
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              Role
            </th>
            {showEvents && (
              <th scope="col" className={`${HEAD} text-center`}>
                <Tip
                  label="這些海外對局屬於哪個國際賽：賽程前 10 天到結束後 2 天、在推定的主辦伺服器、隊伍有參賽"
                  mode="float"
                >
                  <span>Event</span>
                </Tip>
              </th>
            )}
            <th scope="col" className={`${HEAD} text-center`}>
              Tier
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              LP
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="本季單排勝敗（牌位最高的帳號）" mode="float">
                <span>Season W/L</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="本季單排勝率與總場數（牌位最高的帳號）" mode="float">
                <span>WR</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip
                label={
                  byEvent
                    ? "這個國際賽期間的單排常用英雄（這一類的所有帳號合計）"
                    : `近 ${days} 天的單排常用英雄（這一類的所有帳號合計）`
                }
                mode="float"
              >
                <span>Champions · {byEvent ? "Event" : `${days}d`}</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="最後一場單排距今" mode="float">
                <span>Last</span>
              </Tip>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const previous = previousRank[i] ?? null;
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
                <td className={`${td} text-center text-base font-semibold tabular-nums`}>
                  {i + 1}
                </td>
                <td className={`${td} px-0`}>
                  <RankMovement rank={i + 1} previous={previous} label="Yesterday" />
                </td>
                <td className={td}>
                  {r.playerId ? (
                    <span className="flex items-center gap-1">
                      <Link
                        href={`/players/${r.playerId}`}
                        className="flex min-w-0 flex-1 items-center gap-2.5 hover:text-accent"
                      >
                        {name}
                      </Link>
                      <CompareToggle kind="player" id={r.playerId} label={r.playerName} />
                    </span>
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
                {showEvents && (
                  <td className={`${td} text-center`}>
                    {r.events.length === 0 ? (
                      <Tip label="沒有對到國際賽（例如移地訓練或賽事期間以外）" mode="float">
                        <span className="text-muted">—</span>
                      </Tip>
                    ) : (
                      <span className="inline-flex items-center justify-center gap-1">
                        {r.events.slice(0, 2).map((e) => (
                          <Tip
                            key={e.key}
                            label={`${e.name} ${e.year}\n主辦伺服器 ${e.host ? (PLATFORM_SHORT[e.host] ?? e.host) : "未知"}（依對局推定）· ${e.games} 場`}
                            mode="float"
                          >
                            <CompetitionMark competition={{ id: e.competitionId }} size={22} />
                          </Tip>
                        ))}
                      </span>
                    )}
                  </td>
                )}
                <td className={`${td} overflow-hidden`}>
                  <Tip label={accountsTip} mode="float" className="block min-w-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <RankEmblem tier={r.best.tier} />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">
                          {r.best.tier ? (
                            tierLabel(r.best.tier, r.best.division)
                          ) : (
                            <span className="font-normal text-muted">Unranked</span>
                          )}
                        </span>
                        {/* 伺服器與 +N 固定不截斷，只截帳號名；# 後的 tagline 收進懸停卡（使用者 2026-11-08：太長變成「..」很亂）。 */}
                        <span className="flex min-w-0 items-center gap-1 text-[0.6875rem] text-muted">
                          <span className="shrink-0">
                            {PLATFORM_SHORT[r.best.platform] ?? r.best.platform}
                          </span>
                          <span aria-hidden="true" className="shrink-0 opacity-50">
                            ·
                          </span>
                          <span className="min-w-0 truncate">{r.best.gameName}</span>
                          {r.accounts.length > 1 && (
                            <span className="shrink-0">+{r.accounts.length - 1}</span>
                          )}
                        </span>
                      </span>
                    </span>
                  </Tip>
                </td>
                <td className={`${td} text-center text-base font-semibold tabular-nums`}>
                  {r.best.tier ? (
                    (r.best.lp ?? 0).toLocaleString("en-US")
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className={td}>
                  {seasonGames > 0 ? (
                    <WinLossBar wins={r.best.wins} losses={r.best.losses} />
                  ) : (
                    <span className="block text-center text-muted">—</span>
                  )}
                </td>
                <td className={`${td} text-center tabular-nums`}>
                  {seasonGames > 0 && seasonRate !== null ? (
                    <>
                      <span
                        className={`block text-base leading-tight font-semibold ${seasonRateTone(seasonRate, seasonGames)}`}
                      >
                        {Math.round(seasonRate * 100)}%
                      </span>
                      <span className="block text-[0.6875rem] tracking-tight whitespace-nowrap text-muted">
                        {seasonGames.toLocaleString("en-US")} Games
                      </span>
                    </>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className={td}>
                  {r.champions.length === 0 ? (
                    // 沒有對局也佔同樣的高度（3.75rem，同英雄格），各列高度一致（使用者 2026-11-08）。
                    <span className="flex h-[3.75rem] items-center justify-center text-xs text-muted">
                      {byEvent ? "No games in this event" : `No games in ${days}d`}
                    </span>
                  ) : (
                    // 內容與表頭一樣置中（使用者 2026-11-11，ADR-389）。
                    <span className="flex items-center justify-center gap-2">
                      <Tip
                        label={`${byEvent ? "賽事期間" : `近 ${days} 天`} ${r.games} 場，${r.gameWins} 勝 ${r.games - r.gameWins} 敗。點擊看這位選手的每日戰況（近 14 天）`}
                        mode="float"
                      >
                        {/* 點近期場數跳到每日戰況的這位選手（使用者 2026-11-08）；英雄圖示仍連到英雄頁。 */}
                        <Link
                          href={`/rankings?view=daily&days=14${r.leagueSlug ? `&league=${r.leagueSlug}` : ""}#${dailyPlayerAnchor(r.playerId, r.playerName)}`}
                          className="block w-9 text-center text-[0.6875rem] leading-tight tabular-nums text-muted hover:text-warn"
                        >
                          {r.games}
                          <br />
                          Games
                        </Link>
                      </Tip>
                      {/* 只排一行：放不下的英雄換到第二行後被高度裁掉，欄寬越大顯示越多。 */}
                      <span className="flex h-[3.75rem] min-w-0 flex-wrap justify-center gap-x-1.5 overflow-hidden">
                        {r.champions.slice(0, MAX_CHAMPIONS).map((c) => {
                          const meta = champions[c.championId];
                          const cr = rate(c.wins, c.games);
                          return (
                            <span
                              key={c.championId}
                              className="flex h-[3.75rem] w-8 flex-col items-center"
                            >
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
                      </span>
                    </span>
                  )}
                </td>
                <td className={`${td} text-center text-xs tabular-nums text-muted`}>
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
