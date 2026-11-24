"use client";

import { useEffect, useRef, useState } from "react";
import { Countdown } from "@/features/common/countdown";
import { InfoTip } from "@/features/common/tip";
import { formatDateTime } from "@/lib/format";
import {
  COUNTDOWN_TEST_DELAY_MS,
  countdownPhase,
  GLITCH_LEAD_MS,
  GLITCH_BASE_Y,
  GLITCH_CAP_HEIGHT,
  GLITCH_GLYPH_H,
  GLITCH_H,
  GLITCH_W,
  glitchFrameAt,
  glitchRng,
  type GlitchFrame,
  type GlitchFringe,
} from "@/lib/live/countdown-glitch";

const FONT = 'Impact, Haettenschweiler, "Arial Narrow", sans-serif';
const REFLECT_GAP = 3; // 數字與倒影的間距
const REFLECT_H = 34; // 倒影高度：數字置中後下方只剩這麼多，在碰到底邊前就淡到消失
const REFLECT_ALPHA = 0.5; // 倒影亮度
const LONGEST_WAIT_MS = 3_600_000; // setTimeout 太長會溢位，分段等

const makeLayer = (w: number, h: number) => {
  const layer = document.createElement("canvas");
  layer.width = w;
  layer.height = h;
  return layer;
};

/** 畫布不跟著主題換色，所以要自己判斷：深色主題用純白，淺色主題用文字色才看得見。 */
function coreColor(el: HTMLElement): string {
  const color = getComputedStyle(el).color;
  const [red = 0] = color.match(/\d+/g)?.map(Number) ?? [];
  return red > 128 ? "#ffffff" : color;
}

/** 從時間算出每一格畫面畫到畫布上；分頁切回來時直接畫當下那一格。 */
function startGlitchLoop(canvas: HTMLCanvasElement, startAt: number): () => void {
  const D = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = GLITCH_W * D;
  canvas.height = GLITCH_H * D;
  const ctx = canvas.getContext("2d");
  const main = makeLayer(GLITCH_W * D, GLITCH_GLYPH_H * D);
  const mainCtx = main.getContext("2d");
  const reflect = makeLayer(GLITCH_W * D, REFLECT_H * D);
  const reflectCtx = reflect.getContext("2d");
  const noiseW = Math.ceil(GLITCH_W / 2);
  const noiseH = Math.ceil(REFLECT_H / 1.5);
  const noise = makeLayer(noiseW, noiseH);
  const noiseCtx = noise.getContext("2d");
  if (!ctx || !mainCtx || !reflectCtx || !noiseCtx) return () => {};

  const core = coreColor(canvas);
  mainCtx.font = `100px ${FONT}`;
  const fontSize = (GLITCH_CAP_HEIGHT / mainCtx.measureText("8").actualBoundingBoxAscent) * 100;

  const drawPiece = (
    text: string,
    fringe: GlitchFringe,
    rect: { x: number; y: number; w: number; h: number },
    offX: number,
    offY: number,
    alpha = 1,
  ) => {
    mainCtx.save();
    mainCtx.scale(D, D);
    mainCtx.translate(offX, offY);
    mainCtx.beginPath();
    mainCtx.rect(rect.x, rect.y, rect.w, rect.h);
    mainCtx.clip();
    mainCtx.globalAlpha = alpha;
    mainCtx.font = `${fontSize}px ${FONT}`;
    mainCtx.textAlign = "center";
    mainCtx.textBaseline = "alphabetic";
    mainCtx.fillStyle = "#ff1f4b";
    mainCtx.fillText(text, GLITCH_W / 2 + fringe.rx, GLITCH_BASE_Y + fringe.ry);
    mainCtx.fillStyle = "#14e6ff";
    mainCtx.fillText(text, GLITCH_W / 2 + fringe.cx, GLITCH_BASE_Y + fringe.cy);
    mainCtx.fillStyle = core;
    mainCtx.fillText(text, GLITCH_W / 2, GLITCH_BASE_Y);
    mainCtx.restore();
  };

  const drawMain = (frame: GlitchFrame) => {
    mainCtx.clearRect(0, 0, main.width, main.height);
    for (const band of frame.bands) {
      if (band.text === null) continue;
      drawPiece(
        String(band.text),
        frame.fringe,
        { x: -GLITCH_W, y: band.y, w: GLITCH_W * 3, h: band.h },
        band.dx + frame.shakeX,
        frame.shakeY,
      );
    }
    for (const shard of frame.shards) {
      if (shard.text === null) continue;
      drawPiece(
        String(shard.text),
        frame.fringe,
        shard,
        shard.dx + frame.shakeX,
        shard.dy + frame.shakeY,
        shard.alpha,
      );
    }
  };

  /** 倒影：每一列各自左右飄移，越往下飄越多、越淡，再蓋一層斑駁雜訊。 */
  let noiseBucket = -1;
  const drawReflection = (t: number) => {
    const bucket = Math.floor(t / 66);
    reflectCtx.globalCompositeOperation = "source-over";
    reflectCtx.clearRect(0, 0, reflect.width, reflect.height);
    for (let row = 0; row < REFLECT_H; row++) {
      const depth = row / REFLECT_H;
      const drift = 0.4 + 1.6 * depth ** 1.3;
      const r = glitchRng(row * 31 + bucket * 1009);
      const dx =
        (Math.sin(row * 0.37 + bucket * 0.9) + 0.7 * Math.sin(row * 0.11 - bucket * 0.4)) * drift +
        (r() - 0.5) * 4 * depth;
      reflectCtx.globalAlpha = REFLECT_ALPHA * (1 - depth) ** 1.1;
      reflectCtx.drawImage(
        main,
        0,
        (GLITCH_BASE_Y - 1 - row) * D,
        main.width,
        D,
        Math.round(dx * D),
        row * D,
        main.width,
        D,
      );
    }
    reflectCtx.globalAlpha = 1;

    const nextNoise = Math.floor(t / 100);
    if (nextNoise !== noiseBucket) {
      noiseBucket = nextNoise;
      const image = noiseCtx.createImageData(noiseW, noiseH);
      const r = glitchRng(nextNoise * 53 + 3);
      for (let y = 0; y < noiseH; y++) {
        const strength = 0.2 + 0.6 * (y / noiseH);
        for (let x = 0; x < noiseW; x++) {
          image.data[(y * noiseW + x) * 4 + 3] = r() * strength * 255;
        }
      }
      noiseCtx.putImageData(image, 0, 0);
    }
    reflectCtx.globalCompositeOperation = "destination-out";
    reflectCtx.imageSmoothingEnabled = false;
    reflectCtx.drawImage(noise, 0, 0, reflect.width, reflect.height);
  };

  let raf = 0;
  const tick = () => {
    const t = Date.now() - startAt;
    const frame = glitchFrameAt(t);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (frame) {
      drawMain(frame);
      drawReflection(t);
      ctx.drawImage(main, 0, 0);
      ctx.drawImage(reflect, 0, (GLITCH_BASE_Y + REFLECT_GAP) * D);
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

function CountdownGlitch({ startAt }: { startAt: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    return startGlitchLoop(ref.current, startAt);
  }, [startAt]);
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label="Final countdown"
      className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-foreground"
      style={{ width: GLITCH_W, height: GLITCH_H }}
    />
  );
}

/**
 * 尚未開賽時的大字倒數；最後 10 秒換成故障特效（ADR-097）。
 * 剩 5 分鐘時 Starts in 與日期淡出只留數字；特效結束後整塊像電視關機一樣消失，再收起高度（使用者 2026-11-08）。
 * 一般內容不移除、只隱藏，由它撐住區塊高度，特效疊在上面，切換時版面不會跳動。
 * 開發環境可在網址加 ?cdtest=1，3 秒後從 10 開始重播，方便檢查。
 */
export function StartCountdown({
  at,
  onGone,
}: {
  at: string;
  /** 倒數連同結束動畫都播完（整塊收起）時呼叫：LIVE 頁的 BP 區接著進場（使用者 2026-11-09）。 */
  onGone?: () => void;
}) {
  const [target, setTarget] = useState(() => new Date(at).getTime());
  const [phase, setPhase] = useState<ReturnType<typeof countdownPhase>["phase"]>("count");

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    if (!new URLSearchParams(window.location.search).has("cdtest")) return;
    const id = window.setTimeout(() => setTarget(Date.now() + COUNTDOWN_TEST_DELAY_MS), 0);
    return () => window.clearTimeout(id);
  }, []);

  const onGoneRef = useRef(onGone);
  useEffect(() => {
    onGoneRef.current = onGone;
  }, [onGone]);
  const startAt = target - GLITCH_LEAD_MS;
  useEffect(() => {
    if (Number.isNaN(target)) return;
    let id = 0;
    const check = () => {
      const now = Date.now();
      const { phase: p, next } = countdownPhase(now, target);
      setPhase(p);
      if (p === "gone") onGoneRef.current?.();
      if (next !== null) id = window.setTimeout(check, Math.min(next - now, LONGEST_WAIT_MS));
    };
    check();
    return () => window.clearTimeout(id);
  }, [target]);

  if (phase === "gone") return null;
  const glitch = phase === "glitch";
  const quiet = phase !== "count";
  return (
    <div className={`cd-shell ${phase === "off" ? "cd-collapse" : ""}`}>
      <div className="min-h-0">
        <div
          className={`cd-zone relative flex flex-col items-center gap-1 overflow-hidden rounded-xl bg-surface p-8 text-center ${phase === "off" ? "cd-tv-off" : ""}`}
        >
          <div
            className={`flex flex-col items-center gap-1 ${glitch || phase === "off" ? "invisible" : ""}`}
          >
            <span
              className={`cd-meta text-[0.6875rem] font-medium tracking-[0.14em] text-muted uppercase ${quiet ? "cd-meta-out" : ""}`}
            >
              Starts in
            </span>
            {/* 字距微寬（使用者 2026-11-10：原本 tracking-tight 加上系統字型大字本來就偏緊，冒號被夾住）。 */}
            <span className="cd-hover text-4xl font-semibold tracking-[0.015em]">
              <Countdown at={new Date(target).toISOString()} />
            </span>
            <span
              className={`cd-meta mt-1 flex items-center gap-1.5 text-xs text-muted tabular-nums ${quiet ? "cd-meta-out" : ""}`}
              inert={quiet}
            >
              {formatDateTime(at)}
              <InfoTip label="開賽後這裡會自動顯示局內數據" />
            </span>
          </div>
          {glitch && <CountdownGlitch startAt={startAt} />}
        </div>
      </div>
    </div>
  );
}
