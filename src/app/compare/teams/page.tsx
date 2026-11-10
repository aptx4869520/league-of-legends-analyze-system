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
import { ComparePicker } from "@/features/compare/compare-picker";
import { RoleIcon, roleName } from "@/features/common/viz";
import { ROLES } from "@/lib/domain/esports";
import {
  CompareRow,
  CompareSection,
  CompareTable,
  type CompareMetric,
  type CompareValue,
} from "@/features/compare/compare-row";
import { RosterCard } from "@/features/team/roster-card";
import { SeriesRosters } from "@/features/match/series-rosters";
import { ageOn, playerBirthdates } from "@/server/services/esports/player-birthdates";
import { ViewToggle, ViewToggleButton, ViewTogglePane } from "@/features/common/view-toggle";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell } from "@/features/shell/page-shell";
import { compareTeams, type TeamCompareSide } from "@/server/services/compare/compare-service";

export const metadata: Metadata = { title: "Compare Teams · LOL A.S" };

/**
 * Profile 的分類雷達圖（ADR-349）：keys 為 null 時用隊伍雷達原本全部的軸（綜合）；
 * 其餘從同一份百分位挑軸。軸少於 3 條時不畫。
 */
const TEAM_RADAR_GROUPS: Array<{ title: string; sub: string; keys: string[] | null }> = [
  { title: "Overall", sub: "綜合", keys: null },
  {
    title: "Objectives",
    sub: "資源",
    keys: ["firstTower", "grubs", "firstDragon", "herald", "firstBaron"],
  },
  { title: "Economy", sub: "經濟與團戰", keys: ["gpm", "dpm", "kd", "vspm"] },
];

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
  // 點隊伍 Logo 開啟換隊清單（使用者 2026-11-10，ADR-336）；還沒選隊伍時顯示「Choose a team」。
  const picker = (side: "a" | "b") => {
    const chosen = side === "a" ? c.a : c.b;
    return (
      <ComparePicker
        options={c.options}
        side={side}
        current={chosen?.team.name ?? null}
        base="/compare/teams"
        params={params}
        placeholder="Choose a team"
        trigger={chosen ? <TeamMark team={chosen.team} size={48} /> : undefined}
      />
    );
  };
  const birthdates = playerBirthdates();
  const today = new Date().toISOString().slice(0, 10);
  const ageOf = (playerId: string) =>
    birthdates[playerId] ? ageOn(birthdates[playerId], today) : null;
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
        {/* 左上角回上一頁、右上角年份同一行（使用者 2026-11-10）；中間只留互換，和隊名對齊。 */}
        <div className="flex items-center justify-between">
          <div className="-ml-1.5">
            <BackLink />
          </div>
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
        </div>
        {/* 標頭：A 藍在左、B 紅在右，中間是互換。 */}
        <header className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
          <TeamHead side={c.a} align="left" picker={picker("a")} />
          <div className="flex justify-center">
            {both && (
              <Tip label="Swap：左右兩隊對調" mode="float">
                <Link
                  href={href({ a: both.b.team.id, b: both.a.team.id })}
                  aria-label="Swap"
                  className="hover-glow flex rounded-full p-1.5 text-muted"
                >
                  <ArrowLeftRight size={15} aria-hidden="true" />
                </Link>
              </Tip>
            )}
          </div>
          <TeamHead side={c.b} align="right" picker={picker("b")} />
        </header>

        {!both ? (
          <p className="flex justify-center py-10">
            <NoteTip label="選兩支隊伍開始比對（可以從排行頁勾選，或在隊伍頁按 Compare）。" />
          </p>
        ) : (
          <>
            {/* 預設左右並排的照片卡片，點 Rosters 切換成上下排列、同位置對齊（使用者 2026-11-10，ADR-344）；放在 Overview 上方。 */}
            <ViewToggle storageKey="compare-teams-rosters-view-v2">
              <CompareSection
                id="roster-heading"
                title={
                  <Tip label="所選年份出場最多的先發" mode="float">
                    <ViewToggleButton
                      label="Rosters"
                      names={["左右並排", "上下排列"]}
                      className="px-1"
                    />
                  </Tip>
                }
              >
                <ViewTogglePane index={0}>
                  <SeriesRosters
                    team1={both.a.team}
                    team2={both.b.team}
                    roster1={both.a.profile.roster}
                    roster2={both.b.profile.roster}
                    ageOf={ageOf}
                    showGames
                  />
                </ViewTogglePane>
                <ViewTogglePane index={1}>
                  <RosterGrid a={both.a} b={both.b} year={c.year} ageOf={ageOf} />
                </ViewTogglePane>
              </CompareSection>
            </ViewToggle>

            {/* 鏡像比例條與數字表兩種檢視，點副標切換（使用者 2026-11-10，ADR-334）。 */}
            <ViewToggle storageKey="compare-teams-overview-view">
              <CompareSection
                id="overview-heading"
                title={
                  // 標題只寫 Overview，本身是切換按鈕；範圍說明放浮出卡片（使用者 2026-11-10）。
                  <Tip label={`${c.year ?? ""} 戰績與數據`} mode="float">
                    <ViewToggleButton
                      label="Overview"
                      names={["鏡像比例條", "數字表"]}
                      className="px-1"
                    />
                  </Tip>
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
                {/* 依分類比較幾張雷達圖、同一排（使用者 2026-11-10，ADR-349）：綜合是原本全部的軸，其餘挑軸。 */}
                <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-3">
                  {TEAM_RADAR_GROUPS.map((g) => {
                    const pick = (axes: NonNullable<TeamCompareSide["profile"]["radarDetail"]>) =>
                      g.keys === null
                        ? axes
                        : g.keys.flatMap((k) => axes.filter((x) => x.key === k));
                    const axesA = pick(both.a.profile.radarDetail!);
                    const axesB = pick(both.b.profile.radarDetail!);
                    if (axesA.length < 3 || axesB.length < 3) return null;
                    return (
                      <section key={g.title} aria-label={g.sub}>
                        <h3 className="mb-1 flex items-center justify-center gap-1.5 text-xs text-muted">
                          <span className="tracking-[0.12em] uppercase">{g.title}</span>
                          <span className="section-sub">{g.sub}</span>
                        </h3>
                        <RadarChart
                          axes={axesA}
                          size={220}
                          pad={52}
                          padX={64}
                          labelRatio={1.2}
                          labelCenterBand={28}
                          labelSize={11}
                          medianLabel={false}
                          values={false}
                          className="mx-auto h-auto w-full max-w-xs"
                          color="var(--blue-side)"
                          subject={both.a.team.name}
                          compare={{
                            axes: axesB,
                            color: "var(--red-side)",
                            subject: both.b.team.name,
                          }}
                        />
                      </section>
                    );
                  })}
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
          </>
        )}
      </div>
    </PageShell>
  );
}

function TeamHead({
  side,
  align,
  picker,
}: {
  side: TeamCompareSide | null;
  align: "left" | "right";
  /** 換隊選單：有隊伍時以 Logo 為按鈕，沒有時是「Choose a team」。 */
  picker: React.ReactNode;
}) {
  if (!side)
    return <div className={`flex ${align === "right" ? "justify-end" : ""}`}>{picker}</div>;
  const g = side.gpr;
  return (
    <div
      className={`flex items-center gap-3 ${align === "right" ? "flex-row-reverse text-right" : ""}`}
    >
      {picker}
      <Link href={`/teams/${side.team.id}`} className="min-w-0 hover:text-accent">
        <span
          className={`block truncate text-lg font-semibold ${align === "left" ? "text-blue-side" : "text-red-side"}`}
        >
          {side.team.name}
        </span>
        <span className="block truncate text-xs text-muted">
          {g
            ? // 右側鏡像：World 在前、賽區名次靠 Logo（使用者 2026-11-10）。
              align === "right"
              ? `World #${g.team.rank} · ${g.team.league?.name ?? ""} #${g.leagueRank}`
              : `${g.team.league?.name ?? ""} #${g.leagueRank} · World #${g.team.rank}`
            : side.team.code}
        </span>
      </Link>
    </div>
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

type Starter = TeamCompareSide["profile"]["roster"][number];

/**
 * 兩隊先發上下排列、同位置對齊（使用者 2026-11-10，ADR-343）：上排 A 隊、下排 B 隊，每一欄是同一個位置；
 * 兩排中間是路線圖示，點下去直接比對這兩位選手。同一欄 KDA 較低的一方數字轉灰。
 * 隊名沿用頁首的藍、紅色，A 隊標在上方、B 隊標在下方，上下對稱。
 */
function RosterGrid({
  a,
  b,
  year,
  ageOf,
}: {
  a: TeamCompareSide;
  b: TeamCompareSide;
  year: number | null;
  ageOf: (playerId: string) => number | null;
}) {
  const starter = (s: TeamCompareSide, role: string) =>
    s.profile.roster.find((x) => x.role === role && x.status === "starter") ?? null;
  const kdaOf = (p: Starter | null) =>
    p?.kda.ratio === "perfect" ? Number.POSITIVE_INFINITY : (p?.kda.ratio ?? null);
  const pairs = ROLES.map((r) => {
    const pa = starter(a, r);
    const pb = starter(b, r);
    const ka = kdaOf(pa);
    const kb = kdaOf(pb);
    const lead = ka === null || kb === null || ka === kb ? null : ka > kb ? "a" : "b";
    return { role: r, pa, pb, lead };
  });
  // 隊伍以 Logo 標示（使用者 2026-11-10）：藍方 Logo 在上排卡片左邊、紅方在下排卡片右邊。
  const teamMark = (s: TeamCompareSide) => (
    <Tip label={s.team.name} mode="float">
      <Link
        href={`/teams/${s.team.id}`}
        aria-label={s.team.name}
        className="hover-glow flex rounded-lg p-1"
      >
        <TeamMark team={s.team} size={36} />
      </Link>
    </Tip>
  );
  const row = (side: "a" | "b") => (
    <ul className="grid grid-cols-5 gap-2">
      {pairs.map(({ role, pa, pb, lead }) => {
        const p = side === "a" ? pa : pb;
        return p ? (
          <RosterCard
            key={role}
            r={p}
            age={ageOf(p.player.id)}
            compact
            games
            hideRole
            dimKda={lead !== null && lead !== side}
          />
        ) : (
          <li key={role} className="flex items-center justify-center text-muted">
            –
          </li>
        );
      })}
    </ul>
  );
  return (
    // 限寬置中：卡片照片依寬度等比放大，撐滿整頁寬會讓這區太高。
    // 三欄：左 Logo（藍方）｜五張卡｜右 Logo（紅方），兩側欄等寬，卡片維持置中；窄螢幕改一欄，Logo 移到卡片上下。
    <div className="mx-auto grid max-w-3xl grid-cols-1 sm:grid-cols-[3rem_minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-2">
      <span className="flex justify-start sm:justify-center">{teamMark(a)}</span>
      {row("a")}
      <span className="hidden sm:block" />
      <span className="hidden sm:block" />
      <div className="grid grid-cols-5 gap-2 py-1">
        {pairs.map(({ role, pa, pb }) => (
          <span key={role} className="flex justify-center">
            {pa && pb ? (
              <Tip label={`Compare ${roleName(role, "en")}`} mode="float">
                <Link
                  href={`/compare/players?a=${pa.player.id}&b=${pb.player.id}${year !== null ? `&y=${year}` : ""}`}
                  aria-label={`Compare ${roleName(role, "en")}`}
                  className="hover-glow inline-flex rounded-full p-1"
                >
                  <RoleIcon role={role} size={20} />
                </Link>
              </Tip>
            ) : (
              <RoleIcon role={role} size={20} />
            )}
          </span>
        ))}
      </div>
      <span className="hidden sm:block" />
      <span className="hidden sm:block" />
      {row("b")}
      <span className="flex justify-end sm:justify-center">{teamMark(b)}</span>
    </div>
  );
}
