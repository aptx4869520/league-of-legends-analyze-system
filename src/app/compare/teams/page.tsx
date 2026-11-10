import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/features/common/back-link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RadarChart } from "@/features/common/charts";
import { FilterMenu } from "@/features/common/filter-menu";
import { ArrowLeftRight, CalendarDays } from "@/features/common/icons";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { RoleIcon, roleName } from "@/features/common/viz";
import { ComparePicker } from "@/features/compare/compare-picker";
import {
  CompareRow,
  CompareSection,
  CompareTable,
  type CompareMetric,
  type CompareValue,
} from "@/features/compare/compare-row";
import { ViewToggle, ViewToggleButton, ViewTogglePane } from "@/features/common/view-toggle";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell } from "@/features/shell/page-shell";
import { ROLES } from "@/lib/domain/esports";
import { compareTeams, type TeamCompareSide } from "@/server/services/compare/compare-service";

export const metadata: Metadata = { title: "Compare Teams · LOL A.S" };

/** 兩隊比對（ADR-188）：/compare/teams?a=…&b=…&y=… */
export default function CompareTeamsPage(props: PageProps<"/compare/teams">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <CompareTeams {...props} />
    </Suspense>
  );
}

const pct = (r: number | null) => (r === null ? "–" : `${(r * 100).toFixed(1)}%`);
const fixed = (v: number | null, d = 1) => (v === null ? "–" : v.toFixed(d));
const signed = (v: number | null) =>
  v === null ? "–" : `${v > 0 ? "+" : ""}${Math.round(v).toLocaleString("en-US")}`;
const val = (value: number | null, display: string): CompareValue => ({ value, display });

async function CompareTeams({ searchParams }: PageProps<"/compare/teams">) {
  await connection();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const c = compareTeams({ a: str(sp.a), b: str(sp.b), year: Number(sp.y) || null });
  const params: Record<string, string> = {};
  if (c.a) params.a = c.a.team.id;
  if (c.b) params.b = c.b.team.id;
  if (c.year !== null) params.y = String(c.year);
  const href = (p: Record<string, string | null>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...p })) if (v) q.set(k, v);
    return `/compare/teams?${q.toString()}`;
  };
  const both = c.a && c.b ? { a: c.a, b: c.b } : null;
  const metric = (
    label: string,
    pick: (s: TeamCompareSide) => CompareValue,
    opts: { hint?: string; lowerIsBetter?: boolean; neutral?: boolean } = {},
  ): CompareMetric | null => (both ? { label, a: pick(both.a), b: pick(both.b), ...opts } : null);
  const overview: CompareMetric[] = both
    ? [
        metric("GPR", (s) => val(s.gpr?.team.score ?? null, s.gpr ? `${s.gpr.team.score}` : "–"), {
          hint: "LoL Esports Global Power Rankings 分數（最新一期）",
        }),
        metric(
          "World Rank",
          (s) => val(s.gpr?.team.rank ?? null, s.gpr ? `#${s.gpr.team.rank}` : "–"),
          { lowerIsBetter: true, hint: "GPR 全球名次" },
        ),
        metric(
          "Game WR",
          (s) => ({
            value: s.profile.record.rate,
            display: pct(s.profile.record.rate),
            sub: `${s.profile.record.wins}–${s.profile.record.losses}`,
          }),
          { hint: "單局勝率與勝敗（所選年份）" },
        ),
        metric("Blue WR", (s) => val(s.profile.blueSide.rate, pct(s.profile.blueSide.rate)), {
          hint: "藍方勝率",
        }),
        metric("Red WR", (s) => val(s.profile.redSide.rate, pct(s.profile.redSide.rate)), {
          hint: "紅方勝率",
        }),
        metric(
          "GD@15",
          (s) =>
            val(
              s.profile.objectives.goldDiff15.value,
              signed(s.profile.objectives.goldDiff15.value),
            ),
          { hint: "15 分鐘平均經濟差" },
        ),
        metric(
          "FB%",
          (s) =>
            val(s.profile.objectives.firstBlood.rate, pct(s.profile.objectives.firstBlood.rate)),
          { hint: "拿到首殺的局數比例" },
        ),
        metric(
          "FT%",
          (s) =>
            val(s.profile.objectives.firstTower.rate, pct(s.profile.objectives.firstTower.rate)),
          { hint: "拿到首塔的局數比例" },
        ),
        metric(
          "FD%",
          (s) =>
            val(s.profile.objectives.firstDragon.rate, pct(s.profile.objectives.firstDragon.rate)),
          { hint: "拿到首龍的局數比例" },
        ),
        metric(
          "FBaron%",
          (s) =>
            val(s.profile.objectives.firstBaron.rate, pct(s.profile.objectives.firstBaron.rate)),
          { hint: "拿到首隻巴龍的局數比例" },
        ),
        metric(
          "Kills",
          (s) => val(s.profile.objectives.kills.value, fixed(s.profile.objectives.kills.value)),
          { hint: "場均擊殺" },
        ),
        metric(
          "Dragons",
          (s) => val(s.profile.objectives.dragons.value, fixed(s.profile.objectives.dragons.value)),
          { hint: "場均小龍" },
        ),
        metric(
          "Grubs",
          (s) => val(s.profile.objectives.grubs.value, fixed(s.profile.objectives.grubs.value)),
          { hint: "場均巢蟲" },
        ),
        metric(
          "Barons",
          (s) => val(s.profile.objectives.barons.value, fixed(s.profile.objectives.barons.value)),
          { hint: "場均巴龍" },
        ),
        metric(
          "Towers",
          (s) => val(s.profile.objectives.towers.value, fixed(s.profile.objectives.towers.value)),
          { hint: "場均推塔" },
        ),
        metric(
          "Game Time",
          (s) =>
            val(
              s.profile.avgGameMinutes.value,
              s.profile.avgGameMinutes.value === null
                ? "–"
                : `${s.profile.avgGameMinutes.value.toFixed(1)}m`,
            ),
          { neutral: true, hint: "平均每局時長（沒有好壞方向，不分領先）" },
        ),
      ].flatMap((m) => (m ? [m] : []))
    : [];

  return (
    <PageShell>
      <h1 className="sr-only">Compare Teams</h1>
      <div className="mx-auto max-w-4xl space-y-6">
        {/* 左上角回上一頁（使用者 2026-11-10）。 */}
        <div className="-ml-1.5">
          <BackLink />
        </div>
        {/* 標頭：A 藍在左、B 紅在右，中間是年份與互換。 */}
        <header className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
          <TeamHead side={c.a} align="left" />
          <div className="flex flex-col items-center gap-1">
            {c.years.length > 0 && (
              <FilterMenu
                label="Year"
                icon={<CalendarDays size={13} aria-hidden="true" />}
                plain
                items={c.years.map((y) => ({
                  key: String(y),
                  label: String(y),
                  href: href({ y: String(y) }),
                  active: y === c.year,
                }))}
              />
            )}
            {both && (
              <Link
                href={href({ a: both.b.team.id, b: both.a.team.id })}
                aria-label="Swap"
                className="hover-glow rounded-full p-1.5 text-muted"
              >
                <ArrowLeftRight size={15} aria-hidden="true" />
              </Link>
            )}
          </div>
          <TeamHead side={c.b} align="right" />
          <div className="flex justify-start">
            <ComparePicker
              options={c.options}
              side="a"
              current={c.a?.team.name ?? null}
              base="/compare/teams"
              params={params}
              placeholder="Choose a team"
            />
          </div>
          <span />
          <div className="flex justify-end">
            <ComparePicker
              options={c.options}
              side="b"
              current={c.b?.team.name ?? null}
              base="/compare/teams"
              params={params}
              placeholder="Choose a team"
            />
          </div>
        </header>

        {!both ? (
          <p className="flex justify-center py-10">
            <NoteTip label="選兩支隊伍開始比對（可以從排行頁勾選，或在隊伍頁按 Compare）。" />
          </p>
        ) : (
          <>
            {/* 鏡像比例條與數字表兩種檢視，點副標切換（使用者 2026-11-10，ADR-334）。 */}
            <ViewToggle storageKey="compare-teams-overview-view">
              <CompareSection
                id="overview-heading"
                title="Overview"
                sub={
                  <ViewToggleButton
                    label={`${c.year ?? ""} 戰績與數據`}
                    names={["鏡像比例條", "數字表"]}
                    className="px-1"
                  />
                }
              >
                <ViewTogglePane index={0}>
                  <ul>
                    {overview.map((m) => (
                      <CompareRow key={m.label} {...m} />
                    ))}
                  </ul>
                </ViewTogglePane>
                <ViewTogglePane index={1}>
                  <CompareTable
                    sides={[
                      <SideLabel key="a" side={both.a} />,
                      <SideLabel key="b" side={both.b} />,
                    ]}
                    metrics={overview}
                  />
                </ViewTogglePane>
              </CompareSection>
            </ViewToggle>

            {both.a.profile.radarDetail && both.b.profile.radarDetail && (
              <CompareSection
                id="radar-heading"
                title="Profile"
                sub="對戰輪廓"
                aside={
                  <InfoTip label="百分位：各隊與自己同範圍（所選年份參加的賽事）的隊伍比較，兩隊母體不同時只看相對位置。懸停看兩隊數值與名次。" />
                }
              >
                <div className="mx-auto max-w-md">
                  <RadarChart
                    axes={both.a.profile.radarDetail}
                    size={220}
                    pad={52}
                    padX={70}
                    labelRatio={1.2}
                    labelCenterBand={28}
                    labelSize={12}
                    medianLabel={false}
                    values={false}
                    className="h-auto w-full"
                    color="var(--blue-side)"
                    subject={both.a.team.name}
                    compare={{
                      axes: both.b.profile.radarDetail,
                      color: "var(--red-side)",
                      subject: both.b.team.name,
                    }}
                  />
                </div>
              </CompareSection>
            )}

            <CompareSection id="h2h-heading" title="Head-to-Head" sub="歷年交手">
              {c.h2h && c.h2h.meetings.length > 0 ? (
                <>
                  <ul>
                    <CompareRow
                      label="Series"
                      a={val(c.h2h.series.team1, String(c.h2h.series.team1))}
                      b={val(c.h2h.series.team2, String(c.h2h.series.team2))}
                    />
                    <CompareRow
                      label="Games"
                      a={val(c.h2h.games.team1, String(c.h2h.games.team1))}
                      b={val(c.h2h.games.team2, String(c.h2h.games.team2))}
                    />
                  </ul>
                  <ul className="mx-auto mt-3 max-w-md divide-y divide-border/60 text-sm">
                    {c.h2h.meetings.slice(0, 10).map((m) => (
                      <li key={m.series.id}>
                        <Link
                          href={`/series/${m.series.id}`}
                          className="hover-glow grid grid-cols-[1.5rem_5.5rem_1fr_auto] items-center gap-2 py-1.5"
                        >
                          <CompetitionMark competition={m.series.competition} size={18} />
                          <span className="text-xs text-muted tabular-nums">
                            {m.series.scheduledAt.slice(0, 10)}
                          </span>
                          <span className="truncate text-xs text-muted">
                            {m.series.competition.code}
                            {m.series.stage ? ` · ${m.series.stage}` : ""}
                          </span>
                          <span className="tabular-nums">
                            <span className={m.result === "W" ? "font-semibold" : "text-muted"}>
                              {m.score?.[0] ?? "–"}
                            </span>
                            <span className="text-muted"> – </span>
                            <span className={m.result === "L" ? "font-semibold" : "text-muted"}>
                              {m.score?.[1] ?? "–"}
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="flex justify-center">
                  <NoteTip label="兩隊沒有交手紀錄" />
                </p>
              )}
            </CompareSection>

            <CompareSection id="roster-heading" title="Starters" sub="先發陣容（所選年份出場最多）">
              <ul className="divide-y divide-border/40">
                {ROLES.map((r) => {
                  const pick = (s: TeamCompareSide) =>
                    s.profile.roster.find((x) => x.role === r && x.status === "starter") ?? null;
                  const pa = pick(both.a);
                  const pb = pick(both.b);
                  return (
                    <li
                      key={r}
                      className="grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] items-center gap-3 py-1.5 text-sm"
                    >
                      <StarterCell p={pa} align="right" />
                      {/* 路線圖示可點：直接比對這一路的兩位先發。 */}
                      <span className="flex justify-center">
                        {pa && pb ? (
                          <Tip label={`Compare ${roleName(r, "en")}`} mode="float">
                            <Link
                              href={`/compare/players?a=${pa.player.id}&b=${pb.player.id}${c.year !== null ? `&y=${c.year}` : ""}`}
                              aria-label={`Compare ${roleName(r, "en")}`}
                              className="hover-glow inline-flex rounded-full p-1"
                            >
                              <RoleIcon role={r} size={18} />
                            </Link>
                          </Tip>
                        ) : (
                          <RoleIcon role={r} size={18} />
                        )}
                      </span>
                      <StarterCell p={pb} align="left" />
                    </li>
                  );
                })}
              </ul>
            </CompareSection>
          </>
        )}
      </div>
    </PageShell>
  );
}

function TeamHead({ side, align }: { side: TeamCompareSide | null; align: "left" | "right" }) {
  if (!side)
    return <div className={`text-sm text-muted ${align === "right" ? "text-right" : ""}`}>—</div>;
  const g = side.gpr;
  return (
    <Link
      href={`/teams/${side.team.id}`}
      className={`flex items-center gap-3 hover:text-accent ${align === "right" ? "flex-row-reverse text-right" : ""}`}
    >
      <TeamMark team={side.team} size={48} />
      <span className="min-w-0">
        <span
          className={`block truncate text-lg font-semibold ${align === "left" ? "text-blue-side" : "text-red-side"}`}
        >
          {side.team.name}
        </span>
        <span className="block truncate text-xs text-muted">
          {g
            ? `${g.team.league?.name ?? ""} #${g.leagueRank} · World #${g.team.rank}`
            : side.team.code}
        </span>
      </span>
    </Link>
  );
}

function StarterCell({
  p,
  align,
}: {
  p: TeamCompareSide["profile"]["roster"][number] | null;
  align: "left" | "right";
}) {
  if (!p) return <span className={`text-muted ${align === "right" ? "text-right" : ""}`}>–</span>;
  const kda =
    p.kda.ratio === "perfect" ? "Perfect" : p.kda.ratio === null ? "–" : p.kda.ratio.toFixed(2);
  return (
    <Link
      href={`/players/${p.player.id}`}
      className={`flex items-baseline gap-2 hover:text-accent ${align === "right" ? "flex-row-reverse" : ""}`}
    >
      <span className="truncate">{p.player.handle}</span>
      <span className="text-xs text-muted tabular-nums">
        {p.games}G · KDA {kda}
      </span>
    </Link>
  );
}

/** 數字表的列首：隊伍 Logo＋簡稱，連到隊伍頁。 */
function SideLabel({ side }: { side: TeamCompareSide }) {
  return (
    <Link href={`/teams/${side.team.id}`} className="hover-glow flex items-center gap-2">
      <TeamMark team={side.team} size={20} />
      <span className="truncate">{side.team.code}</span>
    </Link>
  );
}
