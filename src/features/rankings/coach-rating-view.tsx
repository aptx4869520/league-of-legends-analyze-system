/**
 * 排行頁 Coach Rating 分頁（使用者 2026-11-28，A 表格＋C 今年／生涯切換＋D 右欄各賽區前五）。
 * Season：某一年的教練評分（聯賽／國際分欄）；Career：生涯成就分與冠軍數。勝率一律是生涯（國內＋國際）。
 * 伺服器元件；模式與年份用網址參數 cm、cy 切換。
 */
import Link from "next/link";
import { RecordText } from "@/features/common/record-text";
import { Tip } from "@/features/common/tip";
import { formatPct, rateTone } from "@/features/common/viz";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { ratingTone, topRankTone } from "@/lib/stats/metric-tone";
import type { CoachRankRow } from "@/server/services/esports/coach-rankings";
import type { TeamLeader } from "./team-leaders";
import { Missing } from "@/features/common/missing";

export type CoachRatingMode = "season" | "career";

const HEAD = "px-2.5 py-2 font-normal";

function Bar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <span className="relative h-[5px] flex-1 rounded-full bg-foreground/[0.06]">
      <span
        className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-accent/15 via-accent/50 to-accent"
        style={{ width: `${pct}%` }}
      >
        <span
          aria-hidden="true"
          className="absolute top-1/2 right-0 size-[7px] translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_6px_var(--accent)]"
        />
      </span>
    </span>
  );
}

function Num({ v }: { v: number | null }) {
  return v === null ? (
    <Missing />
  ) : (
    <span className={`font-semibold ${ratingTone(v)}`}>{v.toFixed(1)}</span>
  );
}

export function CoachRatingTable({
  rows,
  mode,
  year,
}: {
  rows: CoachRankRow[];
  mode: CoachRatingMode;
  year: number;
}) {
  const season = mode === "season";
  if (rows.length === 0)
    return (
      <div className="rounded-xl bg-surface p-6 text-sm text-muted">
        {season ? `${year} 年沒有教練評分（本站沒有這年的比賽資料）。` : "沒有教練生涯成就資料。"}
      </div>
    );
  return (
    <div
      data-region
      className="overflow-x-auto rounded-xl bg-surface min-[1280px]:overflow-visible"
    >
      <table className="w-full min-w-[52rem] table-fixed text-sm">
        <caption className="sr-only">
          {season ? `${year} 教練評分排行` : "教練生涯成就排行"}
        </caption>
        <colgroup>
          {/* 名次、Coach、Team 收窄，賽區自成 Region 欄（使用者 2026-11-28「整體左移、賽區補上表頭」，同 Team Rating）。 */}
          {/* Team、Region、Rating 三欄間距相等（Region 收窄、Rating 左側多留空，使用者 2026-11-28）。 */}
          <col className="w-10" />
          <col className="w-[8.5rem]" />
          <col className="w-20" />
          <col className="w-12" />
          <col />
          {season ? (
            <>
              <col className="w-20" />
              <col className="w-20" />
            </>
          ) : (
            <col className="w-20" />
          )}
          <col className="w-24" />
          <col className="w-20" />
        </colgroup>
        <thead className="sticky top-14 z-20">
          <tr className="h-8 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
            <th scope="col" className={`${HEAD} text-right`}>
              <span className="sr-only">名次</span>
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Coach
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Team
            </th>
            <th scope="col" className="py-2 text-center font-normal">
              Region
            </th>
            <th scope="col" className={`${HEAD} pl-4 text-left`}>
              <Tip
                label={
                  season
                    ? `${year} 教練評分（0～100，50＝平均）：執教隊伍各賽段的單局勝率加權，主教練全額、教練團成員算一半`
                    : "生涯成就分（0～100）：任期內執教隊伍的國際賽名次與國內季後賽冠亞軍，和教練頁 Career Honors 同一個分數"
                }
                mode="float"
              >
                <span>{season ? "Rating" : "Honor score"}</span>
              </Tip>
            </th>
            {season ? (
              <>
                <th scope="col" className={`${HEAD} text-center`}>
                  <Tip label="聯賽分數：只算聯賽賽段（S1～S3）" mode="float">
                    <span>League</span>
                  </Tip>
                </th>
                <th scope="col" className={`${HEAD} text-center`}>
                  <Tip label="國際分數：只算國際賽（First Stand、MSI、Worlds）" mode="float">
                    <span>Intl</span>
                  </Tip>
                </th>
              </>
            ) : (
              <th scope="col" className={`${HEAD} text-center`}>
                <Tip label="執教期間的冠軍數（國際賽＋國內季後賽）" mode="float">
                  <span>Titles</span>
                </Tip>
              </th>
            )}
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="生涯戰績（勝-敗）：任期內執教隊伍的國內＋國際單局，盃賽不算" mode="float">
                <span>W-L</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="生涯勝率：同左邊的生涯戰績" mode="float" align="right">
                <span>W%</span>
              </Tip>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map((r) => (
            <tr key={r.key} data-search={`${r.name} ${r.team?.code ?? ""}`} className="h-10">
              <td
                className={`px-2.5 text-right text-sm font-semibold tabular-nums ${topRankTone(r.rank)}`}
              >
                {r.rank}
              </td>
              <td className="px-2.5">
                <span className="flex min-w-0 items-baseline gap-2">
                  {r.playerId ? (
                    <Link
                      href={`/players/${r.playerId}`}
                      className="truncate font-medium hover:text-accent"
                    >
                      {r.name}
                    </Link>
                  ) : (
                    <span className="truncate font-medium">{r.name}</span>
                  )}
                  {r.head && <span className="shrink-0 text-[0.625rem] text-accent/80">HC</span>}
                </span>
              </td>
              <td className="pr-0 pl-2.5">
                {r.team ? (
                  <Link
                    href={`/teams/${r.team.id}`}
                    className="flex min-w-0 items-center gap-2 hover:text-accent"
                  >
                    <TeamMark team={r.team} size={18} />
                    <span className="truncate">{r.team.code}</span>
                  </Link>
                ) : (
                  <Missing />
                )}
              </td>
              <td>
                {/* Logo 用 flex 置中，才會正對 Region 表頭（使用者 2026-11-28）。 */}
                <span className="flex justify-center">
                  {r.league ? (
                    <CompetitionMark competition={{ id: r.league }} size={14} />
                  ) : (
                    <Missing />
                  )}
                </span>
              </td>
              <td className="px-2.5 pl-4">
                <span className="flex items-center gap-3">
                  <span
                    className={`w-12 shrink-0 font-semibold tabular-nums ${season ? ratingTone(r.score) : "text-accent"}`}
                  >
                    {season ? r.score.toFixed(1) : r.score}
                  </span>
                  <Bar value={r.score} />
                  {/* 這個分數用了幾局（使用者 2026-11-28 選 B：局數併進 Rating，不另開一欄）。 */}
                  <Tip
                    label={
                      season
                        ? `${year} 計入教練評分的局數（教練團成員的局數算一半）`
                        : "生涯執教局數（國內＋國際，盃賽不算）"
                    }
                    mode="float"
                  >
                    <span className="w-12 shrink-0 text-right text-xs text-muted tabular-nums">
                      {r.games > 0 ? `${Math.round(r.games)} G` : <Missing />}
                    </span>
                  </Tip>
                </span>
              </td>
              {season ? (
                <>
                  <td className="px-2.5 text-center tabular-nums">
                    <Num v={r.leagueScore} />
                  </td>
                  <td className="px-2.5 text-center tabular-nums">
                    <Num v={r.intlScore} />
                  </td>
                </>
              ) : (
                <td className="px-2.5 text-center font-semibold tabular-nums">
                  {r.titles > 0 ? <span className="text-accent">×{r.titles}</span> : <Missing />}
                </td>
              )}
              {/* 生涯戰績與勝率拆成兩欄、各自置中（使用者 2026-11-28）。 */}
              <td className="px-2.5 text-center text-xs tabular-nums">
                {r.played > 0 ? (
                  <RecordText wins={r.wins} losses={r.played - r.wins} />
                ) : (
                  <Missing />
                )}
              </td>
              <td
                className={`px-2.5 text-center text-xs tabular-nums ${r.played > 0 ? rateTone(r.wins / r.played, r.played) : "text-muted"}`}
              >
                {r.played > 0 ? formatPct(r.wins / r.played) : <Missing />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** 右欄各賽區前五（D）：rows 已依分數排序，賽區順序即各賽區最高分的順序。 */
export function coachRegionTop(
  rows: CoachRankRow[],
  mode: CoachRatingMode,
): Array<{ league: string; items: TeamLeader[] }> {
  const out: Array<{ league: string; items: TeamLeader[] }> = [];
  for (const r of rows) {
    if (!r.league) continue;
    let g = out.find((x) => x.league === r.league);
    if (!g) out.push((g = { league: r.league, items: [] }));
    if (g.items.length >= 5) continue;
    g.items.push({
      key: r.key,
      team: r.team,
      name: r.name,
      value: mode === "season" ? r.score.toFixed(1) : String(r.score),
      tone: mode === "season" ? ratingTone(r.score) : "text-accent",
      tip:
        mode === "season"
          ? `${r.name}${r.team ? `（${r.team.code}）` : ""} 教練評分 ${r.score.toFixed(1)}，全球第 ${r.rank}`
          : `${r.name}${r.team ? `（${r.team.code}）` : ""} 生涯成就 ${r.score}，全球第 ${r.rank}`,
    });
  }
  return out;
}
