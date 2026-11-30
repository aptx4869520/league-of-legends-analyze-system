import Link from "next/link";
import { GameImage } from "@/features/catalog/game-image";
import { ChampionHover } from "@/features/catalog/champion-icon";
import {
  ChartLine,
  History,
  PATCH_VERDICT_ICONS,
  ScrollText,
  Swords,
  type LucideIcon,
  Timer,
  Award,
  Scale,
} from "@/features/common/icons";
import { Tip, InfoTip } from "@/features/common/tip";
import { BarRow, RateValue, SideRateBar, gamesLabel } from "@/features/common/viz";
import { MedalTrophy } from "@/features/schedule/placement";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { PATCH_VERDICTS, type PatchVerdict } from "@/lib/catalog/patch-tone";
import { formatKda } from "@/lib/stats/kda";
import type { PlayerInsights, PlayerProfile } from "@/server/services/esports/team-service";
import { Missing } from "@/features/common/missing";

/** 常用英雄的近期官方改動（選手頁計算後傳入）。 */
export interface ChampionPatchLine {
  slug: string;
  name: string;
  image: string | null;
  games: number;
  /** 最近一次改動；近 12 版沒有改動時為 null。 */
  latest: { version: string; verdict: PatchVerdict } | null;
}

const VERDICT_TONE: Record<PatchVerdict, string> = {
  buff: "text-win",
  nerf: "text-loss",
  adjust: "text-kw-gold",
  rework: "text-accent",
};

const kdaNum = (k: number | "perfect" | null) =>
  k === "perfect" ? Number.POSITIVE_INFINITY : (k ?? null);

function Section({
  id,
  label,
  icon: Icon,
  sub,
  note,
  stretch = false,
  trailing,
  children,
}: {
  /** 標題列尾端的補充（例如 Honors 旁的成就分數）。 */
  trailing?: React.ReactNode;
  id: string;
  label: string;
  /** 淡色中文副標。 */
  sub?: string;
  icon: LucideIcon;
  note?: string;
  /** 撐滿並排那一列的高度（比賽型態與勝敗對比底部齊平，使用者 2026-11-23）。 */
  stretch?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={`motion-rise min-w-0 ${stretch ? "flex flex-col" : ""}`}
    >
      <h2
        id={id}
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        <Icon size={14} aria-hidden="true" />
        {label}
        {sub && <span className="section-sub">{sub}</span>}
        {note && <InfoTip label={note} />}
        {trailing}
      </h2>
      <div className={`overflow-hidden rounded-sm bg-surface ${stretch ? "flex-1" : ""}`}>
        {children}
      </div>
    </section>
  );
}

const Empty = ({ text }: { text: string }) => (
  <p className="px-4 py-4 text-sm text-muted">{text}</p>
);

/**
 * 選手頁總覽下方的分析（使用者 2026-11-05「都做」）：生涯榮譽、隊伍生涯、對位紀錄、對戰隊伍、
 * 年度趨勢、比賽型態、常用英雄的近期改版。榮譽、生涯、趨勢為歷年；其他跟著上方的年份／賽事分段。
 */
/** POM 次數：歷年合計與各年、各賽事的明細（新到舊）。 */
export interface PomSummary {
  total: number;
  years: Array<{ year: string; count: number; events: Array<{ code: string; count: number }> }>;
}

export function PlayerInsightsView({
  insights,
  champions,
  scopeLabel,
  only,
  winLoss,
  overall,
  medians,
  pom,
}: {
  /** POM 次數（歷年；Honors 區塊顯示）。 */
  pom?: PomSummary | null;
  insights: PlayerInsights;
  champions: ChampionPatchLine[];
  /** 目前範圍的名稱（例如「2026」「LCK Cup」），標在跟著範圍的區塊旁。 */
  scopeLabel: string;
  /** 總覽只放表現、出賽歷程只放經歷（ADR-509）；不傳就全部列出。 */
  only?: "performance" | "history";
  /** 總覽的勝敗場對比（英雄改版移到右欄後補在比賽型態旁）。 */
  winLoss?: PlayerProfile["winLoss"];
  /** 同位置中位數（原始值，依排名鍵）；勝敗對比的比例條上標記。 */
  medians?: Record<string, number>;
  /** 此範圍全部局數的平均（勝敗對比線條說明的 AVG）。 */
  overall?: PlayerProfile["winLoss"]["win"];
}) {
  if (only === "performance")
    return (
      <div className="mt-6 space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <Lanes lanes={insights.lanes} scopeLabel={scopeLabel} />
          <VsTeams rows={insights.vsTeams} scopeLabel={scopeLabel} />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Style style={insights.style} scopeLabel={scopeLabel} />
          {winLoss ? (
            <WinLoss
              split={winLoss}
              overall={overall ?? winLoss.win}
              scopeLabel={scopeLabel}
              medians={medians ?? {}}
            />
          ) : (
            <ChampionPatches rows={champions} />
          )}
        </div>
      </div>
    );
  if (only === "history")
    return (
      <div className="mt-6 space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <Honors honors={insights.honors} pom={pom} />
          <Timeline stints={insights.timeline} />
        </div>
        <Trend trend={insights.trend} />
      </div>
    );
  return (
    <div className="mt-6 space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Honors honors={insights.honors} pom={pom} />
        <Timeline stints={insights.timeline} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Lanes lanes={insights.lanes} scopeLabel={scopeLabel} />
        <VsTeams rows={insights.vsTeams} scopeLabel={scopeLabel} />
      </div>
      <Trend trend={insights.trend} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Style style={insights.style} scopeLabel={scopeLabel} />
        <ChampionPatches rows={champions} />
      </div>
    </div>
  );
}

function Honors({
  honors,
  pom,
}: {
  honors: PlayerInsights["honors"];
  /** POM（單場最佳選手）次數；沒有資料時不顯示這一列。 */
  pom?: PomSummary | null;
}) {
  // 只讓第一名變金色（使用者 2026-11-24）：冠軍次數最多的賽事、POM 最多的年份；同數並列都標。
  const titles = (list: PlayerInsights["honors"]) =>
    list.find((h) => h.place === 1)?.items.length ?? 0;
  const byCompetition = new Map<string, PlayerInsights["honors"]>();
  for (const h of honors)
    byCompetition.set(h.competition.id, [...(byCompetition.get(h.competition.id) ?? []), h]);
  const mostTitles = Math.max(0, ...[...byCompetition.values()].map(titles));
  const bestPomYear = Math.max(0, ...(pom?.years.map((y) => y.count) ?? []));
  return (
    <Section
      id="career-honors-heading"
      label="Honors"
      sub="生涯榮譽"
      icon={Award}
      note="Leaguepedia 賽事最終名次（npm run import:results），只算本人在該賽事有上場的；歷年合計。"
    >
      {pom && pom.total > 0 && (
        // POM：每場系列賽一位（Leaguepedia），2025 年起各賽區較完整，更早的年份多半只有部分賽事。
        // 排法比照下面的獎盃列（使用者 2026-11-24：原本年份換行、Total 擠在右邊很怪）：
        // 左邊圖示對齊賽事 Logo，接著總次數（同獎盃的 ×N），各年份改成一排淡色小字。
        <div className="flex items-center gap-3 border-b border-border/60 px-4 py-2.5 text-sm">
          <Tip label="POM：Player of the Match，單場最佳選手" mode="float">
            <span className="flex size-[22px] items-center justify-center">
              <Award size={18} aria-hidden="true" className="text-warn" />
            </span>
          </Tip>
          <span className="inline-flex shrink-0 items-baseline gap-1 tabular-nums">
            <span className="text-xs text-muted">POM</span>
            <span className="font-semibold">×{pom.total}</span>
          </span>
          <span className="ml-auto flex min-w-0 flex-wrap justify-end gap-x-2.5 gap-y-0.5 text-xs text-muted tabular-nums">
            {pom.years.map((y) => (
              <Tip
                key={y.year}
                label={`${y.year}：${y.events.map((e) => `${e.code} ${e.count}`).join("、")}`}
                mode="float"
              >
                <span className="whitespace-nowrap">
                  &apos;{y.year.slice(2)}{" "}
                  <span className={y.count === bestPomYear ? "text-accent" : "text-foreground/85"}>
                    ×{y.count}
                  </span>
                </span>
              </Tip>
            ))}
          </span>
        </div>
      )}
      {honors.length === 0 ? (
        <Empty text="尚無冠亞季軍紀錄（或名次資料尚未匯入）。" />
      ) : (
        <ul className="divide-y divide-border/60 text-sm">
          {[...byCompetition.values()].map((list) => (
            <li key={list[0].competition.id} className="flex items-center gap-3 px-4 py-2.5">
              <Tip label={list[0].competition.code} mode="float">
                <CompetitionMark competition={list[0].competition} size={22} />
              </Tip>
              <span className="flex flex-wrap gap-x-4 gap-y-1">
                {list.map((h) => (
                  <Tip
                    key={h.place}
                    label={h.items.map((i) => `${i.label}（${i.team.code}）`).join("、")}
                    mode="float"
                  >
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <MedalTrophy place={h.place} competitionId={list[0].competition.id} />
                      <span
                        className={`font-semibold ${h.place === 1 && mostTitles > 0 && h.items.length === mostTitles ? "text-accent" : ""}`}
                      >
                        ×{h.items.length}
                      </span>
                    </span>
                  </Tip>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Timeline({ stints }: { stints: PlayerInsights["timeline"] }) {
  return (
    <Section
      id="career-teams-heading"
      label="Team History"
      sub="隊伍生涯"
      icon={History}
      note="依出賽紀錄整理；歷年合計。本機比賽資料從 2015 年開始，2015 年前的隊伍與場數來自 Leaguepedia（沒有勝負紀錄，不算進勝率）。"
    >
      {stints.length === 0 ? (
        <Empty text="尚無出賽紀錄。" />
      ) : (
        <ol className="divide-y divide-border/60 text-sm">
          {stints.map((s) => (
            <li key={`${s.teamId}-${s.from}`} className="flex items-center gap-3 px-4 py-2.5">
              <TeamMark team={s.team} size={26} />
              <span className="min-w-0 flex-1">
                {s.team ? (
                  <Link href={`/teams/${s.team.id}`} className="font-medium hover:text-warn">
                    {s.team.name}
                  </Link>
                ) : (
                  <span className={s.teamName ? "font-medium" : "text-muted"}>
                    {s.teamName ?? "未知隊伍"}
                  </span>
                )}
                <span className="block text-xs text-muted tabular-nums">
                  {s.from.slice(0, 4)}
                  {s.to.slice(0, 4) !== s.from.slice(0, 4) && `–${s.to.slice(0, 4)}`}
                </span>
              </span>
              {s.earlyGames ? (
                <Tip
                  label={
                    s.games > 0
                      ? `其中 ${s.earlyGames} 場在 2015 年前（Leaguepedia，沒有勝負紀錄，勝率只算 2015 年起的 ${s.games} 場）`
                      : "2015 年前的一級賽事場數（Leaguepedia，沒有勝負紀錄）"
                  }
                  mode="float"
                >
                  <span className="text-xs text-muted tabular-nums">
                    {gamesLabel(s.games + s.earlyGames)}
                  </span>
                </Tip>
              ) : (
                <span className="text-xs text-muted tabular-nums">{gamesLabel(s.games)}</span>
              )}
              <span className="w-14 text-right">
                {s.games > 0 ? (
                  <RateValue rate={s.rate} games={s.games} />
                ) : (
                  <Missing className="text-xs" />
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

function Lanes({ lanes, scopeLabel }: { lanes: PlayerInsights["lanes"]; scopeLabel: string }) {
  return (
    <Section
      id="lane-matchups-heading"
      label="Lane Matchups"
      sub="對位紀錄"
      icon={Swords}
      note={`${scopeLabel}：同一局同位置的對手，依交手局數排序。KDA 與分均傷害（DPM）左為本人、右為對手，較好的一方白色加粗。`}
    >
      {lanes.length === 0 ? (
        <Empty text="此範圍沒有對位資料。" />
      ) : (
        <ul className="divide-y divide-border/60 text-sm">
          {lanes.map((m) => {
            const myK = kdaNum(m.mine.kda);
            const theirK = kdaNum(m.theirs.kda);
            const better = (a: number | null, b: number | null) =>
              a !== null && b !== null && a > b ? "font-semibold text-foreground" : "text-muted";
            return (
              <li key={m.playerId} className="flex items-center gap-3 px-4 py-2.5">
                <TeamMark team={m.team} size={20} />
                <Link
                  href={`/players/${m.playerId}`}
                  className="min-w-0 flex-1 truncate font-medium hover:text-warn"
                >
                  {m.handle}
                </Link>
                <Tip label={`${m.games} 局 ${m.wins} 勝`} mode="float" align="right">
                  <RateValue rate={m.rate} games={m.games} className="w-12 text-right" />
                </Tip>
                <Tip label="KDA：本人 vs 對手" mode="float" align="right">
                  <span className="w-20 text-right text-xs tabular-nums">
                    <span className={better(myK, theirK)}>{formatKda(m.mine.kda, 1)}</span>
                    <span className="text-muted/60"> / </span>
                    <span className={better(theirK, myK)}>{formatKda(m.theirs.kda, 1)}</span>
                  </span>
                </Tip>
                <Tip label="分均傷害：本人 vs 對手" mode="float" align="right">
                  <span className="w-20 text-right text-xs tabular-nums">
                    <span className={better(m.mine.dpm, m.theirs.dpm)}>
                      {m.mine.dpm === null ? <Missing inline /> : Math.round(m.mine.dpm)}
                    </span>
                    <span className="text-muted/60"> / </span>
                    <span className={better(m.theirs.dpm, m.mine.dpm)}>
                      {m.theirs.dpm === null ? <Missing inline /> : Math.round(m.theirs.dpm)}
                    </span>
                  </span>
                </Tip>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function VsTeams({ rows, scopeLabel }: { rows: PlayerInsights["vsTeams"]; scopeLabel: string }) {
  const max = Math.max(1, ...rows.map((r) => r.games));
  return (
    <Section
      id="vs-teams-heading"
      label="Head-to-Head"
      sub="對戰隊伍"
      icon={Swords}
      note={`${scopeLabel}：最常交手的 5 隊，底色長度＝交手局數。`}
    >
      {rows.length === 0 ? (
        <Empty text="此範圍沒有對戰資料。" />
      ) : (
        <ul className="bar-list text-sm">
          {rows.map((r) => (
            <li key={r.teamId}>
              <BarRow ratio={r.games / max} className="flex items-center gap-3 px-4 py-2.5">
                <TeamMark team={r.team} size={20} />
                {r.team ? (
                  <Link
                    href={`/teams/${r.team.id}`}
                    className="min-w-0 flex-1 truncate font-medium hover:text-warn"
                  >
                    {r.team.name}
                  </Link>
                ) : (
                  <span className="min-w-0 flex-1 text-muted">未知隊伍</span>
                )}
                <span className="text-xs text-muted tabular-nums">
                  {r.wins}W–{r.games - r.wins}L
                </span>
                <RateValue rate={r.rate} games={r.games} className="w-12 text-right" />
                <span className="w-16 text-right text-xs text-muted tabular-nums">
                  {formatKda(r.kda, 1)} KDA
                </span>
              </BarRow>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Trend({ trend }: { trend: PlayerInsights["trend"] }) {
  return (
    <Section
      id="trend-heading"
      label="Year by Year"
      sub="年度趨勢"
      icon={ChartLine}
      note="長條：勝率。數字：KDA。分均傷害、補刀在長條懸停時顯示。樣本不足 10 局的年份勝率為灰色。"
    >
      {trend.length === 0 ? (
        <Empty text="尚無出賽紀錄。" />
      ) : (
        <div className="overflow-x-auto px-4 py-4">
          <ol className="flex min-w-max items-end gap-2">
            {trend.map((t) => (
              <li key={t.year} className="flex w-14 flex-col items-center gap-1 text-xs">
                <RateValue rate={t.rate} games={t.games} className="tabular-nums" />
                <Tip
                  label={`${t.year}：${t.games} 局、KDA ${formatKda(t.kda, 2)}、分均傷害 ${t.dpm === null ? "–" : Math.round(t.dpm)}、分均補刀 ${t.cspm === null ? "–" : t.cspm.toFixed(1)}`}
                  mode="float"
                >
                  {/* 長條改中性色（使用者 2026-11-05：紅綠留給上方的勝率數字，圖形少用顏色）；樣本不足時更淡。 */}
                  <span className="flex h-24 w-8 items-end rounded bg-surface-raised">
                    <span
                      className={`bar-column motion-grow-y block w-full rounded ${
                        t.rate === null || t.games < 10 ? "opacity-40" : ""
                      }`}
                      style={{ height: `${Math.max(4, (t.rate ?? 0) * 100)}%` }}
                    />
                  </span>
                </Tip>
                <span className="font-semibold tabular-nums">{formatKda(t.kda, 1)}</span>
                <span className="text-muted tabular-nums">{t.year}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Section>
  );
}

/**
 * 勝場與敗場的對比（使用者 2026-11-23，ADR-509）：同一範圍內贏的局與輸的局各自的 KDA 與分均，
 * 左右鏡像（勝在左、敗在右，比例條由中線往外長）；較好的一側數字白色加粗。看出這位選手贏球時靠什麼、輸球時掉在哪。
 * 比例條上的細刻度是同位置中位數（整年範圍才有排名資料），數字懸停有完整說明。
 */
function WinLoss({
  split,
  overall,
  scopeLabel,
  medians,
}: {
  split: PlayerProfile["winLoss"];
  /** 此範圍全部局數的平均（線條懸停說明的 AVG）。 */
  overall: PlayerProfile["winLoss"]["win"];
  scopeLabel: string;
  medians: Record<string, number>;
}) {
  type Side = PlayerProfile["winLoss"]["win"];
  const kda = (s: Side) => (s.kda.ratio === "perfect" ? null : s.kda.ratio);
  const signed1 = (v: number) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1));
  const rows: Array<{
    key: string;
    label: string;
    hint: string;
    pick: (s: Side) => number | null;
    fmt: (v: number) => string;
  }> = [
    {
      key: "kda",
      label: "KDA",
      hint: "KDA（擊殺＋助攻）÷ 死亡",
      pick: kda,
      fmt: (v) => v.toFixed(2),
    },
    {
      key: "dpm",
      label: "DPM",
      hint: "分均傷害",
      pick: (s) => s.averages.damagePerMin.value,
      fmt: (v) => `${Math.round(v)}`,
    },
    {
      key: "gpm",
      label: "GPM",
      hint: "分均經濟",
      pick: (s) => s.averages.goldPerMin.value,
      fmt: (v) => `${Math.round(v)}`,
    },
    {
      key: "csm",
      label: "CS/M",
      hint: "分均補刀",
      pick: (s) => s.averages.csPerMin.value,
      fmt: (v) => v.toFixed(1),
    },
    {
      key: "vspm",
      label: "VSPM",
      hint: "分均視野分數",
      pick: (s) => s.averages.visionPerMin.value,
      fmt: (v) => v.toFixed(2),
    },
    {
      key: "gd10",
      label: "GD@10",
      hint: "10 分鐘與對位的經濟差",
      pick: (s) => s.averages.goldDiff10.value,
      fmt: signedInt,
    },
    {
      key: "gd15",
      label: "GD@15",
      hint: "15 分鐘與對位的經濟差",
      pick: (s) => s.averages.goldDiff15.value,
      fmt: signedInt,
    },
    {
      key: "csd15",
      label: "CSD@15",
      hint: "15 分鐘與對位的補刀差",
      pick: (s) => s.averages.csDiff15.value,
      fmt: signed1,
    },
  ];
  const shown = rows.filter((r) => r.pick(split.win) !== null || r.pick(split.loss) !== null);
  // 線條懸停說明（使用者 2026-11-23）：數字、同位置中位數、此範圍平均與說明，各一行。
  const lineTip = (
    side: "勝場" | "敗場",
    games: number,
    r: (typeof rows)[number],
    v: number | null,
  ) => {
    const med = medians[r.key];
    const avg = r.pick(overall);
    return [
      `${side}：${v === null ? "–" : r.fmt(v)}（${games} 局）`,
      med === undefined ? null : `中位數：${r.fmt(med)}（同位置）`,
      avg === null ? null : `AVG：${r.fmt(avg)}（全部 ${overall.games} 局）`,
      `說明：${r.hint}`,
    ]
      .filter(Boolean)
      .join("；");
  };
  const valueTip = (side: "勝場" | "敗場", games: number, r: (typeof rows)[number], v: number) => {
    const med = medians[r.key];
    return `${side}（${games} 局）平均 ${r.hint} ${r.fmt(v)}${med === undefined ? "" : `；同位置中位數 ${r.fmt(med)}，${v >= med ? "高於" : "低於"}中位數`}`;
  };
  return (
    <Section
      id="win-loss-heading"
      stretch
      label="Wins vs Losses"
      sub="勝敗對比"
      icon={Scale}
      note={`${scopeLabel}：贏的局與輸的局各自的平均。比例條長度為數值的絕對值相對大小（外側端點＝最大），條上方的小箭頭是同位置中位數（整年範圍才有），較好的一側數字加粗。`}
    >
      {split.win.games === 0 || split.loss.games === 0 ? (
        <Empty text="需要同時有勝場與敗場才能比較。" />
      ) : (
        <div className="px-4 py-3 text-sm">
          <p className="mb-1 grid grid-cols-[1fr_4.5rem_1fr] text-xs">
            <Tip label={`此範圍贏的 ${split.win.games} 局`} mode="float">
              <span className="text-win">
                Wins{" "}
                <span className="text-muted tabular-nums">· {gamesLabel(split.win.games)}</span>
              </span>
            </Tip>
            <span />
            <Tip
              label={`此範圍輸的 ${split.loss.games} 局`}
              mode="float"
              align="right"
              className="justify-self-end"
            >
              <span className="text-loss">
                <span className="text-muted tabular-nums">{gamesLabel(split.loss.games)} · </span>
                Losses
              </span>
            </Tip>
          </p>
          <ul>
            {shown.map((r) => {
              const w = r.pick(split.win);
              const l = r.pick(split.loss);
              const med = medians[r.key];
              const max = Math.max(Math.abs(w ?? 0), Math.abs(l ?? 0), Math.abs(med ?? 0)) || 1;
              const medAt = med === undefined ? null : (Math.abs(med) / max) * 100;
              const better = w !== null && l !== null ? (w > l ? "w" : w < l ? "l" : null) : null;
              // 使用者 2026-11-24 選 B：中位數改成條上方懸空的小箭頭（不畫刻度線），
              // 外側端點是紡錘形（同 Averages 區間條、Rating），條改 3px 細條。
              const tick = (side: "left" | "right") => (
                <>
                  {medAt !== null && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-3 translate-x-1/2 text-[9px] leading-none text-foreground/65"
                      style={
                        side === "left"
                          ? { right: `${medAt}%` }
                          : { left: `${medAt}%`, transform: "translateX(-50%)" }
                      }
                    >
                      ▾
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 block h-2.5 w-[2px] -translate-y-1/2 bg-foreground/45 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]"
                    style={
                      side === "left"
                        ? { left: 0, transform: "translate(-50%, -50%)" }
                        : { right: 0, transform: "translate(50%, -50%)" }
                    }
                  />
                </>
              );
              return (
                <li
                  key={r.key}
                  className="mark-row grid grid-cols-[1fr_4.5rem_1fr] items-center gap-2 py-1"
                >
                  <span className="flex items-center gap-2">
                    {w === null ? (
                      <Missing className="w-12" />
                    ) : (
                      <Tip label={valueTip("勝場", split.win.games, r, w)} mode="float">
                        <span
                          className={`w-12 tabular-nums ${better === "w" ? "font-semibold text-foreground" : "text-muted"}`}
                        >
                          {r.fmt(w)}
                        </span>
                      </Tip>
                    )}
                    <Tip
                      label={lineTip("勝場", split.win.games, r, w)}
                      mode="float"
                      className="flex-1 py-1.5 [&>span:first-child]:w-full"
                    >
                      <span
                        className="mark-track relative flex h-[3px] w-full justify-end rounded-l-full bg-foreground/10"
                        style={{ "--mark-color": "var(--win)" } as React.CSSProperties}
                      >
                        <span className="mark-glow-layer flex w-full justify-end">
                          <span
                            className="motion-grow-x fade-win [--fade-dir:to_left] h-full rounded-l-full"
                            style={{
                              width: `${(Math.abs(w ?? 0) / max) * 100}%`,
                              transformOrigin: "right",
                            }}
                          />
                        </span>
                        {tick("left")}
                      </span>
                    </Tip>
                  </span>
                  <Tip
                    label={`${r.hint}${med === undefined ? "" : `；同位置中位數 ${r.fmt(med)}`}`}
                    mode="float"
                    className="justify-self-center"
                  >
                    <span className="text-xs text-muted">{r.label}</span>
                  </Tip>
                  <span className="flex items-center gap-2">
                    <Tip
                      label={lineTip("敗場", split.loss.games, r, l)}
                      mode="float"
                      align="right"
                      className="flex-1 py-1.5 [&>span:first-child]:w-full"
                    >
                      <span
                        className="mark-track relative flex h-[3px] w-full rounded-r-full bg-foreground/10"
                        style={{ "--mark-color": "var(--loss)" } as React.CSSProperties}
                      >
                        <span className="mark-glow-layer flex w-full">
                          <span
                            className="motion-grow-x fade-loss h-full rounded-r-full"
                            style={{ width: `${(Math.abs(l ?? 0) / max) * 100}%` }}
                          />
                        </span>
                        {tick("right")}
                      </span>
                    </Tip>
                    {l === null ? (
                      <Missing className="w-12" />
                    ) : (
                      <Tip
                        label={valueTip("敗場", split.loss.games, r, l)}
                        mode="float"
                        align="right"
                      >
                        <span
                          className={`w-12 text-right tabular-nums ${better === "l" ? "font-semibold text-foreground" : "text-muted"}`}
                        >
                          {r.fmt(l)}
                        </span>
                      </Tip>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Section>
  );
}

const signedInt = (v: number) => (v > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`);

const sideTip = (name: string, r: { games: number; wins: number; rate: number | null }) =>
  `${name} ${r.games} 局：勝 ${r.wins} 敗 ${r.games - r.wins}${r.rate === null ? "" : `，勝率 ${(r.rate * 100).toFixed(1)}%`}`;

function Style({ style, scopeLabel }: { style: PlayerInsights["style"]; scopeLabel: string }) {
  const maxGames = Math.max(1, ...style.lengths.map((l) => l.games));
  return (
    <Section
      id="match-style-heading"
      stretch
      label="Sides & Duration"
      sub="比賽型態"
      icon={Timer}
      note={`${scopeLabel}：藍紅方勝率、比賽時長分布（長條＝局數，數字＝勝率）、Deciders 決勝局（BO3 第 3 局、BO5 第 5 局）。`}
    >
      {/* 撐滿卡片高度、三段平均分布（與旁邊的勝敗對比底部齊平）；數字都有懸停說明（使用者 2026-11-23）。 */}
      <div className="flex h-full flex-col justify-between gap-4 px-4 py-4 text-sm">
        <div className="mark-row">
          <p className="mb-1.5 flex justify-between text-xs tabular-nums">
            <Tip label={sideTip("藍方", style.blue)} mode="float">
              <span>
                <span className="text-blue-side">Blue</span>{" "}
                <RateValue rate={style.blue.rate} games={style.blue.games} />
                <span className="whitespace-nowrap text-muted">
                  {" "}
                  · {gamesLabel(style.blue.games)}
                </span>
              </span>
            </Tip>
            <Tip label={sideTip("紅方", style.red)} mode="float" align="right">
              <span>
                <span className="whitespace-nowrap text-muted">
                  {gamesLabel(style.red.games)} ·{" "}
                </span>
                <RateValue rate={style.red.rate} games={style.red.games} />{" "}
                <span className="text-red-side">Red</span>
              </span>
            </Tip>
          </p>
          <SideRateBar blue={style.blue.rate} red={style.red.rate} />
        </div>
        <div>
          <p className="mb-1.5 flex justify-between text-xs text-muted">
            <span>Game Duration</span>
            <Tip
              label={`平均每局 ${style.avgMinutes.value === null ? "–" : style.avgMinutes.value.toFixed(1)} 分鐘（${style.avgMinutes.games} 局有完整起訖時間）`}
              mode="float"
              align="right"
            >
              <span className="tabular-nums">
                Avg{" "}
                {style.avgMinutes.value === null ? (
                  <Missing inline />
                ) : (
                  style.avgMinutes.value.toFixed(1)
                )}{" "}
                min
              </span>
            </Tip>
          </p>
          <ul className="space-y-1">
            {style.lengths.map((l) => (
              <li key={l.label} className="mark-row flex items-center gap-2 text-xs">
                <span className="w-12 text-muted tabular-nums">{l.label}</span>
                <span className="mark-track flex h-1.5 flex-1 rounded-full bg-surface-raised">
                  <span className="mark-glow-layer flex w-full">
                    <span
                      className="bar-grad block h-full rounded-full bg-foreground/40"
                      style={{ width: `${(l.games / maxGames) * 100}%` }}
                    />
                  </span>
                </span>
                <Tip
                  label={`${l.label} 分鐘：${l.games} 局${l.rate === null ? "" : `，勝 ${Math.round(l.rate * l.games)} 敗 ${l.games - Math.round(l.rate * l.games)}，勝率 ${(l.rate * 100).toFixed(1)}%`}`}
                  mode="float"
                  align="right"
                >
                  <span className="flex items-center gap-2">
                    <span className="w-8 text-right text-muted tabular-nums">{l.games}</span>
                    <RateValue
                      rate={l.rate}
                      games={l.games}
                      className="w-12 text-right tabular-nums"
                    />
                  </span>
                </Tip>
              </li>
            ))}
          </ul>
        </div>
        <p className="flex items-center justify-between text-xs">
          <span className="text-muted">Deciders</span>
          <Tip
            label={`決勝局（BO3 第 3 局、BO5 第 5 局）${style.decisive.games} 局：勝 ${style.decisive.wins} 敗 ${style.decisive.games - style.decisive.wins}`}
            mode="float"
            align="right"
          >
            <span className="tabular-nums">
              <span className="text-muted">
                {style.decisive.wins}W–{style.decisive.games - style.decisive.wins}L ·{" "}
              </span>
              <RateValue rate={style.decisive.rate} games={style.decisive.games} />
            </span>
          </Tip>
        </p>
      </div>
    </Section>
  );
}

export function ChampionPatches({
  rows,
  more,
}: {
  rows: ChampionPatchLine[];
  /** 還有幾隻沒列出與連結（使用者 2026-11-24：最多列五隻，其他用 +N more）。 */
  more?: { count: number; href: string };
}) {
  return (
    <Section
      id="champion-patches-heading"
      label="Patch Notes"
      sub="常用英雄的近期改版"
      icon={ScrollText}
      note={`此範圍最常用的 ${rows.length} 位英雄，在近 12 個版本（官方台服改版說明）最近一次的改動。`}
    >
      {rows.length === 0 ? (
        <Empty text="此範圍沒有英雄資料。" />
      ) : (
        <ul className="divide-y divide-border/60 text-sm">
          {rows.map((c) => {
            const verdict = c.latest
              ? PATCH_VERDICTS.find((v) => v.key === c.latest!.verdict)
              : null;
            const Icon = c.latest ? PATCH_VERDICT_ICONS[c.latest.verdict] : null;
            return (
              <li key={c.slug} className="flex items-center gap-3 px-4 py-2">
                {c.image ? (
                  <ChampionHover src={c.image}>
                    <GameImage src={c.image} alt="" label={c.name} size={26} />
                  </ChampionHover>
                ) : (
                  <span className="size-[26px] shrink-0 rounded bg-surface-raised" />
                )}
                <Link
                  href={`/champions/${c.slug}`}
                  className="min-w-0 flex-1 truncate hover:text-warn"
                >
                  {c.name}
                </Link>
                {/* 窄欄放不下「20 Games」，改成「20 G」讓英雄名不被截斷（使用者 2026-11-28「跑版了」）。 */}
                <Tip label={`這段期間玩了 ${c.games} 局`} mode="float">
                  <span className="w-9 shrink-0 text-right text-xs text-muted tabular-nums">
                    {c.games} G
                  </span>
                </Tip>
                {/* 圖示＋版本號，Buff／Nerf 文字放懸停（窄欄空間給英雄名，使用者 2026-11-28）。 */}
                {c.latest && verdict && Icon ? (
                  <Tip
                    label={`${verdict.label}：${c.latest.version} 版`}
                    mode="float"
                    align="right"
                    className="w-16 shrink-0 justify-end"
                  >
                    <Link
                      href={`/patches?v=${c.latest.version}`}
                      aria-label={`${verdict.label} ${c.latest.version}`}
                      className={`flex items-center gap-1.5 text-xs ${VERDICT_TONE[c.latest.verdict]}`}
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span className="text-muted tabular-nums">{c.latest.version}</span>
                    </Link>
                  </Tip>
                ) : (
                  <Tip
                    label="近期版本沒有改動"
                    mode="float"
                    align="right"
                    className="w-16 shrink-0"
                  >
                    <Missing />
                  </Tip>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {more && more.count > 0 && (
        <Link
          href={more.href}
          scroll={false}
          className="block border-t border-border/60 py-2.5 text-center text-xs text-muted hover:text-foreground"
        >
          +{more.count} more
        </Link>
      )}
    </Section>
  );
}
