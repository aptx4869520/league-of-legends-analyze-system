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
import { RoleIcon } from "@/features/common/viz";
import { ComparePicker } from "@/features/compare/compare-picker";
import { CompareRow, CompareSection, type CompareValue } from "@/features/compare/compare-row";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell } from "@/features/shell/page-shell";
import { championImageUrl } from "@/lib/catalog/images";
import {
  compareChampions,
  type ChampionCompareSide,
} from "@/server/services/compare/compare-service";
import { Missing } from "@/features/common/missing";

export const metadata: Metadata = { title: "Compare Champions · Wardlight" };

/** 兩隻英雄比對（ADR-200）：/compare/champions?a=Ahri&b=Syndra&y=2026 */
export default function CompareChampionsPage(props: PageProps<"/compare/champions">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <PageSkeleton className="" />
        </PageShell>
      }
    >
      <CompareChampions {...props} />
    </Suspense>
  );
}

const pct = (r: number | null | undefined) =>
  r === null || r === undefined ? "–" : `${(r * 100).toFixed(1)}%`;
const num = (v: number | null | undefined, d = 1) =>
  v === null || v === undefined ? "–" : v.toFixed(d);
const signed = (v: number | null | undefined) =>
  v === null || v === undefined ? "–" : `${v > 0 ? "+" : ""}${Math.round(v)}`;
const val = (value: number | null | undefined, display: string): CompareValue => ({
  value: value ?? null,
  display,
});

/** 基本屬性（Data Dragon `stats` 的鍵）：沒有絕對的好壞，不分領先方。 */
const BASE_STATS: Array<{ key: string; label: string; digits?: number }> = [
  { key: "hp", label: "HP" },
  { key: "hpperlevel", label: "HP / Lv" },
  { key: "armor", label: "Armor" },
  { key: "spellblock", label: "MR" },
  { key: "attackdamage", label: "AD" },
  { key: "attackspeed", label: "AS", digits: 3 },
  { key: "attackrange", label: "Range" },
  { key: "movespeed", label: "MS" },
];

async function CompareChampions({ searchParams }: PageProps<"/compare/champions">) {
  await connection();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const c = compareChampions({ a: str(sp.a), b: str(sp.b), year: Number(sp.y) || null });
  const params: Record<string, string> = {};
  if (c.a) params.a = c.a.champion.slug;
  if (c.b) params.b = c.b.champion.slug;
  if (c.year !== null) params.y = String(c.year);
  const href = (p: Record<string, string | null>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...p })) if (v) q.set(k, v);
    return `/compare/champions?${q.toString()}`;
  };
  const both = c.a && c.b ? { a: c.a, b: c.b } : null;
  // 點英雄頭像開啟換英雄清單（使用者 2026-11-10，ADR-337）；頭像用單純圖片（ChampionIcon 有懸停卡片與連結，不能放進按鈕）。
  const picker = (side: "a" | "b") => {
    const chosen = side === "a" ? c.a : c.b;
    return (
      <ComparePicker
        options={c.options}
        side={side}
        current={chosen?.champion.name ?? null}
        base="/compare/champions"
        params={params}
        placeholder="Choose a champion"
        trigger={
          chosen && c.version ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={championImageUrl(c.version, chosen.champion.image)}
              alt=""
              width={52}
              height={52}
              className="size-13 rounded-lg"
            />
          ) : chosen ? (
            <span className="px-1 text-sm">{chosen.champion.name}</span>
          ) : undefined
        }
      />
    );
  };
  const row = (
    label: string,
    pick: (s: ChampionCompareSide) => CompareValue,
    opts: { hint?: string; lowerIsBetter?: boolean; neutral?: boolean } = {},
  ) => both && <CompareRow label={label} a={pick(both.a)} b={pick(both.b)} {...opts} />;

  return (
    <PageShell>
      <h1 className="sr-only">Compare Champions</h1>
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
          <ChampionHead side={c.a} align="left" picker={picker("a")} />
          <div className="flex justify-center">
            {both && (
              <Tip label="Swap：左右對調" mode="float">
                <Link
                  href={href({ a: both.b.champion.slug, b: both.a.champion.slug })}
                  aria-label="Swap"
                  className="hover-glow flex rounded-full p-1.5 text-muted"
                >
                  <ArrowLeftRight size={15} aria-hidden="true" />
                </Link>
              </Tip>
            )}
          </div>
          <ChampionHead side={c.b} align="right" picker={picker("b")} />
        </header>

        {!both ? (
          <p className="flex justify-center py-10">
            <NoteTip label="選兩隻英雄開始比對（可以從英雄數據表勾選，或在英雄頁按 Compare）。" />
          </p>
        ) : (
          <>
            <CompareSection
              id="overview-heading"
              title="Overview"
              sub={`${c.year ?? ""} 職業賽數據`}
            >
              <ul>
                {row("Picks", (s) => val(s.stat?.picks, String(s.stat?.picks ?? 0)), {
                  hint: "選用次數",
                })}
                {row("Bans", (s) => val(s.stat?.bans, String(s.stat?.bans ?? 0)), {
                  hint: "禁用次數",
                })}
                {row("Presence", (s) => val(s.stat?.presence, pct(s.stat?.presence)), {
                  hint: "出場率（Fearless：被選、被禁，或被同系列前面的局選走而鎖定）占有選角資料的局數",
                })}
                {row(
                  "WR",
                  (s) =>
                    s.stat
                      ? {
                          value: s.stat.winRate.rate,
                          display: pct(s.stat.winRate.rate),
                          sub: `${s.stat.wins}W`,
                        }
                      : val(null, "–"),
                  { hint: "勝率與勝場（樣本少時僅供參考）" },
                )}
                {row("KDA", (s) => val(s.perf?.kda, num(s.perf?.kda)), {
                  hint: "(擊殺＋助攻)／死亡",
                })}
                {row("KP%", (s) => val(s.perf?.kp, pct(s.perf?.kp)), { hint: "擊殺參與率" })}
                {row("Lane WR", (s) => val(s.perf?.laneWinRate, pct(s.perf?.laneWinRate)), {
                  hint: "15 分鐘對位經濟領先的比例",
                })}
                {row("GD@15", (s) => val(s.perf?.gd15, signed(s.perf?.gd15)), {
                  hint: "15 分鐘對位經濟差",
                })}
                {row("CSD@15", (s) => val(s.perf?.csd15, num(s.perf?.csd15)), {
                  hint: "15 分鐘對位補刀差",
                })}
                {row("DPM", (s) => val(s.perf?.dpm, num(s.perf?.dpm, 0)), { hint: "每分鐘傷害" })}
                {row("DMG%", (s) => val(s.perf?.damageShare, pct(s.perf?.damageShare)), {
                  hint: "傷害占全隊比例",
                })}
                {row("GPM", (s) => val(s.perf?.gpm, num(s.perf?.gpm, 0)), { hint: "每分鐘經濟" })}
                {row("CSM", (s) => val(s.perf?.cspm, num(s.perf?.cspm)), { hint: "每分鐘補刀" })}
                {row("VSPM", (s) => val(s.perf?.vspm, num(s.perf?.vspm, 2)), {
                  hint: "每分鐘視野分數",
                })}
                {row("DTPM", (s) => val(s.perf?.dtpm, num(s.perf?.dtpm, 0)), {
                  hint: "每分鐘承受傷害（沒有好壞方向，不分領先）",
                  neutral: true,
                })}
              </ul>
            </CompareSection>

            {both.a.radar && both.b.radar && (
              <CompareSection
                id="radar-heading"
                title="Profile"
                sub="數據輪廓"
                aside={
                  <InfoTip
                    label={`百分位：與 ${c.year ?? ""} 年被選至少 5 次的 ${c.peers} 隻英雄比較。懸停看兩隻英雄的數值與名次。`}
                  />
                }
              >
                <div className="mx-auto max-w-md">
                  <RadarChart
                    axes={both.a.radar}
                    size={220}
                    pad={52}
                    padX={90}
                    labelRatio={1.2}
                    labelSize={12}
                    medianLabel={false}
                    values={false}
                    className="h-auto w-full"
                    color="var(--blue-side)"
                    subject={both.a.champion.name}
                    compare={{
                      axes: both.b.radar,
                      color: "var(--red-side)",
                      subject: both.b.champion.name,
                    }}
                  />
                </div>
              </CompareSection>
            )}

            <CompareSection id="matchup-heading" title="Matchup" sub="同路對位">
              {c.matchup && c.matchup.games > 0 ? (
                <ul>
                  <CompareRow
                    label="Lane Wins"
                    hint={`${c.year ?? ""} 兩隻英雄在同一路線正面對上 ${c.matchup.games} 局`}
                    a={val(c.matchup.wins, String(c.matchup.wins))}
                    b={val(
                      c.matchup.games - c.matchup.wins,
                      String(c.matchup.games - c.matchup.wins),
                    )}
                  />
                </ul>
              ) : (
                <p className="flex justify-center">
                  <NoteTip label="這段期間兩隻英雄沒有在同一路線對上過" />
                </p>
              )}
            </CompareSection>

            <CompareSection id="players-heading" title="Top Players" sub="最常使用的選手">
              <div className="grid grid-cols-2 gap-6">
                <PlayerList side={both.a} align="right" />
                <PlayerList side={both.b} align="left" />
              </div>
            </CompareSection>

            <CompareSection id="base-heading" title="Base Stats" sub="基本屬性（1 級）">
              <ul>
                {BASE_STATS.map((s) => (
                  <CompareRow
                    key={s.key}
                    label={s.label}
                    neutral
                    a={val(
                      both.a.champion.stats[s.key],
                      num(both.a.champion.stats[s.key], s.digits ?? 0),
                    )}
                    b={val(
                      both.b.champion.stats[s.key],
                      num(both.b.champion.stats[s.key], s.digits ?? 0),
                    )}
                  />
                ))}
              </ul>
            </CompareSection>
          </>
        )}
      </div>
    </PageShell>
  );
}

function ChampionHead({
  side,
  align,
  picker,
}: {
  side: ChampionCompareSide | null;
  align: "left" | "right";
  /** 換英雄選單：有英雄時以頭像為按鈕，沒有時是「Choose a champion」。 */
  picker: React.ReactNode;
}) {
  if (!side)
    return <div className={`flex ${align === "right" ? "justify-end" : ""}`}>{picker}</div>;
  const ch = side.champion;
  const roles = (side.stat?.roles ?? []).filter((r) => r.picks > 0).slice(0, 2);
  return (
    <div
      className={`flex items-center gap-3 ${align === "right" ? "flex-row-reverse text-right" : ""}`}
    >
      {picker}
      <Link href={`/champions/${ch.slug}`} className="min-w-0 hover:text-accent">
        <span
          className={`flex items-center gap-1.5 text-lg font-semibold ${align === "right" ? "flex-row-reverse" : ""} ${align === "left" ? "text-blue-side" : "text-red-side"}`}
        >
          <span className="truncate">{ch.name}</span>
          {roles.map((r) => (
            <RoleIcon key={r.role} role={r.role} size={15} />
          ))}
        </span>
        <span className="block truncate text-xs text-muted">{ch.title}</span>
      </Link>
    </div>
  );
}

/** 最常使用的選手：鏡像，左邊靠右對齊。 */
function PlayerList({ side, align }: { side: ChampionCompareSide; align: "left" | "right" }) {
  if (side.players.length === 0)
    return (
      <p className={`flex ${align === "right" ? "justify-end" : ""}`}>
        <NoteTip label="這段期間沒有職業選手使用" />
      </p>
    );
  return (
    <ul className="divide-y divide-border/40 text-sm">
      {side.players.map((p) => {
        const rate = p.games > 0 ? p.wins / p.games : null;
        return (
          <li key={p.playerId}>
            <Link
              href={`/players/${p.playerId}`}
              className={`flex items-center gap-2 py-1.5 hover:text-accent ${align === "right" ? "flex-row-reverse text-right" : ""}`}
            >
              <TeamMark team={p.team} size={18} />
              <span className="min-w-0 flex-1 truncate">{p.handle}</span>
              <span className="text-xs text-muted tabular-nums">
                {p.games}G · {rate === null ? <Missing inline /> : `${Math.round(rate * 100)}%`}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
