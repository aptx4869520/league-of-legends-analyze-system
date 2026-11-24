/**
 * 選手頁的 Rating 與 Honors（使用者 2026-11-24：放在 Highlights 上方；比較四種排法後選 A「兩卡並排」，
 * 數字用 D 的大字橫排）。
 * - Rating 卡：上面一行大字選手評分與同位置名次，下面各賽段細橫條分兩欄（依權重高到低）。
 * - Honors 卡：成就換算成滿分 100 的大字（同年成就最高的選手＝100），下面列各賽事加分。
 * 評分是整年的數字，不跟著頁面的年份／賽事篩選，標題副標註明年份。
 */
import { Award, Trophy } from "@/features/common/icons";
import { InfoTip } from "@/features/common/tip";
import { transferScoreTone } from "@/features/transfers/transfer-insight-cards";
import { TRANSFER_ROLE_NAMES } from "@/features/transfers/transfer-role-icon";
import type { PlayerRating } from "@/server/services/esports/player-profile-extras";

const NOTE =
  "選手評分（0～100）：當年各賽段和同位置選手比的表現（下面的橫條，平均約 50，依權重加總，沒打的賽段權重分給其他賽段）為主、隊伍戰績為輔，已依賽區強度調整，跨賽區可比；場數少的往平均收縮。名次的母體是全部支援賽區、出賽 20 局以上的同位置選手。和轉會頁是同一套數字。";

const HONORS_NOTE =
  "成就：近三屆國際賽的加分（最新一屆×1、上一屆×0.4、再上一屆×0.15，連續前四再×1.3），不算進選手評分。這裡換算成滿分 100：同一年成就最高的選手為 100，其他人按比例；轉會頁的戰隊評分用的是原始加分（括號內）。";

const LABEL = "text-[11px] font-medium tracking-[0.14em] text-muted uppercase";

export function PlayerRatingSection({ rating }: { rating: PlayerRating }) {
  const roleName = TRANSFER_ROLE_NAMES[rating.role] ?? rating.role;
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section aria-labelledby="rating-heading" className="flex flex-col">
        <h2
          id="rating-heading"
          className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
        >
          <Award size={14} aria-hidden="true" />
          Rating
          <span className="section-sub">選手評分 · {rating.year}</span>
          <InfoTip label={NOTE} />
        </h2>
        <div className="flex flex-1 flex-col rounded-xl bg-surface px-4 py-3.5">
          {/* 上面一行大字（D 的設計）：評分、同位置名次，右邊年份與場數。 */}
          <div className="flex flex-wrap items-end gap-x-9 gap-y-2 border-b border-border/50 pb-3">
            <span className="flex flex-col">
              <span className={LABEL}>Player rating</span>
              <span
                className={`mt-2 text-4xl leading-none font-bold tracking-tight tabular-nums ${transferScoreTone(rating.base)}`}
              >
                {rating.base.toFixed(1)}
              </span>
            </span>
            {rating.roleRank && (
              <span className="flex flex-col">
                <span className={LABEL}>{roleName} rank</span>
                <span className="mt-2 text-2xl leading-none font-bold tabular-nums">
                  <span className={rating.roleRank.rank <= 3 ? "text-accent" : "text-foreground"}>
                    {rating.roleRank.rank}
                  </span>
                  <span className="text-xs font-normal text-muted">/{rating.roleRank.of}</span>
                </span>
              </span>
            )}
            <span className="ml-auto text-xs text-muted tabular-nums">
              {rating.year} · {rating.games} games
            </span>
          </div>
          {/* 各賽段細橫條：單欄讓每條夠長（使用者 2026-11-24：兩欄時太短、頭尾不明顯），依權重高到低，0～100；
              高於同位置平均 50 綠、低於紅，沒打的賽段淡化；軌道右端的紡錘形端點標出 100 分。 */}
          <div className="mt-3 grid gap-y-2.5">
            {rating.segments.map((g) => (
              <span
                key={g.key}
                className={`grid grid-cols-[7rem_minmax(0,1fr)_2rem] items-center gap-3 text-xs tabular-nums ${g.score === null ? "opacity-45" : ""}`}
              >
                <span className="truncate text-muted">
                  {g.label}
                  <span className="ml-1 text-[10px] text-muted/70">
                    {Math.round(g.weight * 100)}%
                  </span>
                </span>
                <span className="relative h-[3px] rounded-full bg-foreground/[0.1]">
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 right-0 block h-2.5 w-[2px] translate-x-1/2 -translate-y-1/2 bg-foreground/40 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]"
                  />
                  {g.score !== null && (
                    <span
                      className={`absolute inset-y-0 left-0 rounded-full ${
                        g.score >= 50
                          ? "bg-[linear-gradient(90deg,color-mix(in_oklab,var(--win)_30%,transparent),var(--win))]"
                          : "bg-[linear-gradient(90deg,color-mix(in_oklab,var(--loss)_30%,transparent),var(--loss))]"
                      }`}
                      style={{ width: `${Math.max(2, Math.min(100, g.score))}%` }}
                    />
                  )}
                </span>
                <span
                  className={`text-right ${g.score === null ? "text-muted" : g.score >= 50 ? "text-win" : "text-loss"}`}
                >
                  {g.score ?? "–"}
                </span>
              </span>
            ))}
          </div>
        </div>
      </section>
      <section aria-labelledby="rating-honors-heading" className="flex flex-col">
        <h2
          id="rating-honors-heading"
          className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
        >
          <Trophy size={14} aria-hidden="true" />
          Honors
          <span className="section-sub">成就 · 近三屆國際賽</span>
          <InfoTip label={HONORS_NOTE} />
        </h2>
        <div className="flex flex-1 flex-col rounded-xl bg-surface px-4 py-3.5">
          <span className={LABEL}>Honors score</span>
          <span className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-4xl leading-none font-bold tracking-tight tabular-nums ${rating.honorsScore > 0 ? "text-accent" : "text-muted"}`}
            >
              {rating.honorsScore}
            </span>
            <span className="text-xs text-muted tabular-nums">
              /100{rating.intl > 0 && `（+${rating.intl}）`}
            </span>
          </span>
          {rating.honors.length > 0 ? (
            <ul className="mt-3 flex flex-col gap-1.5 border-t border-border/50 pt-3 text-xs text-muted">
              {rating.honors.map((h) => (
                <li key={`${h.event}${h.year}`} className="flex items-center gap-1.5 tabular-nums">
                  {h.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                    <img src={h.logo} alt="" className="size-3.5 object-contain" />
                  ) : null}
                  <span>
                    {h.year} {h.event}
                    {h.place && <span className="text-foreground/85"> #{h.place}</span>}
                  </span>
                  <span className="ml-auto text-accent">+{h.points}</span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="mt-3 text-xs text-muted">近三屆國際賽沒有加分</span>
          )}
        </div>
      </section>
    </div>
  );
}
