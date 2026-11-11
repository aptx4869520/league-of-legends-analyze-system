"use client";

/**
 * Rank 分頁的「舞台」（使用者 2026-11-11，ADR-396／397／399）：
 * - RankFrame：整個 Rank 內容區的底圖與外框。外框用遊戲載入畫面的官方段位卡框（TierFrame 九宮格，ADR-401）；舊說明：外框照用戶端段位卡框的樣式（上緣中央金屬翼飾、四邊粗細不一、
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
import rankFrames from "@/lib/ranked/rank-frames.json";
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

/* ---------------- 整頁外框：遊戲載入畫面的官方段位卡框 ---------------- */

type FrameMeta = {
  w: number;
  h: number;
  band: { top: number; bottom: number; side: number };
  bar: { top: number; bottom: number; below: number };
  sideMetal: { x: number; w: number };
};
const FRAMES = rankFrames as Record<string, FrameMeta>;

/**
 * 官方段位卡框（npm run sync:rank-frames 切成九塊，ADR-400）按原尺寸拼回：上帶＝左角｜延伸條｜中央翼飾｜延伸條｜右角，
 * 下帶＝左角｜延伸條｜右角，左右為延伸條。翼飾與角飾維持原比例不變形，只有邊條延伸；1:1 顯示保持清晰。
 */
function TierFrame({ tier, on }: { tier: RankedTier; on: boolean }) {
  const m = FRAMES[tier];
  if (!m) return null;
  const src = (part: string) => `/rank-frames/${tier}/${part}.png`;
  const fill = (part: string): React.CSSProperties => ({
    backgroundImage: `url(${src(part)})`,
    backgroundSize: "100% 100%",
  });
  const { top, bottom, side } = m.band;
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute transition-opacity duration-500 ${on ? "opacity-100" : "opacity-0"}`}
      // 各段位卡框的金屬線在切片裡的位置不同（上 12–19、下 5–20、側 5–25px）：依自己的位置往外推，
      // 讓每個段位的金屬線都剛好落在容器邊緣，換段位時框的大小一致（使用者 2026-11-11：「有的外展有的內縮」，ADR-402）。
      style={{ top: -m.bar.top, bottom: -m.bar.below, left: -m.sideMetal.x, right: -m.sideMetal.x }}
    >
      {/* eslint-disable @next/next/no-img-element -- 本機的官方卡框切片 */}
      <span className="absolute inset-x-0 top-0 flex" style={{ height: top }}>
        <img src={src("tl")} alt="" className="h-full w-auto shrink-0" />
        <span className="min-w-0 flex-1" style={fill("top-l")} />
        <img src={src("orn")} alt="" className="h-full w-auto shrink-0" />
        <span className="min-w-0 flex-1" style={fill("top-r")} />
        <img src={src("tr")} alt="" className="h-full w-auto shrink-0" />
      </span>
      <SideRail
        tier={tier}
        side="left"
        top={top}
        bottom={bottom}
        width={side}
        metal={m.sideMetal}
        on={on}
      />
      <SideRail
        tier={tier}
        side="right"
        top={top}
        bottom={bottom}
        width={side}
        metal={m.sideMetal}
        on={on}
      />
      <span className="absolute inset-x-0 bottom-0 flex" style={{ height: bottom }}>
        <img src={src("bl")} alt="" className="h-full w-auto shrink-0" />
        <span className="min-w-0 flex-1" style={fill("bottom")} />
        <img src={src("br")} alt="" className="h-full w-auto shrink-0" />
      </span>
      {/* eslint-enable @next/next/no-img-element */}
    </span>
  );
}

/**
 * 側邊金屬線（使用者 2026-11-11：「左右的線條可以有更多細節、粗細、光澤變化」，ADR-402）。
 * 官方卡框的側邊只是一條均勻的線，拉長後很平；在延伸條上疊：
 * - 光澤：沿長度的明暗變化（兩端最亮、中段數處反光），以延伸條本身當遮罩，只作用在金屬上；
 * - 粗細：金屬內側一道段位色斜面亮線，靠近四角粗亮、往中段漸細消失；
 * - 流光：一道亮帶每幾秒沿側邊掃過（Web Animations API，不另加全域 CSS）；
 * - 飾釘：正中央一顆小菱形寶石，呼應上方中央的寶石。
 */
function SideRail({
  tier,
  side,
  top,
  bottom,
  width,
  metal,
  on,
}: {
  tier: RankedTier;
  side: "left" | "right";
  top: number;
  bottom: number;
  width: number;
  metal: { x: number; w: number };
  on: boolean;
}) {
  const [light, dark] = TIER_COLORS[tier];
  const part = `/rank-frames/${tier}/${side}.png`;
  const sheenRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!on) return;
    const anim = sheenRef.current?.animate(
      [
        { transform: "translateY(-30%)", opacity: 0 },
        { transform: "translateY(-10%)", opacity: 1, offset: 0.1 },
        { transform: "translateY(110%)", opacity: 1, offset: 0.55 },
        { transform: "translateY(130%)", opacity: 0, offset: 0.6 },
        { transform: "translateY(130%)", opacity: 0 },
      ],
      {
        duration: 6000,
        iterations: Infinity,
        delay: side === "left" ? 300 : 900,
        easing: "ease-in-out",
      },
    );
    return () => anim?.cancel();
  }, [on, side]);
  const mask: React.CSSProperties = {
    WebkitMaskImage: `url(${part})`,
    maskImage: `url(${part})`,
    WebkitMaskSize: "100% 100%",
    maskSize: "100% 100%",
  };
  // 延伸條在右側時是鏡像的：金屬線從右緣算起
  const metalCenter = metal.x + metal.w / 2;
  const inner = metal.x + metal.w; // 金屬內緣到外緣的距離
  return (
    <span
      className={`absolute ${side === "left" ? "left-0" : "right-0"}`}
      style={{ top, bottom, width }}
    >
      <span
        className="absolute inset-0"
        style={{
          backgroundImage: `url(${part})`,
          backgroundSize: "100% 100%",
          // 延伸條外側的深色光暈在背景內縮後會疊在黑底上變成灰帶：裁掉金屬線外側
          clipPath:
            side === "left"
              ? `inset(0 0 0 ${Math.max(0, metal.x - 1)}px)`
              : `inset(0 ${Math.max(0, metal.x - 1)}px 0 0)`,
        }}
      />
      <span
        className="absolute inset-0 mix-blend-overlay"
        style={{
          ...mask,
          background:
            "linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.45) 7%, rgba(255,255,255,0) 15%, rgba(255,255,255,0.25) 26%, rgba(255,255,255,0) 36%, rgba(255,255,255,0.35) 50%, rgba(255,255,255,0) 64%, rgba(255,255,255,0.22) 74%, rgba(255,255,255,0) 85%, rgba(255,255,255,0.45) 93%, rgba(255,255,255,0) 100%)",
        }}
      />
      <span
        className="absolute top-0 bottom-0"
        style={{
          [side === "left" ? "left" : "right"]: inner,
          width: 3,
          // 兩端從 0 淡入：和角塊接縫處亮度一致
          background: `linear-gradient(180deg, ${light}00 0%, ${light} 7%, ${light}00 28%, ${light}00 72%, ${light} 93%, ${light}00 100%)`,
          filter: "blur(0.6px)",
          opacity: 0.75,
        }}
      />
      <span className="absolute inset-0 overflow-hidden mix-blend-screen" style={mask}>
        <span
          ref={sheenRef}
          className="absolute inset-x-0 top-0 block h-[18%] opacity-0"
          style={{
            background: `linear-gradient(180deg, transparent, ${light}cc 45%, #ffffff 50%, ${light}cc 55%, transparent)`,
          }}
        />
      </span>
      <svg
        viewBox="0 0 16 28"
        className="absolute top-1/2"
        style={{
          [side === "left" ? "left" : "right"]: metalCenter - 8,
          width: 16,
          height: 28,
          transform: "translateY(-50%)",
          filter: `drop-shadow(0 0 4px ${light}aa)`,
        }}
      >
        <defs>
          <linearGradient id={`stud-${tier}-${side}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={light} />
            <stop offset="0.5" stopColor={dark} />
            <stop offset="1" stopColor={light} />
          </linearGradient>
        </defs>
        <path
          d="M8 0 L16 14 L8 28 L0 14 Z"
          fill={`url(#stud-${tier}-${side})`}
          stroke={light}
          strokeWidth="0.6"
        />
        <circle cx="8" cy="14" r="2.6" fill="#ffffff" opacity="0.9" />
        <circle cx="8" cy="14" r="4.2" fill={light} opacity="0.45" />
      </svg>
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
    <div className="relative isolate px-4 pt-20 pb-14 sm:px-10">
      {/* 底圖：用戶端排位背景（深藍光暈），壓暗；選定段位時再疊段位色的頂部光暈。
          各段位外框的金屬線都對齊容器邊緣（TierFrame 依自己的位置往外推），底圖鋪滿容器即不露在金屬線外（使用者 2026-11-11：「最上方沒有蓋好」，ADR-402）。 */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <span
          className="absolute inset-0 bg-cover bg-top opacity-50"
          style={{
            backgroundImage: "url(/ranked-bg/split-start.webp)",
            // 四邊淡出到頁面黑底，看不到圖片的硬邊界（ADR-400）：上下、左右兩道漸層取交集。
            WebkitMaskImage: EDGE_FADE,
            maskImage: EDGE_FADE,
            WebkitMaskComposite: "source-in",
            maskComposite: "intersect",
          }}
        />
        <span
          className="absolute inset-0 transition-[background] duration-700"
          style={{
            background: `${light ? `radial-gradient(ellipse 70% 40% at 50% 0%, ${light}22, transparent 70%), ` : ""}linear-gradient(180deg, transparent 40%, var(--background) 100%)`,
          }}
        />
      </span>
      {/* 沒有選定段位時不畫外框（使用者 2026-11-11，ADR-399）。 */}
      {TIERS.map((t) => (
        <TierFrame key={t.id} tier={t.id} on={tier === t.id} />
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
