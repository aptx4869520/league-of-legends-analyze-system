/**
 * 排行頁 Team Rating 分頁（使用者 2026-11-28：A 表格為主，B 組成長條／C 賽區分欄／D 散點圖切換，
 * 另加去年→今年的升降）。戰隊評分＝五位先發的選手評分＋成就加分合計（team-rankings.ts），
 * 和隊伍頁 Team Score 同一個數字。伺服器元件；檢視用網址參數 tv 切換。
 */
import Link from "next/link";
import { TrendingDown, TrendingUp } from "lucide-react";
import { InfoTip, Tip } from "@/features/common/tip";
import { RoleIcon } from "@/features/common/viz";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { TransferRoleIcon } from "@/features/transfers/transfer-role-icon";
import { midpointTone, ratingTone, topRankTone } from "@/lib/stats/metric-tone";
import type { TeamRankings, TeamRatingRow } from "@/server/services/esports/team-rankings";
import { Missing } from "@/features/common/missing";

export type TeamRatingView = "table" | "stack" | "league" | "scatter" | "change";
export const TEAM_RATING_VIEWS: TeamRatingView[] = [
  "table",
  "stack",
  "league",
  "scatter",
  "change",
];

const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
const ROLE_LABEL: Record<(typeof ROLES)[number], string> = {
  top: "TOP",
  jungle: "JG",
  mid: "MID",
  bot: "BOT",
  support: "SUP",
};
/** B 組成長條的位置色（漸層，UI 第 38 條）；只在這個檢視用來區分五個位置。 */
const ROLE_COLOR: Record<(typeof ROLES)[number], string> = {
  top: "#c96b4b",
  jungle: "#5fa36a",
  mid: "#5c8fd6",
  bot: "#c9a227",
  support: "#9a7bd1",
};
const HEAD = "px-2.5 py-2 font-normal";
/** 升降幅檢視的欄寬（Team、賽區、去年→今年、Change 長條＋數字、Rank）。 */
const CHANGE_GRID =
  "grid grid-cols-[7rem_1.25rem_10rem_1fr_6rem_8rem] items-center gap-x-8 text-sm";
const SCORE_NOTE =
  "戰隊評分：五位先發的選手評分（0～100）加上各自的成就加分合計，和隊伍頁 Team Score、轉會頁點圖同一個數字";

function Delta({
  row,
  digits = 1,
  available = true,
  reverse = false,
}: {
  row: TeamRatingRow;
  digits?: number;
  /** 去年的分數檔是否存在（sync:team-ratings）。 */
  available?: boolean;
  /** 去年陣容檢視（比較的是今年）：比較欄空白代表今年沒有這隊。 */
  reverse?: boolean;
}) {
  if (!available)
    return (
      <Tip label="尚未計算去年的戰隊評分（npm run sync:team-ratings）" mode="float" align="right">
        <Missing />
      </Tip>
    );
  if (row.prevScore === null && reverse)
    return (
      <Tip label="今年沒有這隊，或今年的先發陣容不齊" mode="float">
        <Missing />
      </Tip>
    );
  if (row.prevScore === null)
    return (
      <Tip label="去年沒有這隊，或去年的先發陣容不齊（算不出去年的戰隊評分）" mode="float">
        <span className="text-[0.6875rem] text-muted">New</span>
      </Tip>
    );
  const d = row.score - row.prevScore;
  const cls = Math.abs(d) < 0.05 ? "text-muted" : d > 0 ? "text-win" : "text-loss";
  return (
    <span className={`tabular-nums ${cls}`}>
      {d > 0 ? "▲" : d < 0 ? "▼" : ""}
      {Math.abs(d).toFixed(digits)}
    </span>
  );
}

/**
 * 升降幅檢視的「去年 → 今年」：三格對齊，每列的箭頭都在同一條直線上（使用者 2026-11-28「→ 對齊」），
 * 去年右靠、今年左靠；新隊伍的去年放短橫線並在格內置中。
 */
function ScoreFromTo({ from, to }: { from: React.ReactNode; to: React.ReactNode }) {
  return (
    <span className="grid grid-cols-[3.25rem_auto_3.25rem] items-center justify-center gap-2 tabular-nums">
      <span className="text-right text-muted">{from}</span>
      <span className="text-muted">→</span>
      <span>{to}</span>
    </span>
  );
}

/** 評分長條（以本表最高分為滿，漸層＋尾端亮點，同 Player Rankings）。 */
function ScoreBar({ value, max }: { value: number; max: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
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

function TeamCell({ row, logoSize = 18 }: { row: TeamRatingRow; logoSize?: number }) {
  return (
    <Link
      href={`/teams/${row.teamId}`}
      className="flex min-w-0 items-center gap-2 font-medium hover:text-accent"
    >
      <TeamMark team={row.team} size={logoSize} />
      <span className="truncate">{row.code}</span>
    </Link>
  );
}

function LeagueMark({ row }: { row: TeamRatingRow }) {
  return (
    <Tip label={`${row.leagueCode} 第 ${row.leagueRank} 名`} mode="float">
      <CompetitionMark competition={{ id: row.league }} size={14} />
    </Tip>
  );
}

/** A：表格（比照 Player Rankings）。 */
function TableView({ data, rows }: { data: TeamRankings; rows: TeamRatingRow[] }) {
  const max = Math.max(...data.rows.map((r) => r.score));
  return (
    <div
      data-region
      className="overflow-x-auto rounded-xl bg-surface min-[1280px]:overflow-visible"
    >
      <table className="w-full min-w-[66rem] table-fixed text-sm">
        <caption className="sr-only">{data.year} 戰隊評分排行</caption>
        <colgroup>
          {/* 名次、Team、Region 收窄，Team Score 長條跟著變長（使用者 2026-11-28「整體左移」）。 */}
          <col className="w-10" />
          <col className="w-[5.25rem]" />
          <col className="w-14" />
          <col />
          <col className="w-20" />
          {ROLES.map((r) => (
            <col key={r} className="w-28" />
          ))}
          <col className="w-28" />
        </colgroup>
        <thead className="sticky top-14 z-20">
          <tr className="h-8 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
            <th scope="col" className={`${HEAD} text-right`}>
              <span className="sr-only">名次</span>
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Team
            </th>
            {/* 賽區 Logo 自成一欄、補上表頭（使用者 2026-11-28）。 */}
            <th scope="col" className="py-2 text-center font-normal">
              Region
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              <Tip label={SCORE_NOTE} mode="float">
                <span>Team Score</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} pr-5 text-right`}>
              <Tip
                label={
                  data.prevYear > data.year
                    ? `和 ${data.prevYear} 年（最新）比：同一隊今年的先發陣容與分數；—＝今年沒有這隊`
                    : `和 ${data.prevYear} 年比：去年的先發陣容、同一套算法的戰隊評分；New＝去年沒有這隊或陣容不齊`
                }
                mode="float"
              >
                <span>vs &apos;{String(data.prevYear).slice(2)}</span>
              </Tip>
            </th>
            {ROLES.map((r) => (
              <th key={r} scope="col" className={`${HEAD} text-left`}>
                <Tip label={`${ROLE_LABEL[r]} 先發與選手評分；懸停看成就加分`} mode="float">
                  <span className="inline-flex items-center gap-1">
                    <RoleIcon role={r} size={12} />
                    {ROLE_LABEL[r]}
                  </span>
                </Tip>
              </th>
            ))}
            <th scope="col" className={`${HEAD} text-left border-l border-border/60`}>
              <Tip
                label="主教練與教練分數（最近一個有分數的年份），不算進戰隊評分"
                mode="float"
                align="right"
              >
                <span className="inline-flex items-center gap-1">
                  <TransferRoleIcon role="coach" size={12} />
                  Coach
                </span>
              </Tip>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map((r) => (
            <tr
              key={r.teamId}
              data-search={`${r.code} ${r.name} ${r.members.map((m) => m.name ?? "").join(" ")}`.toLowerCase()}
              className="h-10 hover-glow"
            >
              <td className="px-2.5 text-right font-semibold tabular-nums">
                <span className={topRankTone(r.rank, "text-muted")}>{r.rank}</span>
              </td>
              <td className="px-2.5">
                <TeamCell row={r} />
              </td>
              <td>
                <span className="flex justify-center">
                  <LeagueMark row={r} />
                </span>
              </td>
              <td className="px-2.5">
                <span className="flex items-center gap-3">
                  <span className="w-12 shrink-0 font-semibold text-foreground tabular-nums">
                    {r.score.toFixed(1)}
                  </span>
                  <ScoreBar value={r.score} max={max} />
                </span>
              </td>
              <td className="px-2.5 pr-5 text-right text-xs">
                <Tip
                  label={
                    r.prevScore === null
                      ? data.prevYear > data.year
                        ? "今年沒有這隊，或今年的先發陣容不齊"
                        : "去年沒有這隊，或去年的先發陣容不齊"
                      : data.prevYear > data.year
                        ? `${data.year} 年 ${r.score.toFixed(1)}（第 ${r.rank} 名）→ ${data.prevYear} 年 ${r.prevScore.toFixed(1)}（第 ${r.prevRank} 名）；▲＝${data.year} 年較高`
                        : `${data.prevYear} 年 ${r.prevScore.toFixed(1)}（第 ${r.prevRank} 名）→ ${data.year} 年 ${r.score.toFixed(1)}（第 ${r.rank} 名）`
                  }
                  mode="float"
                  align="right"
                >
                  <Delta
                    row={r}
                    available={data.prevAvailable}
                    reverse={data.prevYear > data.year}
                  />
                </Tip>
              </td>
              {ROLES.map((role) => {
                const m = r.members.find((x) => x.role === role);
                return (
                  <td key={role} className="px-2.5 text-xs">
                    {m?.name ? (
                      <Tip
                        label={`${m.name}：選手評分 ${m.rating?.toFixed(1) ?? "–"}${m.intl > 0 ? `，成就加分 +${m.intl.toFixed(1)}` : ""}`}
                        mode="float"
                        className="max-w-full"
                      >
                        <span className="flex min-w-0 items-baseline gap-1.5">
                          {m.playerId ? (
                            <Link
                              href={`/players/${m.playerId}`}
                              className="truncate text-foreground/90 hover:text-accent"
                            >
                              {m.name}
                            </Link>
                          ) : (
                            <span className="truncate">{m.name}</span>
                          )}
                          <span className={`shrink-0 tabular-nums ${ratingTone(m.rating)}`}>
                            {m.rating?.toFixed(1) ?? <Missing />}
                          </span>
                        </span>
                      </Tip>
                    ) : (
                      <Missing />
                    )}
                  </td>
                );
              })}
              <td className="border-l border-border/60 px-2.5 text-xs">
                {r.coach?.name ? (
                  // 和選手欄一樣有懸停說明（使用者 2026-11-28）。
                  <Tip
                    label={`${r.coach.name}：教練評分 ${r.coach.coachScore?.toFixed(1) ?? "–"}（0～100，50＝平均；執教隊伍各賽段的單局勝率加權，不計入戰隊評分）`}
                    mode="float"
                    align="right"
                    className="max-w-full"
                  >
                    <span className="flex min-w-0 items-baseline gap-1.5">
                      {r.coach.playerId ? (
                        <Link
                          href={`/players/${r.coach.playerId}`}
                          className="truncate text-foreground/90 hover:text-accent"
                        >
                          {r.coach.name}
                        </Link>
                      ) : (
                        <span className="truncate">{r.coach.name}</span>
                      )}
                      <span className={`shrink-0 tabular-nums ${ratingTone(r.coach.coachScore)}`}>
                        {r.coach.coachScore?.toFixed(1) ?? <Missing />}
                      </span>
                    </span>
                  </Tip>
                ) : (
                  <Missing />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** B：組成長條，每段＝該位置選手評分＋成就。 */
function StackView({ data, rows }: { data: TeamRankings; rows: TeamRatingRow[] }) {
  const max = Math.max(...data.rows.map((r) => r.score));
  return (
    <div data-region className="rounded-xl bg-surface px-4 py-3">
      {/* 圖例從名次數字開始（名次欄 w-7 靠右，個位數約從 20px 起），和下方長條多留空（使用者 2026-11-28）。 */}
      <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 pl-5 text-[0.6875rem] text-muted">
        {ROLES.map((r) => (
          <span key={r} className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-sm"
              style={{ background: ROLE_COLOR[r] }}
            />
            {ROLE_LABEL[r]}
          </span>
        ))}
        <InfoTip label="每段＝該位置的選手評分＋成就加分，長度以第一名為滿" />
      </p>
      <ul className="divide-y divide-border/50">
        {rows.map((r) => (
          <li
            key={r.teamId}
            data-search={`${r.code} ${r.name}`.toLowerCase()}
            className="flex h-9 items-center gap-3 text-sm"
          >
            <span
              className={`w-7 shrink-0 text-right font-semibold tabular-nums ${topRankTone(r.rank, "text-muted")}`}
            >
              {r.rank}
            </span>
            <span className="w-24 shrink-0">
              <TeamCell row={r} />
            </span>
            <LeagueMark row={r} />
            <span className="w-12 shrink-0 text-right font-semibold tabular-nums">
              {r.score.toFixed(1)}
            </span>
            <span className="flex h-4 flex-1 overflow-hidden rounded bg-foreground/[0.05]">
              {ROLES.map((role) => {
                const m = r.members.find((x) => x.role === role);
                const v = m ? (m.rating ?? 0) + m.intl : 0;
                return (
                  <span key={role} className="h-full" style={{ width: `${(v / max) * 100}%` }}>
                    <Tip
                      label={`${ROLE_LABEL[role]} ${m?.name ?? "–"}：選手評分 ${m?.rating?.toFixed(1) ?? "–"}${m && m.intl > 0 ? ` ＋ 成就 ${m.intl.toFixed(1)}` : ""} ＝ ${v.toFixed(1)}`}
                      mode="float"
                      className="h-full w-full border-r border-background/80 [&>span:first-child]:h-full [&>span:first-child]:w-full"
                    >
                      <span
                        className="flex h-full w-full items-center justify-center overflow-hidden text-[0.625rem] font-semibold text-black/75"
                        style={{
                          background: `linear-gradient(180deg, ${ROLE_COLOR[role]}, color-mix(in oklab, ${ROLE_COLOR[role]} 65%, black))`,
                        }}
                      >
                        <span className="truncate px-1">{m?.name}</span>
                      </span>
                    </Tip>
                  </span>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** C：賽區分欄（各賽區自己的名次，旁邊淡色全球名次）；不受賽區篩選影響。 */
function LeagueView({ data }: { data: TeamRankings }) {
  const groups = new Map<string, TeamRatingRow[]>();
  for (const r of data.rows) groups.set(r.league, [...(groups.get(r.league) ?? []), r]);
  return (
    <div data-region className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4">
      {[...groups.values()].map((list) => (
        <section key={list[0].league} className="rounded-xl bg-surface px-4 py-3">
          {/* 賽區 Logo 對齊下方名次數字那一欄（名次欄 w-5 靠右，Logo 16px 右移 6px，中心對齊個位數，使用者 2026-11-28）。 */}
          <h3 className="mb-1.5 flex items-center gap-2 pl-1.5 text-sm text-muted">
            <CompetitionMark competition={{ id: list[0].league }} size={16} />
            {list[0].leagueCode}
          </h3>
          <ul className="divide-y divide-border/50">
            {list.map((r) => (
              <li
                key={r.teamId}
                data-search={`${r.code} ${r.name}`.toLowerCase()}
                className="flex h-8 items-center gap-2 text-sm"
              >
                <span
                  className={`mr-1.5 w-5 shrink-0 text-right font-semibold tabular-nums ${topRankTone(r.leagueRank, "text-muted")}`}
                >
                  {r.leagueRank}
                </span>
                <span className="min-w-0 flex-1">
                  <TeamCell row={r} logoSize={16} />
                </span>
                <Tip label={`全球第 ${r.rank} 名`} mode="float" align="right">
                  <span
                    className={`text-[0.6875rem] tabular-nums ${topRankTone(r.rank, "text-muted")}`}
                  >
                    #{r.rank}
                  </span>
                </Tip>
                <span className="w-12 text-right font-semibold tabular-nums">
                  {r.score.toFixed(1)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** D：排行＋散點（橫軸五人選手評分合計、縱軸成就合計）。 */
function ScatterView({ data, rows }: { data: TeamRankings; rows: TeamRatingRow[] }) {
  const all = data.rows;
  const x0 = Math.min(...all.map((r) => r.ratingSum));
  const x1 = Math.max(...all.map((r) => r.ratingSum));
  const y1 = Math.max(1, ...all.map((r) => r.intlSum));
  const shown = new Set(rows.map((r) => r.teamId));
  return (
    <div
      data-region
      className="grid gap-4 rounded-xl bg-surface px-4 py-3 lg:grid-cols-[18rem_1fr]"
    >
      <ol className="divide-y divide-border/50">
        {rows.slice(0, 15).map((r) => (
          <li key={r.teamId} className="flex h-8 items-center gap-2 text-sm">
            <span
              className={`mr-1.5 w-6 shrink-0 text-right font-semibold tabular-nums ${topRankTone(r.rank, "text-muted")}`}
            >
              {r.rank}
            </span>
            <span className="min-w-0 flex-1">
              <TeamCell row={r} logoSize={16} />
            </span>
            <LeagueMark row={r} />
            <span className="w-12 text-right font-semibold tabular-nums">{r.score.toFixed(1)}</span>
          </li>
        ))}
      </ol>
      <div className="relative min-h-80 pb-6 pl-6">
        {/* 軸標籤用英文、中文說明放懸停（使用者 2026-11-28）。 */}
        <span className="absolute top-0 left-6 text-[0.6875rem] text-muted">
          <Tip label="成就加分合計：五位先發各自的成就加分相加" mode="float">
            <span>↑ Bonus Total</span>
          </Tip>
        </span>
        <span className="absolute right-0 bottom-0 text-[0.6875rem] text-muted">
          <Tip
            label="五人選手評分合計：五位先發的選手評分（0～100）相加，不含成就"
            mode="float"
            align="right"
          >
            <span>Rating Total →</span>
          </Tip>
        </span>
        <div className="absolute inset-x-6 top-5 bottom-6 border-b border-l border-border/60">
          {all.map((r) => {
            const left = ((r.ratingSum - x0) / Math.max(1, x1 - x0)) * 100;
            const bottom = (r.intlSum / y1) * 100;
            const on = shown.has(r.teamId);
            const label = r.rank <= 8 || r.intlSum >= y1 * 0.35;
            return (
              <span
                key={r.teamId}
                className="absolute -translate-x-1/2 translate-y-1/2"
                style={{ left: `${left}%`, bottom: `${bottom}%` }}
              >
                <Tip
                  label={`${r.code}（第 ${r.rank} 名）：選手評分合計 ${r.ratingSum.toFixed(1)}、成就合計 ${r.intlSum.toFixed(1)}，戰隊評分 ${r.score.toFixed(1)}`}
                  mode="float"
                >
                  <span className="flex items-center gap-1">
                    <span
                      className={`block size-2.5 rounded-full ${on ? "bg-[radial-gradient(circle_at_35%_35%,#ffe08a,var(--accent))] shadow-[0_0_6px_color-mix(in_oklab,var(--accent)_60%,transparent)]" : "bg-foreground/20"}`}
                    />
                    {label && on && <span className="text-[0.625rem] text-muted">{r.code}</span>}
                  </span>
                </Tip>
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** 去年→今年：依分數變化排序（升最多在前），旁邊名次升降。 */
export type ChangeOrder = "rise" | "fall";

function ChangeView({
  data,
  rows,
  order,
  orderHref,
}: {
  data: TeamRankings;
  rows: TeamRatingRow[];
  order: ChangeOrder;
  orderHref: (o: ChangeOrder) => string;
}) {
  if (!data.prevAvailable)
    return (
      <div data-region className="rounded-xl bg-surface p-6 text-sm text-muted">
        尚未計算 {data.prevYear} 年的戰隊評分，執行 npm run sync:team-ratings
        後才有去年→今年的比較。
      </div>
    );
  const withPrev = rows
    .filter((r) => r.prevScore !== null)
    .sort((a, b) => {
      const da = a.score - a.prevScore!;
      const db = b.score - b.prevScore!;
      return order === "fall" ? da - db : db - da;
    });
  const fresh = rows.filter((r) => r.prevScore === null);
  const maxAbs = Math.max(1, ...withPrev.map((r) => Math.abs(r.score - r.prevScore!)));
  return (
    <div data-region className="rounded-xl bg-surface px-4 py-3">
      <p className="mb-2 flex items-center gap-3 text-[0.6875rem] text-muted">
        {/* 說明收進 Info 懸停（使用者 2026-11-28），只留年份。 */}
        <span className="flex items-center gap-1.5 tabular-nums">
          {data.prevYear} → {data.year}
          <InfoTip label="戰隊評分的變化；去年用去年的先發陣容計算" />
        </span>
        {/* 排序切換（使用者 2026-11-28）：箭頭圖示，說明懸停才出現；Rise＝升最多在前，Fall＝降最多在前。 */}
        <span role="group" aria-label="Sort" className="ml-auto flex gap-1">
          {(
            [
              ["rise", "Rise：升最多的在前", <TrendingUp key="r" size={16} aria-hidden="true" />],
              ["fall", "Fall：降最多的在前", <TrendingDown key="f" size={16} aria-hidden="true" />],
            ] as const
          ).map(([o, label, icon]) => (
            <Tip key={o} label={label} mode="float" align="right">
              <Link
                href={orderHref(o)}
                aria-current={order === o ? "page" : undefined}
                aria-label={label}
                className={`flex size-7 items-center justify-center rounded-full ${order === o ? "glow-on text-foreground" : "hover-glow"}`}
              >
                {icon}
              </Link>
            </Tip>
          ))}
        </span>
      </p>
      {/*
        版面 A（使用者 2026-11-28 先選 C 再改試 A）：加表頭、字放大，長條、升幅、名次各一欄；
        '25 → '26 與 Rank 置中。
      */}
      <div
        className={`${CHANGE_GRID} sticky top-14 z-20 -mx-4 h-8 bg-[var(--rank-head)] px-4 text-xs text-muted`}
        data-sticky-head
      >
        {/* 表頭懸停說明（使用者 2026-11-28）。 */}
        <span className="pl-1">Team</span>
        <span className="justify-self-center whitespace-nowrap">Region</span>
        <Tip
          label={`戰隊評分：${data.prevYear} 年（用去年的先發陣容）→ ${data.year} 年（今年的先發陣容）`}
          mode="float"
          className="justify-self-center"
        >
          <ScoreFromTo
            from={<>&apos;{String(data.prevYear).slice(2)}</>}
            to={<>&apos;{String(data.year).slice(2)}</>}
          />
        </Tip>
        <span />
        <Tip
          label="戰隊評分的變化（今年減去年），長條以變化最大的隊伍為滿"
          mode="float"
          className="justify-self-center"
        >
          <span>Change</span>
        </Tip>
        <Tip
          label="全球名次：去年 → 今年（全部有評分的隊伍）"
          mode="float"
          align="right"
          className="justify-self-center"
        >
          <span>Rank</span>
        </Tip>
      </div>
      <ul className="divide-y divide-border/50 border-t border-border/50">
        {withPrev.map((r) => {
          const d = r.score - r.prevScore!;
          const w = (Math.abs(d) / maxAbs) * 100;
          const rankMove = r.prevRank! - r.rank;
          return (
            <li
              key={r.teamId}
              data-search={`${r.code} ${r.name}`.toLowerCase()}
              className={`${CHANGE_GRID} h-12`}
            >
              <TeamCell row={r} />
              <LeagueMark row={r} />
              <ScoreFromTo from={r.prevScore!.toFixed(1)} to={r.score.toFixed(1)} />
              <span className="flex min-w-0 items-center">
                <span
                  className={`h-2 shrink-0 rounded-full ${d >= 0 ? "bg-gradient-to-r from-win/30 to-win/90" : "bg-gradient-to-r from-loss/30 to-loss/90"}`}
                  style={{ width: `${w}%` }}
                />
              </span>
              <span className="text-center">
                <Delta row={r} />
              </span>
              <Tip
                label={`名次 ${r.prevRank} → ${r.rank}（全部有評分的隊伍）`}
                mode="float"
                align="right"
                className="justify-self-center"
              >
                <span className="block text-center tabular-nums">
                  <span className="text-muted">{r.prevRank} →</span>{" "}
                  <span
                    // 有 Rank 表頭的欄不加「#」（使用者 2026-11-28）；沒有表頭的地方（賽區卡片等）才加。
                    className={`${
                      r.rank <= 3
                        ? `font-semibold ${topRankTone(r.rank)}`
                        : rankMove === 0
                          ? "text-foreground"
                          : midpointTone(rankMove, 0, 5)
                    }`}
                  >
                    {r.rank}
                  </span>
                </span>
              </Tip>
            </li>
          );
        })}
        {fresh.map((r) => (
          <li
            key={r.teamId}
            data-search={`${r.code} ${r.name}`.toLowerCase()}
            className={`${CHANGE_GRID} h-12`}
          >
            <TeamCell row={r} />
            <LeagueMark row={r} />
            <ScoreFromTo from={<Missing />} to={r.score.toFixed(1)} />
            <span />
            <span className="text-center">
              <Delta row={r} />
            </span>
            <span className={`text-center tabular-nums ${topRankTone(r.rank)}`}>{r.rank}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TeamRatingPanel({
  data,
  view,
  league,
  order = "rise",
  orderHref = () => "#",
}: {
  data: TeamRankings;
  view: TeamRatingView;
  /** 去年→今年的排序與切換網址。 */
  order?: ChangeOrder;
  orderHref?: (o: ChangeOrder) => string;
  /** 賽區篩選（GPR 賽區代號，例如 lck、cblol-brazil）；C 賽區分欄不受影響。 */
  league: string | null;
}) {
  const rows = league
    ? data.rows.filter((r) => r.league === league || league.startsWith(`${r.league}-`))
    : data.rows;
  if (view === "stack") return <StackView data={data} rows={rows} />;
  if (view === "league") return <LeagueView data={data} />;
  if (view === "scatter") return <ScatterView data={data} rows={rows} />;
  if (view === "change")
    return <ChangeView data={data} rows={rows} order={order} orderHref={orderHref} />;
  return <TableView data={data} rows={rows} />;
}
