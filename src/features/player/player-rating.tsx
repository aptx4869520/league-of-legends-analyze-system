/**
 * 選手頁的 Rating 區塊（使用者 2026-11-24 比較四種放法後選 C：獨立區塊，放在 Highlights 上方）。
 * 一張卡三欄：大字選手評分、同位置名次＋各賽段橫條（使用者 2026-11-24 選 A，取代原本看不出差別的點圖）、成就分數與 POM。
 * 評分是整年的數字，不跟著頁面的年份／賽事篩選，標題副標註明年份。
 */
import { Award } from "@/features/common/icons";
import { InfoTip } from "@/features/common/tip";
import { transferScoreTone } from "@/features/transfers/transfer-insight-cards";
import { TRANSFER_ROLE_NAMES } from "@/features/transfers/transfer-role-icon";
import type { PlayerRating } from "@/server/services/esports/player-profile-extras";

const NOTE =
  "選手評分（0～100）：當年各賽段和同位置選手比的表現（中間欄的橫條，平均約 50，依權重加總，沒打的賽段權重分給其他賽段）為主、隊伍戰績為輔，已依賽區強度調整，跨賽區可比；場數少的往平均收縮。名次的母體是全部支援賽區、出賽 20 局以上的同位置選手。成就＝近三屆國際賽（最新一屆×1、上一屆×0.4、再上一屆×0.15，連續前四再×1.3），另外加分、不算進選手評分。POM＝單場最佳選手次數（Leaguepedia）。和轉會頁是同一套數字。";

export function PlayerRatingSection({ rating }: { rating: PlayerRating }) {
  const roleName = TRANSFER_ROLE_NAMES[rating.role] ?? rating.role;
  return (
    <section aria-labelledby="rating-heading" className="mt-6">
      <h2
        id="rating-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        <Award size={14} aria-hidden="true" />
        Rating
        <span className="section-sub">選手評分 · {rating.year}</span>
        <InfoTip label={NOTE} />
      </h2>
      <div className="grid grid-cols-1 divide-y divide-border/70 rounded-xl bg-surface sm:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)] sm:divide-y-0 sm:divide-v-rule">
        <div className="flex flex-col px-4 py-3.5">
          <span className="text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
            Player rating
          </span>
          <span
            className={`mt-4 text-4xl leading-none font-bold tracking-tight tabular-nums ${transferScoreTone(rating.base)}`}
          >
            {rating.base.toFixed(1)}
          </span>
          <span className="mt-2 text-xs text-muted tabular-nums">
            {rating.year} · {rating.games} games
          </span>
        </div>
        <div className="flex flex-col px-4 py-3.5">
          <span className="flex items-baseline gap-1.5 text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
            {roleName} rank
            {rating.roleRank && (
              <span className="text-sm tracking-normal tabular-nums normal-case">
                <span
                  className={`font-semibold ${rating.roleRank.rank <= 3 ? "text-accent" : "text-foreground"}`}
                >
                  {rating.roleRank.rank}
                </span>
                <span className="text-[10px]">/{rating.roleRank.of}</span>
              </span>
            )}
          </span>
          {/* 各賽段橫條：依權重高到低，0～100，中間細線是同位置平均 50；高於平均綠、低於紅，沒打的賽段淡化。 */}
          <span className="mt-3 flex flex-col gap-2">
            {rating.segments.map((g) => (
              <span
                key={g.key}
                className={`grid grid-cols-[6.5rem_minmax(0,1fr)_2rem] items-center gap-2.5 text-xs tabular-nums ${g.score === null ? "opacity-45" : ""}`}
              >
                <span className="truncate text-muted">
                  {g.label}
                  <span className="ml-1 text-[10px] text-muted/70">
                    {Math.round(g.weight * 100)}%
                  </span>
                </span>
                <span className="relative h-1.5 rounded-full bg-foreground/[0.07]">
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
                  <span className="absolute -inset-y-1 left-1/2 w-px bg-foreground/35" />
                </span>
                <span
                  className={`text-right ${g.score === null ? "text-muted" : g.score >= 50 ? "text-win" : "text-loss"}`}
                >
                  {g.score ?? "–"}
                </span>
              </span>
            ))}
          </span>
        </div>
        <div className="flex flex-col gap-2.5 px-4 py-3.5 text-xs">
          <span className="flex items-baseline">
            <span className="text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
              Honors
            </span>
            <span
              className={`ml-auto text-sm font-semibold tabular-nums ${rating.intl > 0 ? "text-accent" : "text-muted"}`}
            >
              {rating.intl > 0 ? `+${rating.intl}` : "—"}
            </span>
          </span>
          {rating.honors.length > 0 && (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
              {rating.honors.map((h) => (
                <span
                  key={`${h.event}${h.year}`}
                  className="inline-flex items-center gap-1"
                  title={`${h.year} ${h.event}${h.place ? ` ${h.place}` : ""} +${h.points}`}
                >
                  {h.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                    <img src={h.logo} alt={h.event} className="size-3.5 object-contain" />
                  ) : (
                    <span>{h.event}</span>
                  )}
                  <span className="tabular-nums">
                    {String(h.year).slice(2)}
                    {h.place && <span className="text-foreground/85"> #{h.place}</span>}
                    <span className="text-accent"> +{h.points}</span>
                  </span>
                </span>
              ))}
            </span>
          )}
          <span className="mt-auto flex items-baseline border-t border-border/50 pt-2">
            <span className="text-[11px] font-medium tracking-[0.14em] text-muted uppercase">
              POM {rating.year}
            </span>
            <span className="ml-auto text-sm font-semibold text-foreground tabular-nums">
              {rating.pom}
            </span>
          </span>
        </div>
      </div>
    </section>
  );
}
