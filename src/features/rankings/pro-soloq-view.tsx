import Link from "next/link";
import { RecordText } from "@/features/common/record-text";
import { scoreTone, topRankTone } from "@/lib/stats/metric-tone";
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
import { Missing, orMissing } from "@/features/common/missing";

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
  if (!iso) return "–";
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
  ratings = {},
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
  /** 選手 ID → 選手評分（同選手頁 Rating 卡；沒有一級聯賽出賽紀錄的人沒有）。 */
  ratings?: Record<
    string,
    { base: number; year: number; roleRank: { rank: number; of: number } | null }
  >;
  now?: Date;
}) {
  const td = "px-2 py-1.5";
  const byEvent = !!eventFilter && eventFilter !== "other";
  // 升降以「目前這份清單」重排前一天分數，篩選賽區、路線後名次仍對得上。
  const previousRank = previousRanks(rows);
  const anyDivision = rows.some((r) => !!r.best.tier && !!r.best.division);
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
          {/* 選手欄（使用者 2026-11-26）：隊名改縮寫、比較與路線圖示往左、騰出空間放選手評分；寬度以目前最長的名字
              JackeyLove 不被截斷為準（名字區約需 84px）， */}
          <col className="w-[10.5rem]" />
          <col className="w-10" />
          <col className="w-14" />
          {showEvents && <col className="w-12" />}
          {/* Tier 只放徽章（45px）＋兩側各 14px 的細分段位位置（左邊空白讓徽章正中），共 77px；省下的空間給英雄欄。 */}
          <col className="w-24" />
          <col className="w-20" />
          <col className="w-40" />
          <col className="w-24" />
          {/* 近期場數獨立一欄（使用者 2026-11-26：「Games」字樣收進表頭）。 */}
          <col className="w-14" />
          <col />
          <col className="w-12" />
        </colgroup>
        <thead className="sticky top-14 z-20">
          <tr className="h-8 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
            <th scope="col" className={`${HEAD} text-center`}>
              {/* 名次欄不放「#」（使用者 2026-11-26，全站留白）。 */}
              <span className="sr-only">名次</span>
            </th>
            <th scope="col" className={HEAD}>
              <span className="sr-only">Rank change</span>
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Player
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="選手的職業位置（上路、打野、中路、下路、輔助）" mode="float">
                <span>Role</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip
                label="選手評分（0～100，跨賽區可比），和選手頁 Rating 卡同一份；職業比賽出賽太少的人沒有"
                mode="float"
              >
                <span>Rating</span>
              </Tip>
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
              <Tip
                label="這位選手牌位最高的帳號目前的段位（右邊小字是細分段位 I～IV）；懸停徽章看他所有帳號的段位、LP 與戰績"
                mode="float"
              >
                <span>Tier</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip
                label="牌位最高的帳號目前的 LP（聯盟積分）；名次先比段位、再比 LP。各伺服器分開算，跨伺服器的 LP 不能直接比"
                mode="float"
              >
                <span>LP</span>
              </Tip>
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
                label={`${byEvent ? "賽事期間" : `近 ${days} 天`}的單排場數（這一類的所有帳號合計），點數字看每日戰況`}
                mode="float"
              >
                <span>Games</span>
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
                  } · ${a.wins}-${a.losses}`,
              )
              .join("\n");
            const name = (
              <>
                <TeamMark team={team} size={24} />
                <span className="min-w-0">
                  <span className="block truncate">{r.playerName}</span>
                  <span className="block truncate text-[0.6875rem] text-muted">
                    {team?.code ?? r.teamName}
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
                  <span className={topRankTone(i + 1)}>{i + 1}</span>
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
                <td className={`${td} text-center tabular-nums`}>
                  {(() => {
                    const rt = r.playerId ? ratings[r.playerId] : undefined;
                    if (!rt) return <Missing />;
                    return (
                      <Tip
                        label={`${rt.year} 選手評分${rt.roleRank ? `，同位置第 ${rt.roleRank.rank}／${rt.roleRank.of} 名` : ""}`}
                        mode="float"
                      >
                        <span className={`font-semibold ${scoreTone(rt.base)}`}>
                          {rt.base.toFixed(1)}
                        </span>
                      </Tip>
                    );
                  })()}
                </td>
                {showEvents && (
                  <td className={`${td} text-center`}>
                    {r.events.length === 0 ? (
                      <Tip label="沒有對到國際賽（例如移地訓練或賽事期間以外）" mode="float">
                        <Missing />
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
                <td className={`${td} text-center`}>
                  <Tip
                    label={accountsTip}
                    mode="float"
                    className="block min-w-0"
                    card={<AccountsCard accounts={r.accounts} />}
                  >
                    {/* 只放徽章（使用者 2026-11-26）：段位、伺服器、帳號都在懸停卡（AccountsCard）。
                        細分段位（I～IV）放在徽章右邊；表格裡有任何一列帶細分段位時，每列都預留同寬的位置，
                        徽章與數字上下對齊、整組置中（Master 以上沒有細分段位）。 */}
                    <span className="flex w-full items-center justify-center gap-0.5">
                      {r.best.tier ? (
                        <>
                          {/* 左邊放同寬的空白，徽章才會在欄位正中間、對齊置中的 Tier 表頭（使用者 2026-11-26）。 */}
                          {anyDivision && <span aria-hidden="true" className="w-3.5" />}
                          <RankEmblem tier={r.best.tier} />
                          {anyDivision && (
                            <span className="w-3.5 text-left text-xs font-semibold text-foreground/85">
                              {r.best.division ?? ""}
                            </span>
                          )}
                        </>
                      ) : (
                        <Missing />
                      )}
                    </span>
                  </Tip>
                </td>
                <td className={`${td} text-center text-base font-semibold tabular-nums`}>
                  {r.best.tier ? (r.best.lp ?? 0).toLocaleString("en-US") : <Missing />}
                </td>
                <td className={td}>
                  {seasonGames > 0 ? (
                    <WinLossBar wins={r.best.wins} losses={r.best.losses} />
                  ) : (
                    <Missing />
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
                    <Missing />
                  )}
                </td>
                <td className={`${td} text-center`}>
                  {r.games > 0 ? (
                    <Tip
                      label={`${byEvent ? "賽事期間" : `近 ${days} 天`} ${r.games} 場，${r.gameWins} 勝 ${r.games - r.gameWins} 敗。點擊看這位選手的每日戰況（近 14 天）`}
                      mode="float"
                    >
                      {/* 點近期場數跳到每日戰況的這位選手（使用者 2026-11-08）；英雄圖示仍連到英雄頁。 */}
                      <Link
                        href={`/rankings?view=daily&days=14${r.leagueSlug ? `&league=${r.leagueSlug}` : ""}#${dailyPlayerAnchor(r.playerId, r.playerName)}`}
                        className="text-xs tabular-nums text-muted hover:text-warn"
                      >
                        {r.games}
                      </Link>
                    </Tip>
                  ) : (
                    <Missing className="text-xs" />
                  )}
                </td>
                <td className={td}>
                  {r.champions.length === 0 ? (
                    // 沒有對局也佔同樣的高度（3.75rem，同英雄格），各列高度一致（使用者 2026-11-08）。
                    <span className="flex h-[3.75rem] items-center justify-center text-xs text-muted">
                      {byEvent ? "No games in this event" : `No games in ${days}d`}
                    </span>
                  ) : (
                    // 英雄格填滿整欄再置中（使用者 2026-11-26：原本和場數併排時會被壓到 0 寬，整列英雄消失、場數跑到最右邊）；
                    // 只排一行：放不下的英雄換到第二行後被高度裁掉，欄寬越大顯示越多。
                    <span className="flex h-[3.75rem] w-full flex-wrap justify-center gap-x-1.5 overflow-hidden">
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
                                note={`${r.playerName} · ${c.games} G · ${c.wins}-${c.games - c.wins}`}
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
                  )}
                </td>
                <td className={`${td} text-center text-xs tabular-nums text-muted`}>
                  {orMissing(ago(r.lastPlayed, now))}
                </td>
              </RankRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 段位欄的懸停卡（使用者 2026-11-26：原本每個欄位各佔一行，讀不出哪幾行是同一個帳號）：一個帳號一列，
 * 依序是伺服器、帳號（# 後的 tagline 淡色）、段位徽章＋段位 LP、本季勝敗；第一列是牌位最高、表格採用的帳號，字亮。
 */
function AccountsCard({ accounts }: { accounts: ProSoloqRow["accounts"] }) {
  return (
    <span className="block min-w-[17rem] text-xs">
      <span className="mb-1.5 block text-[0.6875rem] text-muted">
        Accounts<span className="ml-1.5">{accounts.length}</span>
      </span>
      <span className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1.5">
        {accounts.map((a, i) => (
          <span key={`${a.platform}-${a.gameName}-${a.tagline}`} className="contents">
            <span className="text-[0.625rem] text-muted">
              {PLATFORM_SHORT[a.platform] ?? a.platform}
            </span>
            <span
              className={`truncate ${i === 0 ? "font-semibold text-foreground" : "text-foreground/80"}`}
            >
              {a.gameName}
              <span className="font-normal text-muted">#{a.tagline}</span>
            </span>
            <span className="flex items-center gap-1 whitespace-nowrap">
              <RankEmblem tier={a.tier} height={14} />
              {a.tier ? (
                <span className={i === 0 ? "text-foreground" : "text-foreground/80"}>
                  {tierLabel(a.tier, a.division)}
                  <span className="ml-1 text-muted tabular-nums">{a.lp ?? 0} LP</span>
                </span>
              ) : (
                <span className="text-muted">Unranked</span>
              )}
            </span>
            <span className="text-right whitespace-nowrap tabular-nums">
              {a.wins + a.losses > 0 ? <RecordText wins={a.wins} losses={a.losses} /> : <Missing />}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
