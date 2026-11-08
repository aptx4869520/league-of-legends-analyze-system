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
} from "@/features/common/icons";
import { Tip, InfoTip } from "@/features/common/tip";
import { BarRow, RateValue, SideRateBar, gamesLabel } from "@/features/common/viz";
import { MedalTrophy } from "@/features/schedule/placement";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { PATCH_VERDICTS, type PatchVerdict } from "@/lib/catalog/patch-tone";
import { formatKda } from "@/lib/stats/kda";
import type { PlayerInsights } from "@/server/services/esports/team-service";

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
  children,
}: {
  id: string;
  label: string;
  /** 淡色中文副標。 */
  sub?: string;
  icon: LucideIcon;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="motion-rise min-w-0">
      <h2 id={id} className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted">
        <Icon size={14} aria-hidden="true" />
        {label}
        {sub && <span className="section-sub">{sub}</span>}
        {note && <InfoTip label={note} />}
      </h2>
      <div className="overflow-hidden rounded-sm bg-surface">{children}</div>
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
export function PlayerInsightsView({
  insights,
  champions,
  scopeLabel,
}: {
  insights: PlayerInsights;
  champions: ChampionPatchLine[];
  /** 目前範圍的名稱（例如「2026」「LCK Cup」），標在跟著範圍的區塊旁。 */
  scopeLabel: string;
}) {
  return (
    <div className="mt-6 space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Honors honors={insights.honors} />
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

function Honors({ honors }: { honors: PlayerInsights["honors"] }) {
  const byCompetition = new Map<string, PlayerInsights["honors"]>();
  for (const h of honors)
    byCompetition.set(h.competition.id, [...(byCompetition.get(h.competition.id) ?? []), h]);
  return (
    <Section
      id="career-honors-heading"
      label="Honors"
      sub="生涯榮譽"
      icon={Award}
      note="Leaguepedia 賽事最終名次（npm run import:results），只算本人在該賽事有上場的；歷年合計。"
    >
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
                      <MedalTrophy place={h.place} />
                      <span className="font-semibold">×{h.items.length}</span>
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
      note="依出賽紀錄整理；歷年合計。"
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
                  <span className="text-muted">未知隊伍</span>
                )}
                <span className="block text-xs text-muted tabular-nums">
                  {s.from.slice(0, 4)}
                  {s.to.slice(0, 4) !== s.from.slice(0, 4) && `–${s.to.slice(0, 4)}`}
                </span>
              </span>
              <span className="text-xs text-muted tabular-nums">{gamesLabel(s.games)}</span>
              <span className="w-14 text-right">
                <RateValue rate={s.rate} games={s.games} />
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
                      {m.mine.dpm === null ? "—" : Math.round(m.mine.dpm)}
                    </span>
                    <span className="text-muted/60"> / </span>
                    <span className={better(m.theirs.dpm, m.mine.dpm)}>
                      {m.theirs.dpm === null ? "—" : Math.round(m.theirs.dpm)}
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
                  label={`${t.year}：${t.games} 局、KDA ${formatKda(t.kda, 2)}、分均傷害 ${t.dpm === null ? "—" : Math.round(t.dpm)}、分均補刀 ${t.cspm === null ? "—" : t.cspm.toFixed(1)}`}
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

function Style({ style, scopeLabel }: { style: PlayerInsights["style"]; scopeLabel: string }) {
  const maxGames = Math.max(1, ...style.lengths.map((l) => l.games));
  return (
    <Section
      id="match-style-heading"
      label="Sides & Duration"
      sub="比賽型態"
      icon={Timer}
      note={`${scopeLabel}：藍紅方勝率、比賽時長分布（長條＝局數，數字＝勝率）、Deciders 決勝局（BO3 第 3 局、BO5 第 5 局）。`}
    >
      <div className="space-y-4 px-4 py-4 text-sm">
        <div>
          <p className="mb-1.5 flex justify-between text-xs tabular-nums">
            <span>
              <span className="text-blue-side">Blue</span>{" "}
              <RateValue rate={style.blue.rate} games={style.blue.games} />
              <span className="whitespace-nowrap text-muted">
                {" "}
                · {gamesLabel(style.blue.games)}
              </span>
            </span>
            <span>
              <span className="whitespace-nowrap text-muted">{gamesLabel(style.red.games)} · </span>
              <RateValue rate={style.red.rate} games={style.red.games} />{" "}
              <span className="text-red-side">Red</span>
            </span>
          </p>
          <SideRateBar blue={style.blue.rate} red={style.red.rate} />
        </div>
        <div>
          <p className="mb-1.5 flex justify-between text-xs text-muted">
            <span>Game Duration</span>
            <span className="tabular-nums">
              Avg {style.avgMinutes.value === null ? "—" : style.avgMinutes.value.toFixed(1)} min
            </span>
          </p>
          <ul className="space-y-1">
            {style.lengths.map((l) => (
              <li key={l.label} className="flex items-center gap-2 text-xs">
                <span className="w-12 text-muted tabular-nums">{l.label}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-raised">
                  <span
                    className="bar-grad block h-full rounded-full bg-foreground/40"
                    style={{ width: `${(l.games / maxGames) * 100}%` }}
                  />
                </span>
                <span className="w-8 text-right text-muted tabular-nums">{l.games}</span>
                <RateValue rate={l.rate} games={l.games} className="w-12 text-right tabular-nums" />
              </li>
            ))}
          </ul>
        </div>
        <p className="flex items-center justify-between text-xs">
          <span className="text-muted">Deciders</span>
          <span className="tabular-nums">
            <span className="text-muted">
              {style.decisive.wins}W–{style.decisive.games - style.decisive.wins}L ·{" "}
            </span>
            <RateValue rate={style.decisive.rate} games={style.decisive.games} />
          </span>
        </p>
      </div>
    </Section>
  );
}

function ChampionPatches({ rows }: { rows: ChampionPatchLine[] }) {
  return (
    <Section
      id="champion-patches-heading"
      label="Patch Notes"
      sub="常用英雄的近期改版"
      icon={ScrollText}
      note="此範圍最常用的 5 位英雄，在近 12 個版本（官方台服改版說明）最近一次的改動。"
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
                <span className="text-xs text-muted tabular-nums">{gamesLabel(c.games)}</span>
                {c.latest && verdict && Icon ? (
                  <Link
                    href={`/patches?v=${c.latest.version}`}
                    className={`flex w-24 items-center justify-end gap-1.5 text-xs ${VERDICT_TONE[c.latest.verdict]}`}
                  >
                    <Icon size={14} aria-hidden="true" />
                    {verdict.label}
                    <span className="text-muted tabular-nums">{c.latest.version}</span>
                  </Link>
                ) : (
                  <span className="w-24 text-right text-xs text-muted">No changes</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
