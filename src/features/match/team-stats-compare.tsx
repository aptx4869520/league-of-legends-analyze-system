import Link from "next/link";
import { Scale } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { CompareRow, type CompareValue } from "@/features/compare/compare-row";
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
  return (
    <div>
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-sm">
        <Link href={`/teams/${team1.id}`} className="hover-glow flex min-w-0 items-center gap-2">
          <TeamMark team={team1} size={20} />
          <span className="truncate font-semibold">{team1.name}</span>
        </Link>
        <span className="flex items-center gap-2 text-xs text-muted">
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
        </span>
        <Link
          href={`/teams/${team2.id}`}
          className="hover-glow flex min-w-0 flex-row-reverse items-center gap-2"
        >
          <TeamMark team={team2} size={20} />
          <span className="truncate font-semibold">{team2.name}</span>
        </Link>
      </div>
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title} aria-label={g.sub}>
            <h3 className="mb-1 flex items-center gap-1.5 text-xs text-muted">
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
    </div>
  );
}
