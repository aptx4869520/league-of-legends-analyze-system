"use client";

/**
 * Rank 分頁的「舞台」（使用者 2026-11-11，ADR-396）：
 * - RankFrame：整個 Rank 內容區的外框與底圖。外框跟著目前段位換色（10 層各段位外框疊在一起交叉淡入，
 *   border-image 本身不能做漸變）；只跟著目前懸停（手機點按）的段位，其他時候中性灰（ADR-397）。底圖是用戶端排位背景
 *   （split-start-background）加上段位色的光暈。
 * - HeroBackdrop：段位卡後方正中央的半透明發光大徽章，加 SVG 閃電（換段位時連閃一陣，平常每幾秒閃一下；
 *   不在畫面內時停止）。
 * - TierDetail：目前段位的詳情（大徽章、占比、各分級、規則摘要、頂尖段位的各伺服器門檻範圍）。
 */
import { useEffect, useRef, useState } from "react";
import { RIOT_PLATFORMS } from "@/lib/config/riot";
import type { TierSummary } from "@/lib/ranked/distribution";
import { TIER_COLORS, TIERS, tierFacts, type RankedTier } from "@/lib/ranked/ranked-rules";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import type { ApexCutoffsFile } from "@/server/services/rankings/apex-cutoffs-service";

const NEUTRAL: readonly [string, string] = ["#8a8f98", "#2a2d33"];
const ROMAN = ["", "I", "II", "III", "IV"];
const pct = (v: number) => (v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3));
const int = (v: number) => v.toLocaleString("en-US");
const platformCode = (id: string) =>
  RIOT_PLATFORMS.find((p) => p.id === id)?.label.match(/（(.+)）/)?.[1] ?? id;

/* ---------------- 外框與底圖 ---------------- */

function FrameLayer({ colors, on }: { colors: readonly [string, string]; on: boolean }) {
  const [light, dark] = colors;
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${on ? "opacity-100" : "opacity-0"}`}
    >
      <span
        className="absolute inset-0"
        style={{
          border: "1px solid transparent",
          borderImage: `linear-gradient(180deg, ${light}, ${dark} 30%, ${dark} 70%, ${light}) 1`,
          boxShadow: `inset 0 0 60px -30px ${light}`,
        }}
      />
      {(
        [
          "left-0 top-0 border-l-2 border-t-2",
          "right-0 top-0 border-r-2 border-t-2",
          "left-0 bottom-0 border-b-2 border-l-2",
          "right-0 bottom-0 border-r-2 border-b-2",
        ] as const
      ).map((pos) => (
        <span key={pos} className={`absolute size-4 ${pos}`} style={{ borderColor: light }} />
      ))}
      {/* 上緣中央的短亮線，呼應用戶端卡框頂端的飾條。 */}
      <span
        className="absolute top-0 left-1/2 h-px w-40 -translate-x-1/2"
        style={{ background: `linear-gradient(90deg, transparent, ${light}, transparent)` }}
      />
    </span>
  );
}

export function RankFrame({
  tier,
  children,
}: {
  tier: RankedTier | null;
  children: React.ReactNode;
}) {
  const [light] = tier ? TIER_COLORS[tier] : NEUTRAL;
  return (
    <div className="relative isolate px-3 pt-8 pb-6 sm:px-6">
      {/* 底圖：用戶端排位背景（深藍光暈），壓暗；上方再疊段位色的大光暈，換段位時漸變。 */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-cover bg-top opacity-50"
        style={{ backgroundImage: "url(/ranked-bg/split-start.webp)" }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 transition-[background] duration-700"
        style={{
          background: `radial-gradient(ellipse 70% 40% at 50% 0%, ${light}22, transparent 70%), linear-gradient(180deg, transparent 40%, var(--background) 100%)`,
        }}
      />
      <FrameLayer colors={NEUTRAL} on={!tier} />
      {TIERS.map((t) => (
        <FrameLayer key={t.id} colors={TIER_COLORS[t.id]} on={tier === t.id} />
      ))}
      {/* 頂端飾：目前段位的小徽記壓在外框上緣。 */}
      {tier && (
        // eslint-disable-next-line @next/next/no-img-element -- 本機的官方小段位徽記 SVG
        <img
          key={tier}
          src={`/ranked-mini-crests/${tier}.svg`}
          alt=""
          aria-hidden="true"
          className="absolute -top-3 left-1/2 h-6 w-auto -translate-x-1/2 bg-background px-1.5"
          style={{ filter: `drop-shadow(0 0 6px ${light})` }}
        />
      )}
      {children}
    </div>
  );
}

/* ---------------- 閃電 ---------------- */

/** 從中心往外的鋸齒折線（座標 0–100）；每段隨機偏移，分叉一條短支線。 */
function bolt(): string[] {
  const angle = Math.random() * Math.PI * 2;
  const len = 18 + Math.random() * 14;
  const steps = 7;
  let x = 50 + Math.cos(angle) * 12;
  let y = 50 + Math.sin(angle) * 12;
  const main = [`M${x.toFixed(1)},${y.toFixed(1)}`];
  let branch = "";
  for (let i = 1; i <= steps; i++) {
    const d = (len / steps) * (0.8 + Math.random() * 0.4);
    const a = angle + (Math.random() - 0.5) * 0.9;
    x += Math.cos(a) * d;
    y += Math.sin(a) * d;
    main.push(`L${x.toFixed(1)},${y.toFixed(1)}`);
    if (i === 3) {
      const b = a + (Math.random() > 0.5 ? 0.8 : -0.8);
      branch = `M${x.toFixed(1)},${y.toFixed(1)} L${(x + Math.cos(b) * 8).toFixed(1)},${(y + Math.sin(b) * 8).toFixed(1)} L${(x + Math.cos(b) * 14).toFixed(1)},${(y + Math.sin(b) * 13).toFixed(1)}`;
    }
  }
  return [main.join(" "), branch];
}

function Lightning({ color, burstKey }: { color: string; burstKey: string }) {
  const [paths, setPaths] = useState<string[]>([]);
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    let visible = true;
    const timers: number[] = [];
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    if (ref.current) io.observe(ref.current);
    /** 一陣閃：連續幾格重畫 2–3 條閃電，最後清掉。 */
    const burst = (frames: number) => {
      for (let f = 0; f < frames; f++)
        timers.push(
          window.setTimeout(() => {
            if (!visible) return;
            const n = 2 + Math.floor(Math.random() * 2);
            setPaths(Array.from({ length: n }, bolt).flat());
          }, f * 70),
        );
      timers.push(window.setTimeout(() => setPaths([]), frames * 70 + 60));
    };
    timers.push(window.setTimeout(() => burst(7), 0));
    const loop = () => {
      timers.push(
        window.setTimeout(
          () => {
            burst(3 + Math.floor(Math.random() * 3));
            loop();
          },
          2600 + Math.random() * 2400,
        ),
      );
    };
    loop();
    return () => {
      timers.forEach((t) => clearTimeout(t));
      io.disconnect();
    };
  }, [burstKey]);
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      viewBox="0 0 100 100"
      // 等比例（不拉伸）：閃電只在大徽章周圍的正方形範圍內，不會橫掃到兩側的段位卡。
      preserveAspectRatio="xMidYMid meet"
      className="pointer-events-none absolute inset-0 size-full opacity-80"
      style={{ filter: `drop-shadow(0 0 3px ${color}) drop-shadow(0 0 8px ${color})` }}
    >
      {paths.map((d, i) =>
        d ? (
          <path
            key={i}
            d={d}
            fill="none"
            stroke="#ffffff"
            strokeWidth={i % 2 ? 0.25 : 0.45}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            opacity={i % 2 ? 0.7 : 1}
          />
        ) : null,
      )}
    </svg>
  );
}

/* ---------------- 中央發光大徽章 ---------------- */

export function HeroBackdrop({ tier }: { tier: RankedTier | null }) {
  const imgRef = useRef<HTMLImageElement>(null);
  // 光暈呼吸：Web Animations API，不需要另加全域 CSS。
  useEffect(() => {
    const anim = imgRef.current?.animate(
      [
        { opacity: 0.16, transform: "scale(1)" },
        { opacity: 0.28, transform: "scale(1.03)" },
        { opacity: 0.16, transform: "scale(1)" },
      ],
      { duration: 3600, iterations: Infinity, easing: "ease-in-out" },
    );
    return () => anim?.cancel();
  }, [tier]);
  if (!tier) return null;
  const [light] = TIER_COLORS[tier];
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-1/2 -z-10 mx-auto aspect-[1.6] w-[min(46rem,100%)] -translate-y-1/2"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- 本機的官方段位大徽章 */}
      <img
        ref={imgRef}
        key={tier}
        src={`/ranked-emblems/large/${tier}.webp`}
        alt=""
        className="absolute inset-0 m-auto h-full w-auto object-contain"
        style={{ filter: `drop-shadow(0 0 40px ${light}) blur(0.5px)` }}
      />
      <Lightning color={light} burstKey={tier} />
    </div>
  );
}

/* ---------------- 段位詳情 ---------------- */

export function TierDetail({
  tier,
  summary,
  cutoffs,
}: {
  tier: RankedTier;
  summary: { tiers: TierSummary[] };
  cutoffs: ApexCutoffsFile | null;
}) {
  const info = TIERS.find((t) => t.id === tier)!;
  const [light, dark] = TIER_COLORS[tier];
  const s = summary.tiers.find((x) => x.tier === tier);
  const facts = tierFacts(tier);
  // 頂尖段位：各伺服器目前的門檻範圍（最低與最高的伺服器）。
  const ladder = tier === "challenger" || tier === "grandmaster" ? tier : null;
  const range = (() => {
    if (!ladder || !cutoffs) return null;
    const rows = cutoffs.platforms
      .map((p) => ({ code: platformCode(p.platform), lp: p[ladder].minLp }))
      .filter((r): r is { code: string; lp: number } => r.lp !== null)
      .sort((a, b) => a.lp - b.lp);
    if (rows.length === 0) return null;
    const lo = rows[0];
    const hi = rows.at(-1)!;
    return `目前各伺服器門檻 ${int(lo.lp)}–${int(hi.lp)} LP（${lo.code} 最低、${hi.code} 最高）。`;
  })();
  const maxDiv = Math.max(...(s?.divisions.map((d) => d.share) ?? [0]), 0.0001);
  return (
    <div
      key={tier}
      className="grid items-center gap-6 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:gap-10"
    >
      <div className="flex flex-col items-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- 本機的官方段位大徽章 */}
        <img
          src={`/ranked-emblems/large/${tier}.webp`}
          alt=""
          aria-hidden="true"
          className="h-28 w-auto sm:h-36"
          style={{ filter: `drop-shadow(0 6px 24px ${light}66)` }}
        />
        <h3 className="mt-3 text-xl font-semibold tracking-wide">{info.name}</h3>
        <p className="mt-1 text-xs text-muted">
          {info.divisions ? "IV · III · II · I" : "不分級，依 LP 排名"}
        </p>
      </div>
      <div className="min-w-0 space-y-4">
        {s && (
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            <div>
              <dt className="text-xs text-muted">Players</dt>
              <dd className="text-2xl font-semibold tabular-nums">{pct(s.share)}%</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Top</dt>
              <dd className="text-2xl font-semibold tabular-nums">{pct(s.topShare)}%</dd>
            </div>
            {s.players > 0 && (
              <div>
                <dt className="text-xs text-muted">Count</dt>
                <dd className="text-2xl font-semibold tabular-nums">{int(s.players)}</dd>
              </div>
            )}
          </dl>
        )}
        {s && s.divisions.length > 1 && (
          // 各分級占比：IV 在左、I 在右，比例條以最多人的分級為滿。
          <ol className="grid max-w-md grid-cols-4 gap-3">
            {[...s.divisions].reverse().map((d) => (
              <li key={d.division} className="min-w-0">
                <span className="flex items-baseline justify-between text-xs">
                  <span className="text-muted">{ROMAN[d.division]}</span>
                  <span className="tabular-nums">{pct(d.share)}%</span>
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-foreground/5">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${(d.share / maxDiv) * 100}%`,
                      background: `linear-gradient(90deg, ${dark}, ${light})`,
                    }}
                  />
                </span>
              </li>
            ))}
          </ol>
        )}
        <ul className="space-y-1.5 text-sm leading-relaxed text-foreground/85">
          {[...facts, ...(range ? [range] : [])].map((f) => (
            <li key={f} className="flex gap-2">
              <span
                aria-hidden="true"
                className="mt-2 size-1 shrink-0 rotate-45"
                style={{ background: light }}
              />
              <span>
                <HighlightNumbers text={f} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
