import Link from "next/link";
import { Scale } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { CompareRow, type CompareValue } from "@/features/compare/compare-row";
import { TeamStatsViewSwitch } from "@/features/match/team-stats-view-switch";
import { leader } from "@/lib/esports/compare";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import type { TeamTableRow } from "@/lib/stats/entity-table";

const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);
const fixed = (v: number | null, d: number) => (v === null ? "–" : v.toFixed(d));
const signed = (v: number | null) =>
  v === null ? "–" : `${v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-US")}`;
const signedPct = (v: number | null) =>
  v === null ? "–" : `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;

interface Metric {
  label: string;
  hint: string;
  pick: (r: TeamTableRow) => CompareValue;
  /** 沒有好壞方向：不分領先方，只畫灰條。 */
  neutral?: boolean;
}

const v = (value: number | null, display: string): CompareValue => ({ value, display });

/** 欄位、用語與說明和隊伍 Pro Stats 表相同（entity-stats-tables.tsx），分四組。 */
const GROUPS: ReadonlyArray<{ title: string; sub: string; rows: Metric[] }> = [
  {
    title: "Overview",
    sub: "總覽",
    rows: [
      {
        label: "WR",
        hint: "單局勝率，後面是系列賽勝敗。",
        pick: (r) => ({
          value: r.winRate,
          display: pct(r.winRate),
          sub: `${r.seriesWins}-${r.series - r.seriesWins}`,
        }),
      },
      { label: "Games", hint: "局數。", pick: (r) => v(r.games, String(r.games)), neutral: true },
      {
        label: "Time",
        hint: "場均比賽時間（分鐘）。",
        pick: (r) => v(r.minutes, fixed(r.minutes, 1)),
        neutral: true,
      },
      {
        label: "Score",
        hint: "ATK×0.7＋DEF×0.3，場次少時往 50 收。",
        pick: (r) => v(r.score, r.score === null ? "–" : String(Math.round(r.score))),
      },
      {
        label: "ATK",
        hint: "攻擊值：每分鐘擊殺、DPM、GPM、GD@10、Mid GD、FT% 的平均百分位。",
        pick: (r) => v(r.attack, r.attack === null ? "–" : String(Math.round(r.attack))),
      },
      {
        label: "DEF",
        hint: "防禦值：每分鐘死亡（低較好）、FD%、DRG、HLD%、FBN%、VSPM 的平均百分位。",
        pick: (r) => v(r.defense, r.defense === null ? "–" : String(Math.round(r.defense))),
      },
    ],
  },
  {
    title: "Draft",
    sub: "選邊與 BP",
    rows: [
      {
        label: "FP%",
        hint: "先手率：BP 第一手是這隊的比例，只算有 BP 順序的局。",
        pick: (r) => v(r.firstPickRate, pct(r.firstPickRate)),
        neutral: true,
      },
      {
        label: "FP After L",
        hint: "輸掉上一局後，下一局拿先手的比例。來源沒有誰決定選邊或選序，這是實際結果。",
        pick: (r) =>
          r.firstPickAfterLoss === null
            ? v(null, "–")
            : {
                value: r.firstPickAfterLoss,
                display: pct(r.firstPickAfterLoss),
                sub: String(r.afterLossGames),
              },
        neutral: true,
      },
      {
        label: "Blue%",
        hint: "打藍方的比例。",
        pick: (r) => v(r.blueRate, pct(r.blueRate)),
        neutral: true,
      },
      {
        label: "B−R WR",
        hint: "藍方勝率減紅方勝率。",
        pick: (r) => v(r.sideDiff, signedPct(r.sideDiff)),
        neutral: true,
      },
      {
        label: "Pool",
        hint: "用過幾隻不同英雄。",
        pick: (r) => v(r.pool, String(r.pool)),
        neutral: true,
      },
    ],
  },
  {
    title: "Objectives",
    sub: "資源",
    rows: [
      { label: "FT%", hint: "首塔率。", pick: (r) => v(r.firstTower, pct(r.firstTower)) },
      {
        label: "2+ Grubs",
        hint: "拿到 2 隻以上巢蟲的比例。",
        pick: (r) => v(r.grubs2, pct(r.grubs2)),
      },
      { label: "FD%", hint: "首龍率。", pick: (r) => v(r.firstDragon, pct(r.firstDragon)) },
      { label: "HLD%", hint: "拿到預示者的比例。", pick: (r) => v(r.herald, pct(r.herald)) },
      { label: "DRG", hint: "場均小龍。", pick: (r) => v(r.dragons, fixed(r.dragons, 1)) },
      { label: "FBN%", hint: "首巴龍率。", pick: (r) => v(r.firstBaron, pct(r.firstBaron)) },
    ],
  },
  {
    title: "Economy",
    sub: "經濟與團戰",
    rows: [
      { label: "GD@10", hint: "10 分鐘金差的場均。", pick: (r) => v(r.gd10, signed(r.gd10)) },
      {
        label: "Mid GD",
        hint: "中期金差：@25 金差減 @10 金差的場均。",
        pick: (r) => v(r.midGold, signed(r.midGold)),
      },
      { label: "GPM", hint: "全隊每分鐘金錢。", pick: (r) => v(r.gpm, fixed(r.gpm, 0)) },
      { label: "DPM", hint: "全隊每分鐘對英雄傷害。", pick: (r) => v(r.dpm, fixed(r.dpm, 0)) },
      { label: "KD", hint: "擊殺 ÷ 死亡。", pick: (r) => v(r.kd, fixed(r.kd, 2)) },
      { label: "VSPM", hint: "全隊每分鐘視野分。", pick: (r) => v(r.vspm, fixed(r.vspm, 1)) },
    ],
  },
];

/**
 * 兩隊的 Pro Stats 對比（使用者 2026-11-10：放在近期戰績下方）：
 * 同年份、本場之前的所有賽事，欄位和隊伍數據表相同；鏡像列沿用比對頁的 CompareRow。
 */
export function TeamStatsCompare({
  team1,
  team2,
  row1,
  row2,
  scopeLabel,
  compareHref,
}: {
  team1: Team;
  team2: Team;
  row1: TeamTableRow;
  row2: TeamTableRow;
  scopeLabel: string;
  compareHref: string;
}) {
  const teamLink = (team: Team, mirrored: boolean) => (
    <Link
      href={`/teams/${team.id}`}
      className={`hover-glow flex min-w-0 items-center gap-2 ${mirrored ? "flex-row-reverse" : ""}`}
    >
      <TeamMark team={team} size={20} />
      <span className="truncate font-semibold">{team.name}</span>
    </Link>
  );
  return (
    <TeamStatsViewSwitch
      scope={
        <>
          {scopeLabel}
          <Tip label="完整比對" mode="float">
            <Link
              href={compareHref}
              aria-label="Compare teams"
              className="hover-glow flex rounded-full p-1"
            >
              <Scale size={14} aria-hidden="true" />
            </Link>
          </Tip>
        </>
      }
      left={teamLink(team1, false)}
      right={teamLink(team2, true)}
      mirror={
        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2">
          {GROUPS.map((g) => (
            <section key={g.title} aria-label={g.sub}>
              <h3 className="mb-3 flex items-center gap-1.5 text-xs text-muted">
                <span className="tracking-[0.12em] uppercase">{g.title}</span>
                <span className="section-sub">{g.sub}</span>
                <span
                  aria-hidden="true"
                  className="ml-1.5 h-px flex-1 bg-linear-to-r from-foreground/25 to-transparent"
                />
              </h3>
              <ul>
                {g.rows.map((m) => (
                  <CompareRow
                    key={m.label}
                    label={m.label}
                    hint={m.hint}
                    a={m.pick(row1)}
                    b={m.pick(row2)}
                    neutral={m.neutral}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      }
      table={<StatsTable teams={[team1, team2]} rows={[row1, row2]} />}
    />
  );
}

/**
 * 表格檢視（ADR-331）：每隊一列，欄位與分組和鏡像檢視相同，數字直接上下並排比較。
 * 有好壞方向的欄位領先方白色加粗、另一方轉灰（UI_DESIGN 第 16、40 條）；沒有方向的欄位兩邊都一般白。
 */
function StatsTable({
  teams,
  rows,
}: {
  teams: readonly [Team, Team];
  rows: readonly [TeamTableRow, TeamTableRow];
}) {
  // 每組第一欄左側加細線，讓分組在表格裡也看得出來。
  const sep = (first: boolean) => (first ? "border-l border-border/50" : "");
  const cell = (m: Metric, i: 0 | 1, first: boolean) => {
    const [a, b] = [m.pick(rows[0]), m.pick(rows[1])];
    const lead = m.neutral ? null : leader(a.value, b.value);
    const mine = i === 0 ? a : b;
    const tone =
      lead === null
        ? "text-foreground/85"
        : lead === (i === 0 ? "a" : "b")
          ? "font-semibold text-foreground"
          : "text-muted";
    return (
      <td key={m.label} className={`text-center tabular-nums ${sep(first)}`}>
        <span className="flex flex-col items-center gap-1 leading-none">
          <span className={tone}>{mine.display}</span>
          {mine.sub && <span className="text-[11px] text-muted">{mine.sub}</span>}
        </span>
      </td>
    );
  };
  // 分兩張表上下排（Overview＋Draft、Objectives＋Economy），一張塞得下、不必橫向捲動。
  const halves = [GROUPS.slice(0, 2), GROUPS.slice(2)];
  return (
    <div className="space-y-6">
      {halves.map((groups) => (
        <div key={groups[0].title} className="overflow-x-auto">
          <table className="data-table w-full min-w-[40rem] table-fixed text-sm whitespace-nowrap">
            <colgroup>
              <col className="w-24" />
            </colgroup>
            <thead>
              {/* 分組標題不套表頭色帶（只有欄名那列有），後接淡出細線，與區塊小標一致。 */}
              <tr>
                <th className="!bg-transparent !p-0" />
                {groups.map((g, gi) => (
                  <th
                    key={g.title}
                    colSpan={g.rows.length}
                    className={`!bg-transparent !px-2 !pt-0 !pb-2 text-left text-xs text-muted ${gi > 0 ? "!pl-4" : ""}`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="tracking-[0.12em] uppercase">{g.title}</span>
                      <span className="section-sub">{g.sub}</span>
                      <span
                        aria-hidden="true"
                        className="ml-1.5 h-px flex-1 bg-linear-to-r from-foreground/25 to-transparent"
                      />
                    </span>
                  </th>
                ))}
              </tr>
              <tr>
                <th />
                {groups.flatMap((g) =>
                  g.rows.map((m, mi) => (
                    <th key={m.label} className={`text-center ${sep(mi === 0 && g !== groups[0])}`}>
                      <Tip label={m.hint} mode="float">
                        <span>{m.label}</span>
                      </Tip>
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody>
              {teams.map((team, i) => (
                <tr key={team.id}>
                  <th scope="row" className="text-left font-semibold">
                    <Link href={`/teams/${team.id}`} className="hover-glow flex items-center gap-2">
                      <TeamMark team={team} size={20} />
                      <span>{team.code}</span>
                    </Link>
                  </th>
                  {groups.flatMap((g) =>
                    g.rows.map((m, mi) => cell(m, i as 0 | 1, mi === 0 && g !== groups[0])),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
