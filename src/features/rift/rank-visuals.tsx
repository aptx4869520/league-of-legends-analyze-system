"use client";

/**
 * Rank 分頁的兩個主視覺（使用者 2026-11-11，ADR-394）：
 * - TierCards：10 張直式段位卡（參考用戶端排位獎勵頁）。外框依段位金屬色漸層、頂端放官方小徽記，
 *   平常半亮，懸停時外框全亮、內側透出段位色光、徽章微微上浮。
 * - DistributionChart：段位色金屬漸層的直條圖（參考官方 Ranked Changes 分布圖），可切換伺服器；
 *   懸停直條顯示各分級占比。懸停卡片時對應的直條一起亮起，反之亦然。
 */
import { useMemo, useState } from "react";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { RIOT_PLATFORMS, type RiotPlatform } from "@/lib/config/riot";
import { mergeRegions, summarizeDistribution, type TierSummary } from "@/lib/ranked/distribution";
import {
  DISTRIBUTION_SOURCE,
  TIER_COLORS,
  TIER_INTROS,
  TIERS,
  type RankedTier,
} from "@/lib/ranked/ranked-rules";
import type { RankDistributionFile } from "@/server/services/rankings/rank-distribution-service";

const ROMAN = ["", "I", "II", "III", "IV"];
const pct = (v: number) => (v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3));
const int = (v: number) => v.toLocaleString("en-US");
/** 台北時間「11/11 12:20」；自己算，伺服器與瀏覽器輸出才一致。 */
const dateTime = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 8 * 3600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${hm}`;
};
const nameOf = (id: RankedTier) => TIERS.find((t) => t.id === id)!.name;
const platformCode = (id: string) =>
  RIOT_PLATFORMS.find((p) => p.id === id)?.label.match(/（(.+)）/)?.[1] ?? id;

/** 沒有 OP.GG 快取時退回內建的第三方快照（只有段位層級）。 */
function fallbackSummary(): { total: number; tiers: TierSummary[] } {
  return {
    total: 0,
    tiers: TIERS.map((t) => ({
      tier: t.id,
      players: 0,
      share: t.share,
      topShare: t.topShare,
      divisions: [],
    })),
  };
}

export function useRankDistribution(file: RankDistributionFile | null) {
  const [region, setRegion] = useState<"all" | RiotPlatform>("all");
  const summary = useMemo(() => {
    if (!file || file.regions.length === 0) return fallbackSummary();
    const picked =
      region === "all" ? file.regions : file.regions.filter((r) => r.platform === region);
    return summarizeDistribution(mergeRegions(picked.map((r) => r.rows)));
  }, [file, region]);
  return { region, setRegion, summary };
}

/* ---------------- 段位卡 ---------------- */

export function TierCards({
  summary,
  hovered,
  active,
  onHover,
  onSelect,
}: {
  summary: { tiers: TierSummary[] };
  hovered: RankedTier | null;
  /** 手機點按選中的段位（ADR-397）：沒有懸停時這張卡維持亮起。 */
  active: RankedTier | null;
  onHover: (t: RankedTier | null) => void;
  onSelect: (t: RankedTier) => void;
}) {
  return (
    <ul className="grid grid-cols-5 gap-2 lg:grid-cols-10 lg:gap-3">
      {TIERS.map((t) => {
        const [light, dark] = TIER_COLORS[t.id];
        const s = summary.tiers.find((x) => x.tier === t.id);
        const on = hovered ? hovered === t.id : active === t.id;
        return (
          <li
            key={t.id}
            onPointerEnter={(e) => e.pointerType !== "touch" && onHover(t.id)}
            onPointerLeave={(e) => e.pointerType !== "touch" && onHover(null)}
            // 桌機只跟著懸停、移開就恢復（使用者 2026-11-11：取消停在最後選取的，ADR-397）。
            // 手機沒有懸停：點按選中、再點一次取消。
            onPointerUp={(e) => e.pointerType === "touch" && onSelect(t.id)}
            className="group relative isolate flex min-w-0 cursor-pointer flex-col items-center px-1 pt-5 pb-3 sm:pt-7 sm:pb-4"
          >
            {/* 不放底色（使用者 2026-11-11，ADR-398）。懸停時只有一團沒有邊緣的同色系柔光，
                慢慢呼吸（Tailwind animate-pulse，不另加全域 CSS）。 */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -inset-3 -z-10 rounded-full blur-2xl transition-opacity duration-500 ${on ? "animate-pulse opacity-100" : "opacity-0"}`}
              style={{
                background: `radial-gradient(closest-side, ${light}88, ${dark}55 55%, transparent)`,
              }}
            />
            {/* 懸停說明卡：疊在整張卡上的感應區（Tip 是行內元素，包住內容會改變版面）。 */}
            <Tip
              label={`${t.name}：${TIER_INTROS[t.id]}`}
              mode="float"
              className="!absolute inset-0 z-10"
              card={
                <span className="flex w-72 gap-3 py-1">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 本機的官方段位徽章 */}
                  <img
                    src={`/ranked-emblems/${t.id}.webp`}
                    alt=""
                    className="h-8 w-auto shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold" style={{ color: light }}>
                      {t.name}
                    </span>
                    <span className="mt-1 block leading-relaxed">
                      <HighlightNumbers text={TIER_INTROS[t.id]} />
                    </span>
                  </span>
                </span>
              }
            >
              <span />
            </Tip>
            {/* 頂端飾：官方小徽記（卡片外框已移除，使用者 2026-11-11，ADR-397）。 */}
            {/* eslint-disable-next-line @next/next/no-img-element -- 本機的官方小段位徽記 SVG */}
            <img
              src={`/ranked-mini-crests/${t.id}.svg`}
              alt=""
              aria-hidden="true"
              className={`absolute -top-2 left-1/2 h-4 w-auto -translate-x-1/2 transition duration-300 sm:h-5 ${on ? "brightness-125" : "opacity-80"}`}
              style={on ? { filter: `drop-shadow(0 0 6px ${light})` } : undefined}
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- 本機的官方段位徽章 */}
            <img
              src={`/ranked-emblems/${t.id}.webp`}
              alt=""
              aria-hidden="true"
              className={`relative h-9 w-auto transition duration-300 sm:h-14 ${on ? "-translate-y-1 scale-105" : ""}`}
              style={{
                filter: `drop-shadow(0 4px ${on ? 14 : 8}px ${on ? light + "88" : "rgb(0 0 0 / 0.5)"})`,
              }}
            />
            <span className="relative mt-2 w-full truncate text-center text-[11px] font-semibold sm:text-sm">
              {t.name}
            </span>
            <span className="relative mt-0.5 hidden text-[11px] text-muted sm:block">
              {t.divisions ? "IV · III · II · I" : "LP"}
            </span>
            {s && (
              <span className="relative mt-1.5 text-[10px] whitespace-nowrap text-muted tabular-nums sm:text-xs">
                Top <span className="text-foreground/90">{pct(s.topShare)}%</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------- 分布圖 ---------------- */

export function DistributionChart({
  file,
  region,
  setRegion,
  summary,
  hovered,
  onHover,
  heading,
}: {
  file: RankDistributionFile | null;
  region: "all" | RiotPlatform;
  setRegion: (r: "all" | RiotPlatform) => void;
  summary: { total: number; tiers: TierSummary[] };
  hovered: RankedTier | null;
  onHover: (t: RankedTier | null) => void;
  heading: (tip: React.ReactNode, extra: React.ReactNode) => React.ReactNode;
}) {
  const live = !!file && file.regions.length > 0;
  const times = live ? [...new Set(file.regions.map((r) => dateTime(r.fetchedAt)))] : [];
  const tip = live
    ? `來源：OP.GG 段位統計（公開網頁，個人非商用），各伺服器取得時間 ${times.join("、")}（台北）。Riot 沒有公開段位分布；All 是本站 ${file.regions.length} 個伺服器加總，共 ${int(summary.total)} 名有段位的單雙排玩家。懸停直條看各分級占比。`
    : `目前沒有 OP.GG 快取（npm run sync:rank-distribution），改用 ${DISTRIBUTION_SOURCE.name} ${DISTRIBUTION_SOURCE.asOf} 的快照，只有段位層級。`;
  const max = Math.max(...summary.tiers.map((t) => t.share), 1);
  // 刻度每 5%，頂端取比最高值大的下一個 5 的倍數（參考官方分布圖）。
  const scale = Math.ceil(max / 5) * 5;
  const ticks = Array.from({ length: scale / 5 + 1 }, (_, i) => i * 5);
  const peak = summary.tiers.reduce((a, b) => (b.share > a.share ? b : a), summary.tiers[0]);
  const regions: Array<"all" | RiotPlatform> = live
    ? ["all", ...file.regions.map((r) => r.platform)]
    : [];

  return (
    <section aria-label="段位分布">
      {heading(
        live ? <InfoTip label={tip} /> : <NoteTip label={tip} />,
        regions.length > 0 && (
          <nav
            aria-label="伺服器"
            className="ml-auto flex flex-wrap items-center gap-x-2.5 text-xs"
          >
            {regions.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegion(r)}
                aria-pressed={region === r}
                className={`transition ${region === r ? "glow-on text-foreground" : "hover-glow text-muted"}`}
              >
                {r === "all" ? "All" : platformCode(r)}
              </button>
            ))}
          </nav>
        ),
      )}
      <div className="relative h-56 pl-8 sm:h-64">
        {/* 刻度線與左側百分比。 */}
        {ticks.map((v) => (
          <span
            key={v}
            aria-hidden="true"
            className="absolute right-0 left-8 border-t border-border/40"
            style={{ bottom: `${(v / scale) * 100}%` }}
          >
            <span className="absolute -top-2 -left-8 w-6 text-right text-[10px] text-muted tabular-nums">
              {v}%
            </span>
          </span>
        ))}
        <ol className="relative flex h-full items-end gap-1 sm:gap-3">
          {summary.tiers.map((t) => {
            const [light, dark] = TIER_COLORS[t.tier];
            const on = hovered === t.tier;
            const isPeak = t.tier === peak?.tier;
            const breakdown =
              t.divisions.length > 1
                ? `${nameOf(t.tier)}：${[...t.divisions]
                    .reverse()
                    .map((d) => `${ROMAN[d.division]} ${pct(d.share)}%`)
                    .join("、")}；前 ${pct(t.topShare)}%`
                : `${nameOf(t.tier)}：${pct(t.share)}%${t.players ? `（${int(t.players)} 人）` : ""}；前 ${pct(t.topShare)}%`;
            return (
              <li
                key={t.tier}
                className="flex h-full min-w-0 flex-1 items-end justify-center"
                onPointerEnter={() => onHover(t.tier)}
                onPointerLeave={() => onHover(null)}
              >
                {/* 直條直接放在欄內（百分比高度以整欄＝刻度高度為準）；數字貼在直條頂端。
                    Tip 是行內元素、包住直條會讓百分比高度失效，所以改成疊在直條上的絕對定位感應區。 */}
                <span
                  className="relative block w-full max-w-12 transition duration-300"
                  style={{
                    height: `${(t.share / scale) * 100}%`,
                    minHeight: 2,
                    // 金屬感：左右暗、中間亮，再疊一層由下往上的段位暗色（參考官方分布圖）。
                    background: `linear-gradient(90deg, ${dark}, ${light} 45%, ${light}cc 55%, ${dark}), linear-gradient(0deg, ${dark}, transparent)`,
                    backgroundBlendMode: "multiply",
                    boxShadow: on
                      ? `0 0 18px -2px ${light}aa, inset 0 1px 0 ${light}`
                      : `inset 0 1px 0 ${light}88`,
                    opacity: hovered && !on ? 0.55 : 1,
                  }}
                >
                  <span
                    className={`absolute bottom-full left-1/2 mb-1 -translate-x-1/2 text-[10px] whitespace-nowrap tabular-nums sm:text-xs ${t.share < 1 ? "hidden sm:inline" : ""} ${isPeak ? "font-semibold text-accent" : on ? "text-foreground" : "text-muted"}`}
                  >
                    {pct(t.share)}%
                  </span>
                  <Tip
                    label={breakdown}
                    mode="float"
                    nowrap
                    className="!absolute -inset-x-1 -top-6 bottom-0"
                  >
                    <span />
                  </Tip>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      {/* 底部段位標籤：徽章＋名稱（手機只留徽章）。 */}
      <ol className="mt-2 flex gap-1 pl-8 sm:gap-3">
        {summary.tiers.map((t) => (
          <li key={t.tier} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- 本機的官方段位徽章 */}
            <img
              src={`/ranked-emblems/${t.tier}.webp`}
              alt=""
              aria-hidden="true"
              className="h-4 w-auto sm:h-5"
            />
            <span className="hidden w-full truncate text-center text-[10px] text-muted sm:block">
              {nameOf(t.tier)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
