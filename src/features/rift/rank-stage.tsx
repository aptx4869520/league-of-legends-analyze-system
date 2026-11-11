"use client";

/**
 * Rank 分頁的「舞台」（使用者 2026-11-11，ADR-396／397／399）：
 * - RankFrame：整個 Rank 內容區的底圖與外框。外框照用戶端段位卡框的樣式（上緣中央金屬翼飾、四邊粗細不一、
 *   下方兩角金屬楔形角飾），用 SVG 畫、依段位金屬色漸層；只在懸停（手機點按）某個段位時出現，
 *   沒有選定段位時不畫外框。10 層外框疊在一起交叉淡入。
 * - HeroBackdrop：段位卡後方中央播放官方升段動畫（tier-promotion-to-*.webm，帶透明度），換段位時重播。
 * - LiveEmblem：段位詳情的徽章。後方循環官方翅膀能量光效（emblem-wings-magic-*.webm），表面有金屬反光掃過，
 *   邊緣有沿輪廓竄動的電弧（輪廓點由 sync:rank-emblems 從原圖算出）。徽章不放大超過原圖（有效約 320px）。
 * - TierDetail：目前段位的詳情（占比、各分級、規則摘要、頂尖段位的各伺服器門檻範圍）。
 */
import { useEffect, useRef } from "react";
import { RIOT_PLATFORMS } from "@/lib/config/riot";
import type { TierSummary } from "@/lib/ranked/distribution";
import outlines from "@/lib/ranked/emblem-outlines.json";
import { TIER_COLORS, TIERS, tierFacts, type RankedTier } from "@/lib/ranked/ranked-rules";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import type { ApexCutoffsFile } from "@/server/services/rankings/apex-cutoffs-service";

const ROMAN = ["", "I", "II", "III", "IV"];
const pct = (v: number) => (v >= 1 ? v.toFixed(1) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3));
const int = (v: number) => v.toLocaleString("en-US");
const platformCode = (id: string) =>
  RIOT_PLATFORMS.find((p) => p.id === id)?.label.match(/（(.+)）/)?.[1] ?? id;

/** 背景圖四邊淡出的遮罩：上方淡入、下方淡出、左右兩側淡出。 */
const EDGE_FADE =
  "linear-gradient(to bottom, transparent, black 18%, black 60%, transparent), linear-gradient(to right, transparent, black 12%, black 88%, transparent)";

/* ---------------- 金屬外框 ---------------- */

/** 上緣中央的翼飾（左右對稱的兩層刀翼＋中央菱形寶石），寬 300、高 44，y=22 對齊外框上緣。 */
function TopOrnament({ id, light, dark }: { id: string; light: string; dark: string }) {
  const wing = (
    <>
      <path d="M150,27 C118,27 74,19 14,12 C58,22 100,31 138,33 Z" />
      <path d="M146,20 C124,15 102,9 74,3 C104,13 126,21 140,25 Z" />
    </>
  );
  return (
    <svg
      viewBox="0 0 300 44"
      aria-hidden="true"
      className="absolute -top-[22px] left-1/2 h-11 w-[300px] max-w-[70%] -translate-x-1/2"
      style={{ filter: `drop-shadow(0 0 6px ${light}88)` }}
    >
      <defs>
        <linearGradient id={`${id}-v`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="0.55" stopColor={dark} />
          <stop offset="1" stopColor={light} />
        </linearGradient>
      </defs>
      <g fill={`url(#${id}-v)`} stroke={light} strokeWidth="0.6" strokeOpacity="0.7">
        {wing}
        <g transform="translate(300,0) scale(-1,1)">{wing}</g>
        <path d="M150,4 L161,22 L150,40 L139,22 Z" />
      </g>
      <path d="M150,10 L155,22 L150,33 L145,22 Z" fill={light} opacity="0.8" />
    </svg>
  );
}

/** 下方角的楔形金屬片：沿側邊往上變細、沿底邊往內變細。flip 為右下角。 */
function CornerWedge({ id, flip }: { id: string; flip?: boolean }) {
  return (
    <svg
      viewBox="0 0 44 44"
      aria-hidden="true"
      className={`absolute -bottom-px size-11 ${flip ? "-right-px -scale-x-100" : "-left-px"}`}
    >
      <path d="M0,44 L0,4 L5,14 L6,36 L30,38 L44,44 Z" fill={`url(#${id}-v)`} />
    </svg>
  );
}

function MetalFrame({ tier, on }: { tier: RankedTier; on: boolean }) {
  const [light, dark] = TIER_COLORS[tier];
  const id = `rank-frame-${tier}`;
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${on ? "opacity-100" : "opacity-0"}`}
    >
      {/* 四邊：上下 1.5px、左右 2px，金屬色漸層（上下亮、中段暗）。 */}
      <span
        className="absolute inset-x-0 top-0 h-[1.5px]"
        style={{ background: `linear-gradient(90deg, ${dark}, ${light} 50%, ${dark})` }}
      />
      <span
        className="absolute inset-x-0 bottom-0 h-[1.5px]"
        style={{
          background: `linear-gradient(90deg, ${light}, ${dark} 20%, ${dark} 80%, ${light})`,
        }}
      />
      {(["left-0", "right-0"] as const).map((side) => (
        <span
          key={side}
          className={`absolute inset-y-0 ${side} w-[2px]`}
          style={{
            background: `linear-gradient(180deg, ${light}, ${dark} 35%, ${dark} 70%, ${light})`,
          }}
        />
      ))}
      {/* 上方兩角：短而粗的直角收邊。 */}
      {(["left-0 border-l-[3px]", "right-0 border-r-[3px]"] as const).map((pos) => (
        <span
          key={pos}
          className={`absolute top-0 h-5 w-3 border-t-[3px] ${pos}`}
          style={{ borderColor: light }}
        />
      ))}
      <TopOrnament id={id} light={light} dark={dark} />
      <CornerWedge id={id} />
      <CornerWedge id={id} flip />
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
  const light = tier ? TIER_COLORS[tier][0] : null;
  return (
    <div className="relative isolate px-3 pt-10 pb-8 sm:px-6">
      {/* 底圖：用戶端排位背景（深藍光暈），壓暗；選定段位時再疊段位色的頂部光暈。 */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-cover bg-top opacity-50"
        style={{
          backgroundImage: "url(/ranked-bg/split-start.webp)",
          // 四邊淡出到頁面黑底，看不到圖片的硬邊界（使用者 2026-11-11，ADR-400）：上下、左右兩道漸層取交集。
          WebkitMaskImage: EDGE_FADE,
          maskImage: EDGE_FADE,
          WebkitMaskComposite: "source-in",
          maskComposite: "intersect",
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 transition-[background] duration-700"
        style={{
          background: `${light ? `radial-gradient(ellipse 70% 40% at 50% 0%, ${light}22, transparent 70%), ` : ""}linear-gradient(180deg, transparent 40%, var(--background) 100%)`,
        }}
      />
      {/* 沒有選定段位時不畫外框（使用者 2026-11-11，ADR-399）。 */}
      {TIERS.map((t) => (
        <MetalFrame key={t.id} tier={t.id} on={tier === t.id} />
      ))}
      {children}
    </div>
  );
}

/* ---------------- 中央升段動畫 ---------------- */

export function HeroBackdrop({ tier }: { tier: RankedTier | null }) {
  if (!tier) return null;
  return (
    <div
      aria-hidden="true"
      // 放在段位詳情那一段的後方（不壓段位卡文字），手機不顯示（會疊在數字後面，詳情已有徽章）；放射狀遮罩讓動畫四周的光霧淡出，看不到影片的矩形邊界。
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 mx-auto hidden aspect-[3/2] sm:block w-[min(36rem,100%)] translate-y-[12%]"
      style={{
        WebkitMaskImage: "radial-gradient(closest-side, black 55%, transparent)",
        maskImage: "radial-gradient(closest-side, black 55%, transparent)",
      }}
    >
      {/* 官方升段動畫（透明背景）；換段位時 key 改變會重播，播完停在最後一格。
          screen 混合：不支援 WebM 透明度的瀏覽器（Safari）黑底也會消失。 */}
      <video
        key={tier}
        src={`/ranked-video/${tier}-promo.webm`}
        autoPlay
        muted
        playsInline
        preload="auto"
        className="size-full object-contain opacity-40 mix-blend-screen"
      />
    </div>
  );
}

/* ---------------- 詳情徽章：翅膀光效、金屬反光、貼邊電弧 ---------------- */

type Outline = { aspect: number; points: Array<[number, number]> };

/** 兩點之間的鋸齒線（中點位移法），座標為畫布像素。 */
function jagged(
  a: [number, number],
  b: [number, number],
  spread: number,
  depth = 4,
): Array<[number, number]> {
  if (depth === 0) return [a, b];
  const mx = (a[0] + b[0]) / 2 + (Math.random() - 0.5) * spread;
  const my = (a[1] + b[1]) / 2 + (Math.random() - 0.5) * spread;
  const m: [number, number] = [mx, my];
  return [
    ...jagged(a, m, spread / 2, depth - 1).slice(0, -1),
    ...jagged(m, b, spread / 2, depth - 1),
  ];
}

function EdgeLightning({ tier, color }: { tier: RankedTier; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    const outline = (outlines as unknown as Record<string, Outline>)[tier];
    if (!canvas || !ctx || !outline || outline.points.length < 2) return;
    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    resize();
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    const timers: number[] = [];
    const px = ([x, y]: [number, number]): [number, number] => [
      x * canvas.width,
      y * canvas.height,
    ];
    /** 一道電弧：從輪廓上一點，連到附近另一個輪廓點，沿著邊緣竄。 */
    const arc = () => {
      const pts = outline.points;
      const a = pts[Math.floor(Math.random() * pts.length)];
      const near = pts.filter((p) => {
        const d = Math.hypot((p[0] - a[0]) * outline.aspect, p[1] - a[1]);
        return d > 0.08 && d < 0.3;
      });
      const b = near[Math.floor(Math.random() * near.length)] ?? pts[0];
      const [pa, pb] = [px(a), px(b)];
      return jagged(pa, pb, Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) * 0.35);
    };
    const draw = (lines: Array<Array<[number, number]>>) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (const line of lines) {
        for (const [width, style, blur] of [
          [3 * dpr, color, 12 * dpr],
          [1 * dpr, "#ffffff", 4 * dpr],
        ] as const) {
          ctx.beginPath();
          line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.strokeStyle = style;
          ctx.lineWidth = width;
          ctx.shadowColor = color;
          ctx.shadowBlur = blur;
          ctx.stroke();
        }
      }
    };
    /** 一陣電：連續幾格各畫 1–2 道電弧，最後清掉。 */
    const burst = (frames: number) => {
      for (let f = 0; f < frames; f++)
        timers.push(
          window.setTimeout(() => {
            if (!visible) return;
            draw(Array.from({ length: 1 + Math.floor(Math.random() * 2) }, arc));
          }, f * 60),
        );
      timers.push(
        window.setTimeout(() => ctx.clearRect(0, 0, canvas.width, canvas.height), frames * 60 + 40),
      );
    };
    timers.push(window.setTimeout(() => burst(6), 200));
    const loop = () =>
      timers.push(
        window.setTimeout(
          () => {
            burst(3 + Math.floor(Math.random() * 3));
            loop();
          },
          1200 + Math.random() * 1800,
        ),
      );
    loop();
    window.addEventListener("resize", resize);
    return () => {
      timers.forEach((t) => clearTimeout(t));
      io.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [tier, color]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}

function LiveEmblem({ tier }: { tier: RankedTier }) {
  const [light] = TIER_COLORS[tier];
  const sheenRef = useRef<HTMLSpanElement>(null);
  const src = `/ranked-emblems/large/${tier}.webp`;
  // 金屬反光：一道斜向亮帶每 4 秒從右掃到左（Web Animations API，不另加全域 CSS）。
  useEffect(() => {
    const anim = sheenRef.current?.animate(
      [
        { backgroundPosition: "160% 0" },
        { backgroundPosition: "160% 0", offset: 0.6 },
        { backgroundPosition: "-60% 0" },
      ],
      { duration: 4000, iterations: Infinity, easing: "ease-in-out" },
    );
    return () => anim?.cancel();
  }, [tier]);
  return (
    <span key={tier} className="relative inline-block">
      {/* 官方翅膀能量光效（Iron 沒有）：循環播放，screen 混合只留下發光部分。 */}
      {tier !== "iron" && (
        <video
          src={`/ranked-video/${tier}-wings.webm`}
          autoPlay
          muted
          loop
          playsInline
          aria-hidden="true"
          className="pointer-events-none absolute top-[-18%] left-1/2 h-[150%] max-w-none -translate-x-1/2 mix-blend-screen"
        />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element -- 本機的官方段位大徽章 */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="relative block h-28 w-auto sm:h-36"
        style={{ filter: `drop-shadow(0 6px 24px ${light}66)` }}
      />
      <span
        ref={sheenRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 mix-blend-screen"
        style={{
          WebkitMaskImage: `url(${src})`,
          maskImage: `url(${src})`,
          WebkitMaskSize: "100% 100%",
          maskSize: "100% 100%",
          background:
            "linear-gradient(105deg, transparent 40%, rgb(255 255 255 / 0.55) 50%, transparent 60%)",
          backgroundSize: "300% 100%",
          backgroundPosition: "160% 0",
        }}
      />
      <EdgeLightning tier={tier} color={light} />
    </span>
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
        <LiveEmblem tier={tier} />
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
