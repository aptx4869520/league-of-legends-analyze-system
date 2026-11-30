import Link from "next/link";
import { PlayerPhoto } from "@/features/common/player-photo";
import { RoleBadge, RoleIcon } from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import { transferScoreTone } from "@/features/transfers/transfer-insight-cards";
import { formatKda } from "@/lib/stats/kda";
import type { TeamService } from "@/server/services/esports/team-service";
import { topRankTone } from "@/lib/stats/metric-tone";
import { Missing } from "@/features/common/missing";

export type RosterEntryView = NonNullable<ReturnType<TeamService["profile"]>>["roster"][number];

// 先發固定五人一排（sm 以上 5 欄）；卡片內容隨欄寬縮放。
export const ROSTER_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-5";

/**
 * 現役名單：去背照直接放在頁面上、底部淡出，不做成卡片（使用者 2026-11-05，比照選手頁 Teammates）；
 * 名字在照片下方，再下一列年齡、KDA、局數（數字亮、單位暗，隨賽事分段篩選）。
 */
export function RosterCard({
  r,
  age,
  compact = false,
  games = false,
  dimKda = false,
  hideRole = false,
  rating = null,
  incoming = null,
  linked = true,
}: {
  r: RosterEntryView;
  age: number | null;
  /** 窄卡（系列賽頁一排十張）：只留 KDA，年齡與局數懸停名字時看。 */
  compact?: boolean;
  /** 精簡卡片在 KDA 下方另起一行顯示出場數（比對頁，使用者 2026-11-10：數據要保留）。 */
  games?: boolean;
  /** 同位置比較時 KDA 較低的一方：KDA 數字轉灰（比對頁上下排列，ADR-343）。 */
  dimKda?: boolean;
  /** 不顯示左上角路線（比對頁上下排列：中間已有一列路線圖示，ADR-344）。 */
  hideRole?: boolean;
  /**
   * 隊伍頁（使用者 2026-11-25）：選手評分＋近期成就加分與同位置名次，同轉會頁陣容卡；
   * 有傳時不顯示局數（下面的 Player Stats 表已有）。
   */
  rating?: {
    base: number;
    intl: number;
    roleRank: { rank: number; of: number } | null;
    /** 只算聯賽內的同路名次（名單標題列切換，使用者 2026-11-25）。 */
    leagueRank?: {
      rank: number;
      of: number;
      score: number | null;
      kda: number | "perfect" | null;
    } | null;
  } | null;
  /**
   * 休賽季的下季名單（使用者 2026-11-26，offseason-roster）：新加入的人在名字下標「New ← 原隊」，
   * 卡片上的數據是他上季在原隊的成績。
   */
  incoming?: { code: string | null; name: string | null; team: Team | null } | null;
  /** 本站沒有選手頁的新人（二軍升上來）不做連結。 */
  linked?: boolean;
}) {
  return (
    <li>
      <CardLink
        linked={linked}
        href={`/players/${r.playerId}`}
        data-rank-card
        className="group flex h-full flex-col text-center"
      >
        <span className="relative block aspect-[4/5] overflow-hidden">
          {/* !important 蓋過照片元件的固定尺寸與圓形裁切，改成滿版。 */}
          <PlayerPhoto
            playerId={r.playerId}
            size={128}
            cutout
            className="!h-full !w-full !rounded-none !bg-transparent object-cover object-top [mask-image:linear-gradient(to_bottom,black_72%,transparent)] transition group-hover:scale-105"
          />
          {!hideRole && (
            <span className="absolute top-2 left-2">
              <RoleBadge role={r.role} size={16} lang="en" />
            </span>
          )}
          {/* 新加入（使用者 2026-11-26：放名字下面會多一行、和其他卡對不齊）：照片右上角「原隊 Logo → New」，平常半透明、懸停卡片才完整。 */}
          {incoming && (
            <span
              className="absolute top-2 right-2 flex items-center gap-1 text-[0.625rem] text-muted opacity-50 transition-opacity group-hover:opacity-100"
              title={
                incoming.name ? `新加入，原屬 ${incoming.name}；數據是上季在原隊的成績` : "新加入"
              }
            >
              {incoming.team ? (
                <TeamMark team={incoming.team} size={14} />
              ) : (
                (incoming.code ?? incoming.name) && <span>{incoming.code ?? incoming.name}</span>
              )}
              {(incoming.team || incoming.code || incoming.name) && (
                <span aria-hidden="true">→</span>
              )}
              <span className="font-semibold text-win">New</span>
            </span>
          )}
        </span>
        <span
          className="mt-1 truncate px-2 font-semibold transition-colors group-hover:text-warn"
          title={
            compact
              ? `${r.player.handle} · ${age !== null ? `${age} y · ` : ""}${r.games} G`
              : r.player.handle
          }
        >
          {r.player.handle}
        </span>
        {rating && (
          <span className="mt-1 flex flex-col items-center gap-0.5 tabular-nums">
            {/* 評分：全球＝評分＋成就加分；聯賽＝只算聯賽賽段的評分（名單標題列切換，使用者 2026-11-25）。 */}
            <span className="text-sm whitespace-nowrap">
              <span className="group-data-[scope=league]/roster:hidden">
                <span
                  data-num="score"
                  className={`font-semibold ${transferScoreTone(rating.base)}`}
                >
                  {rating.base.toFixed(1)}
                </span>
                {rating.intl > 0 && (
                  <span className="ml-1.5 text-accent">+{Math.round(rating.intl)}</span>
                )}
              </span>
              <span className="hidden group-data-[scope=league]/roster:inline">
                {rating.leagueRank?.score != null ? (
                  <span
                    data-num="score"
                    className={`font-semibold ${transferScoreTone(rating.leagueRank.score)}`}
                  >
                    {rating.leagueRank.score.toFixed(1)}
                  </span>
                ) : (
                  <Missing inline />
                )}
              </span>
            </span>
            {rating.roleRank && (
              // 路線用圖示（使用者 2026-11-25，同選手頁隊友卡）。全球／聯賽名次由名單標題列切換（data-scope），
              // 切換時數字從原本的值跳到新值（data-num，使用者 2026-11-25 選 E）。
              <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap text-muted">
                <RoleIcon role={r.role} size={12} />
                <span className="inline-flex items-baseline gap-1 group-data-[scope=league]/roster:hidden">
                  <span
                    data-num="rank"
                    className={topRankTone(rating.roleRank.rank, "text-foreground")}
                  >
                    {rating.roleRank.rank}
                  </span>
                  <span className="text-[10px]">
                    /<span data-num="of">{rating.roleRank.of}</span>
                  </span>
                </span>
                <span className="hidden items-baseline gap-1 group-data-[scope=league]/roster:inline-flex">
                  {rating.leagueRank ? (
                    <>
                      <span
                        data-num="rank"
                        className={topRankTone(rating.leagueRank.rank, "text-foreground")}
                      >
                        {rating.leagueRank.rank}
                      </span>
                      <span className="text-[10px]">
                        /<span data-num="of">{rating.leagueRank.of}</span>
                      </span>
                    </>
                  ) : (
                    <Missing />
                  )}
                </span>
              </span>
            )}
          </span>
        )}
        <span className="mt-1 flex justify-center gap-x-3 text-[0.625rem] whitespace-nowrap text-muted tabular-nums">
          {!compact && age !== null && (
            <span>
              <span className="text-xs font-semibold text-foreground">{age}</span> y
            </span>
          )}
          {/* KDA：聯賽模式只算該聯賽當年的比賽。 */}
          <span>
            <span
              data-num="kda"
              className={`text-xs font-semibold group-data-[scope=league]/roster:hidden ${dimKda ? "text-muted" : "text-foreground"}`}
            >
              {r.kda.ratio === null ? <Missing inline /> : formatKda(r.kda.ratio, 2)}
            </span>
            <span
              data-num="kda"
              className="hidden text-xs font-semibold text-foreground group-data-[scope=league]/roster:inline"
            >
              {rating?.leagueRank?.kda == null ? (
                <Missing inline />
              ) : (
                formatKda(rating.leagueRank.kda, 2)
              )}
            </span>{" "}
            KDA
          </span>
          {!compact && !rating && (
            <span>
              <span className="text-xs font-semibold text-foreground">{r.games}</span> G
            </span>
          )}
        </span>
        {compact && games && (
          <span className="mt-0.5 text-[0.625rem] whitespace-nowrap text-muted tabular-nums">
            <span className="text-xs font-semibold text-foreground">{r.games}</span> G
          </span>
        )}
      </CardLink>
    </li>
  );
}

/** 有選手頁時是連結，沒有時（本站沒有紀錄的新人）是一般區塊，外觀相同。 */
function CardLink({
  linked,
  href,
  ...rest
}: {
  linked: boolean;
  href: string;
  className: string;
  children: React.ReactNode;
  "data-rank-card"?: boolean;
}) {
  return linked ? <Link href={href} {...rest} /> : <div {...rest} />;
}

/** 休賽季下季名單裡還沒有官方確認人選的位置（使用者 2026-11-26）：保留這一格，整排五人對齊。 */
export function RosterVacancy({ role }: { role: "top" | "jungle" | "mid" | "bot" | "support" }) {
  return (
    <li
      className="flex h-full flex-col text-center"
      title="這個位置還沒有官方確認的人選（傳言不列）"
    >
      <span className="relative block aspect-[4/5]">
        <span className="absolute top-2 left-2">
          <RoleBadge role={role} size={16} lang="en" />
        </span>
        <span className="absolute inset-x-6 top-1/4 bottom-6 rounded-t-full bg-foreground/[0.04]" />
      </span>
      <span className="mt-1 px-2 font-semibold text-muted">TBD</span>
      <span className="text-[0.625rem] text-muted">待定</span>
    </li>
  );
}
