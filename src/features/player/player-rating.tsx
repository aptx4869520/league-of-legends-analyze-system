/**
 * 選手頁的 Rating 與 Honors（使用者 2026-11-24：放在 Highlights 上方；比較四種排法後選 A「兩卡並排」，
 * 數字用 D 的大字橫排）。
 * - Rating 卡：上面一行大字選手評分與同位置名次，下面各賽段細橫條分兩欄（依權重高到低）。
 * - Honors 卡：生涯成就（`career-honors.ts`，使用者 2026-11-25；和轉會頁的近期成就加分分開），
 *   大字是 0～100 的生涯分（不會滿分），下面列各賽事冠軍數。
 * 評分是整年的數字，不跟著頁面的年份／賽事篩選，標題副標註明年份。
 */
import { Award, Trophy } from "@/features/common/icons";
import { InfoTip, Tip } from "@/features/common/tip";
import { RecordText } from "@/features/common/record-text";
import { formatPct, rateTone } from "@/features/common/viz";
import { transferScoreTone } from "@/features/transfers/transfer-insight-cards";
import { TRANSFER_ROLE_NAMES } from "@/features/transfers/transfer-role-icon";
import type { PlayerRating } from "@/server/services/esports/player-profile-extras";
import { topRankTone } from "@/lib/stats/metric-tone";
import { Missing } from "@/features/common/missing";

const NOTE =
  "選手評分（0～100）：當年各賽段和同位置選手比的表現（下面的橫條，平均約 50，依權重加總，沒打的賽段權重分給其他賽段）為主、隊伍戰績為輔，已依賽區強度調整，跨賽區可比；場數少的往平均收縮。名次的母體是全部支援賽區、出賽 20 局以上的同位置選手。和轉會頁是同一套數字。";

const HONORS_NOTE =
  "生涯成就：國際賽名次分數（Worlds 冠軍 10、MSI 冠軍 6、First Stand 冠軍 4，參賽 1）不折舊全部計入；國內只算季後賽與盃賽（LCK Cup、LCS Lock-In；Road to MSI 這類 MSI 資格賽不算）冠軍 3、亞軍 1，乘賽區權重（LCK 1、LPL 0.85、LEC 0.4、LCS 0.3、其他 0.2），一個聯賽一年有 3 個以上季後賽時只算最後一個；同一項目連冠第二座起 ×1.25。換算成 100 分制時越高越難再加分，不會滿分。和轉會頁的近期成就加分（近三屆、用來預測）是兩套數字。資料從 2014 年國際賽、2016 年國內聯賽開始，更早的冠軍還沒算進來。";

/** 捲動陰影：上下兩層和卡片同色的遮罩（隨內容捲動）蓋住固定的淡暗角；暗角是半透明黑色，只微微變暗。 */
// 淺色主題下黑色 0.4 太重（像黑色陰影壓在白卡上，使用者 2026-11-25），改成依主題取值。
const SHADE = "light-dark(rgb(0 0 0 / 0.07), rgb(0 0 0 / 0.4))";
const SCROLL_SHADOW = [
  "linear-gradient(var(--surface) 40%, transparent) top / 100% 22px no-repeat local",
  "linear-gradient(transparent, var(--surface) 60%) bottom / 100% 22px no-repeat local",
  `linear-gradient(${SHADE}, transparent) top / 100% 14px no-repeat scroll`,
  `linear-gradient(transparent, ${SHADE}) bottom / 100% 14px no-repeat scroll`,
].join(", ");

const LABEL = "text-[11px] font-medium tracking-[0.14em] text-muted uppercase";

/** 當年各賽事的出賽數據（概覽「年份 Results」每列懸停顯示；使用者 2026-11-25）。 */
export type EventStats = Record<
  string,
  { games: number; rate: number | null; kda: number | "perfect" | null }
>;

export function PlayerRatingSection({
  rating,
  eventStats,
}: {
  rating: PlayerRating;
  /** 和評分同一年的各賽事場數、勝率、KDA（賽事 ID → 數據）；年份不同時不傳。 */
  eventStats?: EventStats;
}) {
  const roleName = TRANSFER_ROLE_NAMES[rating.role] ?? rating.role;
  const career = rating.career;
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section aria-labelledby="rating-heading" className="flex flex-col">
        <h2
          id="rating-heading"
          className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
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
              // 名次、勝率兩欄標籤與數字置中（使用者 2026-11-26）。
              <span className="flex flex-col items-center">
                <span className={LABEL}>{roleName} rank</span>
                <span className="mt-2 text-2xl leading-none font-bold tabular-nums">
                  <span className={topRankTone(rating.roleRank.rank, "text-foreground")}>
                    {rating.roleRank.rank}
                  </span>
                  <span className="text-xs font-normal text-muted">/{rating.roleRank.of}</span>
                </span>
              </span>
            )}
            {/* 使用者 2026-11-24：勝率和名次一樣大字顯示（評分涵蓋的同一批比賽）。 */}
            {rating.games > 0 && (
              <span className="flex flex-col items-center">
                <span className={LABEL}>Win rate</span>
                <span
                  className={`mt-2 text-2xl leading-none font-bold tabular-nums ${rateTone(rating.wins / rating.games, rating.games)}`}
                >
                  {/* 和名次的「/66」一樣：數字大字、單位小字，兩欄視覺大小一致（使用者 2026-11-24）。 */}
                  {formatPct(rating.wins / rating.games).replace("%", "")}
                  <span className="text-xs font-normal">%</span>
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
                  {g.score ?? <Missing />}
                </span>
              </span>
            ))}
          </div>
        </div>
      </section>
      <section aria-labelledby="rating-honors-heading" className="flex flex-col">
        <h2
          id="rating-honors-heading"
          className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
        >
          <Trophy size={14} aria-hidden="true" />
          Honors
          <span className="section-sub">生涯成就</span>
          <InfoTip label={HONORS_NOTE} />
        </h2>
        <div className="flex flex-1 flex-col rounded-xl bg-surface px-4 py-3.5">
          <span className={LABEL}>Career honors</span>
          <span className="mt-2 flex items-baseline gap-1">
            <span
              className={`text-4xl leading-none font-bold tracking-tight tabular-nums ${career ? "text-accent" : "text-muted"}`}
            >
              {career?.score ?? 0}
            </span>
            <span className="text-xs text-muted tabular-nums">/100</span>
          </span>
          {/* 冠軍數（國際賽在前、國內依賽區權重）。 */}
          {career && career.titles.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-border/50 pt-3 text-xs text-muted">
              {career.titles.map((t) => (
                <li key={t.event}>
                  <Tip
                    label={`${t.event} 冠軍 ${t.count} 次${t.intl ? "（國際賽）" : "（國內季後賽與盃賽，乘賽區權重計分）"}`}
                    mode="float"
                  >
                    <span className="flex items-center gap-1.5 tabular-nums">
                      {t.logo ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                        <img src={t.logo} alt="" className="size-4 object-contain" />
                      ) : null}
                      <span>{t.event}</span>
                      <span
                        className={`font-semibold ${t.intl ? "text-accent" : "text-foreground"}`}
                      >
                        ×{t.count}
                      </span>
                    </span>
                  </Tip>
                </li>
              ))}
            </ul>
          )}
          {/* 當年成績（使用者 2026-11-25 選 C）：大字是生涯成就，下面的清單跟著頁面年份，列出這一年每個賽事的名次；
              生涯逐項清單移到經歷分頁（CareerHonorsList）。旁邊附轉會頁用的近期成就加分，懸停說明差別。
              區塊高度跟著左邊 Rating 卡，超出時在卡片內捲動（捲動陰影，不把文字漸隱、不模糊）。 */}
          <div className="relative mt-3 min-h-28 flex-1 border-t border-border/50">
            <div className="absolute inset-0 flex flex-col pt-3">
              <span className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-muted">{rating.year} Results</span>
                {rating.recentHonors > 0 && (
                  <Tip
                    label={`近期成就加分 +${rating.recentHonors}：轉會頁戰隊評分用的數字，只算近三屆國際賽（最新一屆 ×1、上一屆 ×0.4、再上一屆 ×0.15，同一賽事連續兩屆前四再 ×1.3）。上面的大字是生涯成就，兩者分開計算。`}
                    mode="float"
                    align="right"
                  >
                    <span className="text-accent">+{rating.recentHonors}</span>
                  </Tip>
                )}
              </span>
              {rating.season.length > 0 ? (
                <ul
                  className="mt-2 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto text-xs text-muted"
                  style={{ background: SCROLL_SHADOW }}
                >
                  {rating.season.map((r, i) => {
                    // 懸停顯示這個賽事當年的場數、勝率、KDA（原本經歷分頁的出賽歷程；國內是全年合計）。
                    const st = eventStats?.[r.competitionId];
                    const name = <span className="truncate">{r.event}</span>;
                    // 名次一律靠右對齊成一欄（使用者 2026-11-25：有懸停說明的列名次跟在名稱後、
                    // 盃賽列靠右，對不齊）；懸停說明只包住名稱，不影響整列排版。
                    return (
                      <li
                        key={`${r.event}${i}`}
                        className="flex w-full items-center gap-1.5 tabular-nums"
                      >
                        {r.logo ? (
                          // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                          <img src={r.logo} alt="" className="size-3.5 object-contain" />
                        ) : null}
                        {st && st.games > 0 ? (
                          <Tip
                            label={`${r.event.split(" ")[0]} ${rating.year}${r.event.includes(" ") ? "（全年合計）" : ""}：${st.games} Games · 勝率 ${st.rate === null ? "–" : formatPct(st.rate)} · ${st.kda === null ? "–" : st.kda === "perfect" ? "Perfect" : st.kda.toFixed(1)} KDA`}
                            mode="float"
                            nowrap
                            className="min-w-0"
                          >
                            {name}
                          </Tip>
                        ) : (
                          name
                        )}
                        {/* 盃賽只列出、不算進成就與評分（使用者 2026-11-25）。 */}
                        {r.cup && <span className="shrink-0 text-[10px] text-muted/70">Cup</span>}
                        <span
                          className={`ml-auto shrink-0 ${r.placement === 1 ? "font-semibold text-accent rank-first" : "text-foreground/85"}`}
                        >
                          #{r.place}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <span className="mt-2 text-xs text-muted">這一年沒有決勝賽事的名次</span>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/**
 * 經歷分頁的生涯成就逐項清單（使用者 2026-11-25 選 C：從選手頁 Honors 卡移過來）：
 * 生涯分、冠軍數與每一筆加分（依賽事類別、新到舊，連冠標 B2B）。
 */
/**
 * 懸停卡的共用版型（使用者 2026-11-28：懸停裡的分數也要上色、賽事用 Logo）：
 * 第一行是上色的主數字（可帶 Logo），下面是灰色的說明文字。label 仍給螢幕閱讀器。
 */
function TipBody({ head, note }: { head: React.ReactNode; note: string }) {
  return (
    <span className="flex max-w-[22rem] flex-col gap-1 text-xs">
      <span className="flex items-center gap-1.5 tabular-nums">{head}</span>
      <span className="leading-relaxed text-muted">{note}</span>
    </span>
  );
}

export function CareerHonorsList({
  career,
  cups = [],
  who = "選手",
  record,
}: {
  career: PlayerRating["career"];
  /** 盃賽名次：列在最後，不計分（使用者 2026-11-25）。 */
  cups?: PlayerRating["cups"];
  /** 名次說明用：選手或教練。 */
  who?: "選手" | "教練";
  /** 生涯綜合勝負（選手：所有出賽；教練：任期內國內＋國際）。 */
  record?: { wins: number; games: number };
}) {
  if (!career && cups.length === 0) return null;
  return (
    <section aria-labelledby="career-score-heading" className="mt-6">
      <h2
        id="career-score-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <Trophy size={14} aria-hidden="true" />
        Career Honors
        <span className="section-sub">生涯成就分</span>
        <InfoTip label={HONORS_NOTE} />
      </h2>
      <div className="rounded-xl bg-surface px-4 py-3.5">
        <span className="flex flex-wrap items-start gap-x-10 gap-y-4 py-1">
          {/* 分數與冠軍數之間多留一點（使用者 2026-11-28），兩者都有懸停說明。 */}
          <Tip
            label={`生涯成就 ${career?.score ?? 0}／100（原始分 ${career?.raw ?? 0}）：國際賽名次與國內季後賽冠亞軍加總後換算，越高越難再加分、不會滿分；下面逐項列出每一筆加分`}
            card={
              <TipBody
                head={
                  <>
                    <span className="text-base font-bold text-accent">{career?.score ?? 0}</span>
                    <span className="text-muted">/100 · raw {career?.raw ?? 0}</span>
                  </>
                }
                note="國際賽名次與國內季後賽冠亞軍加總後換算，越高越難再加分、不會滿分；下面逐項列出每一筆加分"
              />
            }
            mode="float"
            className="mr-2"
          >
            {/* 標籤 Honor score（使用者 2026-11-28：旁邊各欄都有標籤，分數也要有）。 */}
            <span className="flex flex-col">
              <span className={LABEL}>Honor score</span>
              <span className="mt-2 flex h-8 items-end gap-1">
                <span className="text-3xl leading-none font-bold tracking-tight text-accent tabular-nums">
                  {career?.score ?? 0}
                </span>
                <span className="text-xs text-muted tabular-nums">/100</span>
              </span>
            </span>
          </Tip>
          {/* 生涯成就分的全球與賽區名次＋綜合勝率（使用者 2026-11-28），放在分數和冠軍數中間；
              樣式同 Rating 卡的名次／勝率（標籤在上、大字數字、總數與單位小字）。
              全球名次標籤只寫 Rank、賽區名次用賽區 Logo＋Rank。 */}
          {career?.ranks && (
            <Tip
              label={`生涯成就分全球第 ${career.ranks.world.rank} 名（共 ${career.ranks.world.of} 位有成績的${who}）`}
              card={
                <TipBody
                  head={
                    <>
                      <span className="text-muted">World</span>
                      <span
                        className={`text-base font-bold ${topRankTone(career.ranks.world.rank, "text-foreground")}`}
                      >
                        #{career.ranks.world.rank}
                      </span>
                      <span className="text-muted">/{career.ranks.world.of}</span>
                    </>
                  }
                  note={`生涯成就分的全球名次（共 ${career.ranks.world.of} 位有成績的${who}）`}
                />
              }
              mode="float"
            >
              <span className="flex flex-col items-center">
                <span className={LABEL}>Rank</span>
                <span className="mt-2 flex h-8 items-end text-2xl leading-none font-bold tabular-nums">
                  <span className={topRankTone(career.ranks.world.rank, "text-foreground")}>
                    {career.ranks.world.rank}
                  </span>
                  <span className="text-xs font-normal text-muted">/{career.ranks.world.of}</span>
                </span>
              </span>
            </Tip>
          )}
          {career?.ranks?.region && (
            <Tip
              label={`生涯成就分在 ${career.ranks.region.code} 第 ${career.ranks.region.rank} 名（共 ${career.ranks.region.of} 位；賽區＝國內加分最多的聯賽）`}
              card={
                <TipBody
                  head={
                    <>
                      {career.ranks.region.logo ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽區 Logo，小圖
                        <img
                          src={career.ranks.region.logo}
                          alt=""
                          className="size-4 object-contain"
                        />
                      ) : (
                        <span className="text-muted">{career.ranks.region.code}</span>
                      )}
                      <span
                        className={`text-base font-bold ${topRankTone(career.ranks.region.rank, "text-foreground")}`}
                      >
                        #{career.ranks.region.rank}
                      </span>
                      <span className="text-muted">/{career.ranks.region.of}</span>
                    </>
                  }
                  note={`生涯成就分在 ${career.ranks.region.code} 的名次（共 ${career.ranks.region.of} 位；賽區＝國內加分最多的聯賽）`}
                />
              }
              mode="float"
            >
              <span className="flex flex-col items-center">
                <span className={`${LABEL} flex items-center gap-1`}>
                  {career.ranks.region.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽區 Logo，小圖
                    <img
                      src={career.ranks.region.logo}
                      alt={career.ranks.region.code}
                      className="size-3.5 object-contain"
                    />
                  ) : (
                    career.ranks.region.code
                  )}
                  Rank
                </span>
                <span className="mt-2 flex h-8 items-end text-2xl leading-none font-bold tabular-nums">
                  <span className={topRankTone(career.ranks.region.rank, "text-foreground")}>
                    {career.ranks.region.rank}
                  </span>
                  <span className="text-xs font-normal text-muted">/{career.ranks.region.of}</span>
                </span>
              </span>
            </Tip>
          )}
          {record && record.games > 0 && (
            <Tip
              label={`生涯綜合勝率：${record.wins} 勝 ${record.games - record.wins} 敗（${record.games} 局，${who === "教練" ? "任期內執教隊伍的國內＋國際單局，盃賽不算" : "本站收錄的所有正式對局"}）`}
              card={
                <TipBody
                  head={
                    <>
                      <span
                        className={`text-base font-bold ${rateTone(record.wins / record.games, record.games)}`}
                      >
                        {formatPct(record.wins / record.games)}
                      </span>
                      <RecordText wins={record.wins} losses={record.games - record.wins} />
                      <span className="text-muted">{record.games} G</span>
                    </>
                  }
                  note={
                    who === "教練"
                      ? "生涯綜合勝率：任期內執教隊伍的國內＋國際單局，盃賽不算"
                      : "生涯綜合勝率：本站收錄的所有正式對局"
                  }
                />
              }
              mode="float"
            >
              <span className="mr-6 flex flex-col items-center">
                <span className={LABEL}>Win rate</span>
                <span
                  className={`mt-2 flex h-8 items-end text-2xl leading-none font-bold tabular-nums ${rateTone(record.wins / record.games, record.games)}`}
                >
                  {formatPct(record.wins / record.games).replace("%", "")}
                  <span className="text-xs font-normal">%</span>
                </span>
              </span>
            </Tip>
          )}
          {/* 冠軍數自成一組，組內間距較小（整列各欄間距加大後，冠軍數之間不該跟著拉開）。 */}
          <span className="flex flex-wrap items-center gap-x-5 gap-y-2 self-end pb-0.5">
            {(career?.titles ?? []).map((t) => (
              <Tip
                key={t.event}
                label={`${t.event} 冠軍 ${t.count} 次${t.intl ? "（國際賽）" : "（國內季後賽與盃賽，乘賽區權重計分）"}`}
                card={
                  <TipBody
                    head={
                      <>
                        {t.logo ? (
                          // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                          <img src={t.logo} alt="" className="size-4 object-contain" />
                        ) : (
                          <span>{t.event}</span>
                        )}
                        <span
                          className={`text-base font-bold ${t.intl ? "text-accent" : "text-foreground"}`}
                        >
                          ×{t.count}
                        </span>
                      </>
                    }
                    note={`${t.event} 冠軍 ${t.count} 次${t.intl ? "（國際賽）" : "（國內季後賽與盃賽，乘賽區權重計分）"}`}
                  />
                }
                mode="float"
              >
                <span className="flex items-center gap-1.5 text-xs text-muted tabular-nums">
                  {t.logo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                    <img src={t.logo} alt="" className="size-4 object-contain" />
                  ) : null}
                  {t.event}
                  <span className={`font-semibold ${t.intl ? "text-accent" : "text-foreground"}`}>
                    ×{t.count}
                  </span>
                </span>
              </Tip>
            ))}
          </span>
        </span>
        <ul className="mt-3 grid gap-x-8 gap-y-1.5 border-t border-border/50 pt-3 text-xs text-muted sm:grid-cols-2">
          {(career?.top ?? []).map((h, i) => (
            <li key={`${h.event}${h.year}${i}`} className="flex items-center gap-1.5 tabular-nums">
              {h.logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                <img src={h.logo} alt="" className="size-3.5 object-contain" />
              ) : null}
              <span className="truncate">
                {h.year} {h.event}
                {h.place && <span className="text-foreground/85"> #{h.place}</span>}
              </span>
              {h.streak && (
                <Tip label="Back-to-back（連冠）：上一屆也奪冠，這一座 ×1.25" mode="float">
                  <span className="text-[10px] text-accent/80">B2B</span>
                </Tip>
              )}
              <span className="ml-auto text-accent">+{h.points}</span>
            </li>
          ))}
          {/* 盃賽：列在最後、不計分（使用者 2026-11-25），加分欄寫「–」並懸停說明。 */}
          {cups.map((c, i) => (
            <li
              key={`cup${c.event}${c.year}${i}`}
              className="flex items-center gap-1.5 tabular-nums"
            >
              {c.logo ? (
                // eslint-disable-next-line @next/next/no-img-element -- 本機快取的賽事 Logo，小圖
                <img src={c.logo} alt="" className="size-3.5 object-contain" />
              ) : null}
              <span className="truncate">
                {c.year} {c.event}
                <span className="text-foreground/85"> #{c.place.replace(/^#/, "")}</span>
              </span>
              <span className="text-[10px] text-muted/70">Cup</span>
              <Tip
                label="盃賽只列出，不算進生涯成就"
                mode="float"
                align="right"
                nowrap
                className="ml-auto"
              >
                <Missing />
              </Tip>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
