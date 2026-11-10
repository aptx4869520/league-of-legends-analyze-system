import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/features/common/back-link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChampionIcon } from "@/features/catalog/champion-icon";
import {
  championEdges,
  EDGE_MIN_GAMES,
  EDGE_MIN_RATE,
  type ChampionEdge,
} from "@/lib/esports/champion-edge";
import { RadarChart } from "@/features/common/charts";
import { FilterMenu } from "@/features/common/filter-menu";
import { ArrowLeftRight, CalendarDays } from "@/features/common/icons";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { PlayerPhoto } from "@/features/common/player-photo";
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
import { rankScore, tierLabel } from "@/lib/domain/pro-soloq";
import { RankEmblem } from "@/features/rankings/rank-emblem";
import { comparePlayers, type PlayerCompareSide } from "@/server/services/compare/compare-service";
import { getCatalogService } from "@/server/services/catalog/catalog-service";

export const metadata: Metadata = { title: "Compare Players · LOL A.S" };

/** 兩名選手比對（ADR-188）：/compare/players?a=…&b=…&y=… */
export default function ComparePlayersPage(props: PageProps<"/compare/players">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <ComparePlayers {...props} />
    </Suspense>
  );
}

const pct = (r: number | null) => (r === null ? "–" : `${(r * 100).toFixed(1)}%`);
const val = (value: number | null, display: string): CompareValue => ({ value, display });
const kdaText = (k: number | "perfect" | null) =>
  k === "perfect" ? "Perfect" : k === null ? "–" : k.toFixed(2);
const kdaValue = (k: number | "perfect" | null) => (k === "perfect" ? 99 : k);

/** 表現列表要比的項目（playerYearRanking 的 metrics key），越小越好的另外標。 */
const METRICS: Array<{ key: string; hint: string; lowerIsBetter?: boolean }> = [
  { key: "kda", hint: "(擊殺＋助攻)／死亡" },
  { key: "kp", hint: "擊殺參與率" },
  { key: "dmgShare", hint: "隊伍傷害占比" },
  { key: "goldShare", hint: "隊伍經濟占比" },
  { key: "dpm", hint: "每分鐘對英雄傷害" },
  { key: "gpm", hint: "每分鐘經濟" },
  { key: "csm", hint: "每分鐘補刀" },
  { key: "vspm", hint: "每分鐘視野分數" },
  { key: "gd15", hint: "15 分鐘對位經濟差" },
  { key: "csd15", hint: "15 分鐘對位補刀差" },
  { key: "xpd15", hint: "15 分鐘對位經驗差" },
  { key: "dpg", hint: "每單位經濟打出的傷害" },
  // metrics 的 deaths 已存成負值（越大越好），這裡不必再反向。
  { key: "deaths", hint: "場均死亡（越少越好）" },
];

/**
 * Profile 的分類雷達圖（ADR-346）：keys 為 null 時用排名服務原本的雷達軸（綜合）；
 * 其餘從同一份百分位（ranking.metrics）挑軸，依列出的順序繞一圈。軸少於 3 條時不畫。
 */
const RADAR_GROUPS: Array<{ title: string; sub: string; keys: string[] | null }> = [
  { title: "Overall", sub: "綜合", keys: null },
  { title: "Laning", sub: "對線", keys: ["gd15", "csd15", "xpd15", "csm"] },
  { title: "Combat", sub: "戰鬥", keys: ["kda", "kp", "dmgShare", "dpm", "deaths"] },
  { title: "Economy", sub: "經濟與視野", keys: ["gpm", "goldShare", "dpg", "vspm"] },
];

async function ComparePlayers({ searchParams }: PageProps<"/compare/players">) {
  await connection();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const c = comparePlayers({ a: str(sp.a), b: str(sp.b), year: Number(sp.y) || null });
  const params: Record<string, string> = {};
  if (c.a) params.a = c.a.profile.player.id;
  if (c.b) params.b = c.b.profile.player.id;
  if (c.year !== null) params.y = String(c.year);
  const href = (p: Record<string, string | null>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...p })) if (v) q.set(k, v);
    return `/compare/players?${q.toString()}`;
  };
  const both = c.a && c.b ? { a: c.a, b: c.b } : null;
  // 點選手照片開啟換人清單（使用者 2026-11-10，ADR-337）；還沒選時顯示「Choose a player」。
  const picker = (side: "a" | "b") => {
    const chosen = side === "a" ? c.a : c.b;
    return (
      <ComparePicker
        options={c.options}
        side={side}
        current={chosen?.profile.player.handle ?? null}
        base="/compare/players"
        params={params}
        placeholder="Choose a player"
        trigger={
          chosen ? <PlayerPhoto playerId={chosen.profile.player.id} size={48} cutout /> : undefined
        }
      />
    );
  };
  const version = getCatalogService().resolveVersion().version;
  const roleOf = (s: PlayerCompareSide) =>
    s.profile.role && s.profile.role !== "sub" && s.profile.role !== "coach"
      ? s.profile.role
      : null;
  const metric = (s: PlayerCompareSide, key: string) =>
    s.ranking?.metrics.find((m) => m.key === key) ?? null;
  // Overview 的各列（鏡像列與數字表共用，使用者 2026-11-10，ADR-340）。
  const overview: CompareMetric[] = both
    ? [
        {
          label: "Games",
          hint: "所選年份的職業賽局數",
          neutral: true,
          a: val(both.a.profile.record.games, String(both.a.profile.record.games)),
          b: val(both.b.profile.record.games, String(both.b.profile.record.games)),
        },
        {
          label: "WR",
          hint: "單局勝率與勝場",
          a: {
            value: both.a.profile.record.rate,
            display: pct(both.a.profile.record.rate),
            sub: `${both.a.profile.record.wins}W`,
          },
          b: {
            value: both.b.profile.record.rate,
            display: pct(both.b.profile.record.rate),
            sub: `${both.b.profile.record.wins}W`,
          },
        },
        ...METRICS.flatMap((m): CompareMetric[] => {
          const ma = metric(both.a, m.key);
          const mb = metric(both.b, m.key);
          if (!ma && !mb) {
            // 沒有排名資料（例如該年沒出賽）時，KDA 退回選手頁的整體數字。
            if (m.key !== "kda") return [];
            return [
              {
                label: "KDA",
                hint: m.hint,
                a: val(kdaValue(both.a.profile.kda.ratio), kdaText(both.a.profile.kda.ratio)),
                b: val(kdaValue(both.b.profile.kda.ratio), kdaText(both.b.profile.kda.ratio)),
              },
            ];
          }
          return [
            {
              label: ma?.label ?? mb!.label,
              hint: m.hint,
              lowerIsBetter: m.lowerIsBetter,
              a: val(ma?.value ?? null, ma?.display ?? "–"),
              b: val(mb?.value ?? null, mb?.display ?? "–"),
            },
          ];
        }),
        ...(both.a.soloq || both.b.soloq
          ? [
              {
                label: "SoloQ",
                hint: "個人單排（Pro SoloQ，本地伺服器牌位最高的帳號）",
                a: soloqValue(both.a),
                b: soloqValue(both.b),
              },
            ]
          : []),
      ]
    : [];

  return (
    <PageShell>
      <h1 className="sr-only">Compare Players</h1>
      <div className="mx-auto max-w-4xl space-y-6">
        {/* 左上角回上一頁、右上角年份同一行；中間只留互換（使用者 2026-11-10，ADR-337）。 */}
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
        <header className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
          <PlayerHead side={c.a} align="left" picker={picker("a")} />
          <div className="flex justify-center">
            {both && (
              <Tip label="Swap：左右對調" mode="float">
                <Link
                  href={href({ a: both.b.profile.player.id, b: both.a.profile.player.id })}
                  aria-label="Swap"
                  className="hover-glow flex rounded-full p-1.5 text-muted"
                >
                  <ArrowLeftRight size={15} aria-hidden="true" />
                </Link>
              </Tip>
            )}
          </div>
          <PlayerHead side={c.b} align="right" picker={picker("b")} />
        </header>

        {!both ? (
          <p className="flex justify-center py-10">
            <NoteTip label="選兩名選手開始比對（可以從排行頁勾選，或在選手頁按 Compare）。" />
          </p>
        ) : (
          <>
            {/* 英雄池放在 Overview 上方（使用者 2026-11-10，ADR-340）。 */}
            {(() => {
              const ids = (x: PlayerCompareSide) =>
                x.profile.champions.slice(0, POOL).map((ch) => ch.championId);
              const shared = new Set(ids(both.a).filter((id) => ids(both.b).includes(id)));
              // 說明都放標題的浮出卡片：不用句尾括號（提示元件會把它拆到下一行），黃框說明另起一行（使用者 2026-11-10）。
              const edgesA = championEdges(both.a.career, both.b.career, POOL);
              const edgesB = championEdges(both.b.career, both.a.career, POOL);
              const sub = [
                "點標題切換：所選年份的英雄池／歷年拿手英雄",
                "黃框是對面常用英雄裡沒有的，沒框的是兩人都常用的",
                `拿手英雄：本路 ${EDGE_MIN_GAMES} 局以上、勝率 ${Math.round(EDGE_MIN_RATE * 100)}% 以上，對面很少選或表現不佳`,
              ]
                .filter(Boolean)
                .join("\n");
              const pane = (show: "pool" | "edges") => (
                <div className="grid grid-cols-[minmax(0,1fr)_3rem_minmax(0,1fr)] items-start gap-3">
                  <ChampionPool
                    side={both.a}
                    other={both.b}
                    shared={shared}
                    edges={edgesA}
                    show={show}
                    version={version}
                  />
                  <span />
                  <ChampionPool
                    side={both.b}
                    other={both.a}
                    mirror
                    shared={shared}
                    edges={edgesB}
                    show={show}
                    version={version}
                  />
                </div>
              );
              // 點 Champion Pool 切換兩種，切換時上下翻轉（使用者 2026-11-10，ADR-350）。
              return (
                <ViewToggle storageKey="compare-players-pool-view">
                  <CompareSection
                    id="pool-heading"
                    title={
                      <Tip label={sub} mode="float">
                        <ViewToggleButton
                          label="Champion Pool"
                          names={["所選年份的英雄池", "歷年拿手英雄"]}
                          className="px-1"
                        />
                      </Tip>
                    }
                  >
                    <ViewTogglePane index={0} flip>
                      {pane("pool")}
                    </ViewTogglePane>
                    <ViewTogglePane index={1} flip>
                      {edgesA.length + edgesB.length > 0 ? (
                        pane("edges")
                      ) : (
                        <p className="flex justify-center">
                          <NoteTip label="兩人都沒有符合條件的拿手英雄" />
                        </p>
                      )}
                    </ViewTogglePane>
                  </CompareSection>
                </ViewToggle>
              );
            })()}

            {/* 點 Overview 切換鏡像列與數字表，年份說明放浮出卡片（使用者 2026-11-10，ADR-340）。 */}
            <ViewToggle storageKey="compare-players-overview-view">
              <CompareSection
                id="overview-heading"
                title={
                  <Tip label={`${c.year ?? ""} 職業賽數據`} mode="float">
                    <ViewToggleButton
                      label="Overview"
                      names={["鏡像比例條", "數字表"]}
                      className="px-1"
                    />
                  </Tip>
                }
                aside={
                  roleOf(both.a) !== roleOf(both.b) ? (
                    <NoteTip label="兩人位置不同：分均數據受位置影響很大，比較時只看參考。" />
                  ) : undefined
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

            {both.a.ranking && both.b.ranking && (
              <CompareSection
                id="radar-heading"
                title="Profile"
                sub="表現輪廓"
                aside={
                  <InfoTip label="百分位：各自與所選年份同位置、出場夠多的選手比較；兩人位置不同時比較基準不同。懸停看兩人的數值與名次。" />
                }
              >
                {/* 依分類比較幾張雷達圖（使用者 2026-11-10，ADR-346）：綜合沿用原本的軸，其餘從同一份百分位挑軸。 */}
                <div className="grid grid-cols-2 gap-x-4 gap-y-6 lg:grid-cols-4">
                  {RADAR_GROUPS.map((g) => {
                    const pick = (r: NonNullable<PlayerCompareSide["ranking"]>) =>
                      g.keys === null
                        ? r.axes
                        : g.keys.flatMap((k) => r.metrics.filter((m) => m.key === k));
                    const axesA = pick(both.a.ranking!);
                    const axesB = pick(both.b.ranking!);
                    if (axesA.length < 3 || axesB.length < 3) return null;
                    return (
                      <section key={g.title} aria-label={g.sub}>
                        <h3 className="mb-1 flex items-center justify-center gap-1.5 text-sm text-muted">
                          <span>{g.title}</span>
                          <span className="section-sub">{g.sub}</span>
                        </h3>
                        <RadarChart
                          axes={axesA}
                          size={220}
                          pad={52}
                          padX={58}
                          labelRatio={1.18}
                          labelSize={11}
                          medianLabel={false}
                          values={false}
                          className="mx-auto h-auto w-full"
                          color="var(--blue-side)"
                          subject={both.a.profile.player.handle}
                          compare={{
                            axes: axesB,
                            color: "var(--red-side)",
                            subject: both.b.profile.player.handle,
                          }}
                        />
                      </section>
                    );
                  })}
                </div>
              </CompareSection>
            )}

            <CompareSection id="h2h-heading" title="Head-to-Head" sub="歷年交手">
              {c.versus && c.versus.meetings.games > 0 ? (
                <>
                  <ul>
                    <CompareRow
                      label="Games Won"
                      hint={`兩人在對面同場 ${c.versus.meetings.games} 局，其中同位置對線 ${c.versus.meetings.laneGames} 局`}
                      a={val(c.versus.meetings.aWins, String(c.versus.meetings.aWins))}
                      b={val(c.versus.meetings.bWins, String(c.versus.meetings.bWins))}
                    />
                    {c.versus.lane && (
                      <>
                        <CompareRow
                          label="Lane KDA"
                          hint="對線交手那幾局的 KDA"
                          a={val(kdaValue(c.versus.lane.mine.kda), kdaText(c.versus.lane.mine.kda))}
                          b={val(
                            kdaValue(c.versus.lane.theirs.kda),
                            kdaText(c.versus.lane.theirs.kda),
                          )}
                        />
                        <CompareRow
                          label="Lane DMG/m"
                          hint="對線交手那幾局的每分鐘傷害"
                          a={val(c.versus.lane.mine.dpm, c.versus.lane.mine.dpm?.toFixed(0) ?? "–")}
                          b={val(
                            c.versus.lane.theirs.dpm,
                            c.versus.lane.theirs.dpm?.toFixed(0) ?? "–",
                          )}
                        />
                      </>
                    )}
                  </ul>
                  {/* 每場加上賽事 Logo 與階段，同隊伍比對頁（使用者 2026-11-10，ADR-351）。 */}
                  <ul className="mx-auto mt-6 max-w-md divide-y divide-border/60 text-sm">
                    {c.versus.meetings.series.slice(0, 10).map((m) => {
                      const info = c.versus!.seriesInfo[m.seriesId];
                      return (
                        <li key={m.seriesId}>
                          <Link
                            href={`/series/${m.seriesId}`}
                            className="hover-glow grid grid-cols-[1.5rem_5.5rem_minmax(0,1fr)_auto] items-center gap-2 py-1.5"
                          >
                            {info ? (
                              <Tip label={info.competition.name} mode="float">
                                <CompetitionMark competition={info.competition} size={18} />
                              </Tip>
                            ) : (
                              <span />
                            )}
                            <span className="text-xs text-muted tabular-nums">
                              {m.scheduledAt.slice(0, 10)}
                            </span>
                            <span className="truncate text-xs text-muted">
                              {/* 賽事用 Logo 表示（使用者 2026-11-10），文字只留階段。 */}
                              {info?.stage ?? ""}
                            </span>
                            {/* 比分兩側是當時兩人所屬的隊伍 Logo（使用者 2026-11-10，ADR-352）。 */}
                            <span className="flex items-center gap-1 tabular-nums">
                              <TeamMark team={info?.aTeam ?? null} size={16} />
                              <span className={m.aWins > m.bWins ? "font-semibold" : "text-muted"}>
                                {m.aWins}
                              </span>
                              <span className="text-muted">–</span>
                              <span className={m.bWins > m.aWins ? "font-semibold" : "text-muted"}>
                                {m.bWins}
                              </span>
                              <TeamMark team={info?.bTeam ?? null} size={16} />
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <p className="flex justify-center">
                  <NoteTip label="兩人沒有在對面交手過" />
                </p>
              )}
            </CompareSection>
          </>
        )}
      </div>
    </PageShell>
  );
}

const POOL = 8;

/** 英雄池：最常用的在最外側；mirror（右側）整列反向，兩邊由外往內的順序相同（UI_DESIGN 第 17 條）。 */
function ChampionPool({
  side,
  other,
  mirror = false,
  shared,
  edges,
  show,
  version,
}: {
  side: PlayerCompareSide;
  /** 對面選手：拿手英雄的懸停說明對面為什麼弱（ADR-347）。 */
  other: PlayerCompareSide;
  mirror?: boolean;
  shared: Set<string>;
  /** 自己歷年拿手、對面很少選或表現不佳的英雄（切換的第二種）。 */
  edges: ChampionEdge[];
  /** 顯示哪一種：所選年份的英雄池，或歷年拿手英雄（ADR-350）。 */
  show: "pool" | "edges";
  version: string | null;
}) {
  const info = new Map(side.career.map((c) => [c.championId, c]));
  const me = side.profile.player.handle;
  const them = other.profile.player.handle;
  return (
    <div>
      {show === "pool" && (
        <ul className={`flex flex-wrap gap-2 ${mirror ? "flex-row-reverse" : ""}`}>
          {side.profile.champions.slice(0, POOL).map((ch) => (
            <li key={ch.championId} className="flex w-10 flex-col items-center">
              {ch.image && ch.slug && version ? (
                // 只框頭像，框的是對面常用英雄裡沒有的（使用者 2026-11-11，ADR-385，與原本相反）。
                <span
                  className={`flex overflow-hidden rounded ${shared.has(ch.championId) ? "" : "ring-1 ring-warn/60"}`}
                >
                  <ChampionIcon
                    slug={ch.slug}
                    version={version}
                    src={ch.image}
                    name={ch.name ?? ch.slug}
                    size={32}
                    note={`${side.profile.player.handle} · ${ch.games} G · ${ch.wins}–${ch.games - ch.wins}`}
                  />
                </span>
              ) : (
                <span className="size-8 rounded bg-surface-raised" />
              )}
              <span className="text-[0.625rem] leading-tight text-muted tabular-nums">
                {ch.games}G
              </span>
              <span className="text-[0.625rem] leading-tight text-muted tabular-nums">
                {ch.rate === null ? "" : `${Math.round(ch.rate * 100)}%`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {show === "edges" && edges.length > 0 && (
        // 歷年拿手、對面少選或表現差（ADR-347），改成切換的第二種後不再需要虛線區隔（ADR-350）。
        <ul
          aria-label={`${me} 的拿手英雄（${them} 少選或表現不佳）`}
          className={`flex flex-wrap gap-2 ${mirror ? "flex-row-reverse" : ""}`}
        >
          {edges.map((e) => {
            const ch = info.get(e.championId);
            const why =
              e.reason === "rare"
                ? e.theirGames === 0
                  ? `${them} 沒用過`
                  : `${them} 只用過 ${e.theirGames} 局`
                : `${them} ${e.theirGames} 局勝率 ${Math.round((e.theirWins / e.theirGames) * 100)}%`;
            return (
              <li key={e.championId} className="flex w-10 flex-col items-center rounded-md">
                {ch?.image && ch.slug && version ? (
                  <ChampionIcon
                    slug={ch.slug}
                    version={version}
                    src={ch.image}
                    name={ch.name ?? ch.slug}
                    size={32}
                    note={`${me} 歷年 ${e.games} G · ${e.wins}–${e.games - e.wins}；${why}`}
                  />
                ) : (
                  <span className="size-8 rounded bg-surface-raised" />
                )}
                <span className="text-[0.625rem] leading-tight text-muted tabular-nums">
                  {e.games}G
                </span>
                <span className="text-[0.625rem] leading-tight text-muted tabular-nums">
                  {Math.round((e.wins / e.games) * 100)}%
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function soloqValue(s: PlayerCompareSide): CompareValue {
  if (!s.soloq?.tier) return val(null, "–");
  // 段位用官方徽章表示（比照 Pro SoloQ 表，使用者 2026-11-11，ADR-386），文字只留分級與 LP，完整段位放懸停。
  return {
    value: rankScore(s.soloq),
    // 有分級時「I」一行、LP 放下方小字；Master 以上沒有分級，主行只有徽章，分數與 LP 都在下方（使用者 2026-11-11）。
    ...(s.soloq.division
      ? { display: s.soloq.division, sub: `${s.soloq.lp ?? 0} LP` }
      : { display: "", sub: `${s.soloq.lp ?? 0} LP` }),
    icon: <RankEmblem tier={s.soloq.tier} height={18} />,
    title: `${tierLabel(s.soloq.tier, s.soloq.division)} ${s.soloq.lp ?? 0} LP`,
  };
}

function PlayerHead({
  side,
  align,
  picker,
}: {
  side: PlayerCompareSide | null;
  align: "left" | "right";
  /** 換人選單：有選手時以照片為按鈕，沒有時是「Choose a player」。 */
  picker: React.ReactNode;
}) {
  if (!side)
    return <div className={`flex ${align === "right" ? "justify-end" : ""}`}>{picker}</div>;
  const p = side.profile;
  const role = p.role && p.role !== "sub" && p.role !== "coach" ? p.role : null;
  return (
    <div
      className={`flex items-center gap-3 ${align === "right" ? "flex-row-reverse text-right" : ""}`}
    >
      {picker}
      <Link href={`/players/${p.player.id}`} className="min-w-0 hover:text-accent">
        <span
          className={`flex items-center gap-1.5 text-lg font-semibold ${align === "right" ? "flex-row-reverse" : ""} ${align === "left" ? "text-blue-side" : "text-red-side"}`}
        >
          <span className="truncate">{p.player.handle}</span>
          {role && <RoleIcon role={role} size={16} />}
        </span>
        <span
          className={`flex items-center gap-1.5 text-xs text-muted ${align === "right" ? "flex-row-reverse" : ""}`}
        >
          <TeamMark team={p.team} size={14} />
          <span className="truncate">
            {/* 右側鏡像：位置在前、隊名靠 Logo（使用者 2026-11-10）。 */}
            {(align === "right"
              ? [role ? roleName(role, "en") : null, p.team?.name]
              : [p.team?.name, role ? roleName(role, "en") : null]
            )
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
      </Link>
    </div>
  );
}

/** 數字表的列首：選手照片＋名稱，連到選手頁。 */
function SideLabel({ side }: { side: PlayerCompareSide }) {
  return (
    <Link
      href={`/players/${side.profile.player.id}`}
      className="hover-glow flex items-center gap-2"
    >
      <PlayerPhoto playerId={side.profile.player.id} size={24} cutout />
      <span className="truncate">{side.profile.player.handle}</span>
    </Link>
  );
}
