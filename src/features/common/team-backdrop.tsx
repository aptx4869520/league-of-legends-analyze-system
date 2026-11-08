"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import type { TeamArt } from "@/server/services/media/team-art";
import { useLogoColor } from "./logo-glow";

export type { TeamArt };

const ShowContext = createContext<(art: TeamArt | null) => void>(() => {});
const noopSubscribe = () => () => {};

/** 滑出後延遲清除：在相鄰隊伍之間移動時不會先消失再出現（使用者 2026-11-06：原本一跳一跳）。 */
const CLEAR_DELAY = 260;
/** 舊背景淡出的時間（與 CSS team-layer-out 一致）。 */
const FADE_MS = 520;

/**
 * 隊伍列表頁、選手頁的整頁背景（使用者 2026-11-06）：滑到某隊時，整頁背景換成該隊合照（半透明、往下漸隱）。
 * 整頁只有一個控制器：換隊伍時新舊兩層交叉淡入淡出，不會一閃一閃；背景掛在 body、固定定位。
 * side：隊伍頁的 Logo 直接浮在背景上，合照只放右側、往左淡出，Logo 區只留隊伍色（使用者 2026-11-06）。
 */
export function TeamBackdropProvider({
  children,
  side = false,
}: {
  children: React.ReactNode;
  side?: boolean;
}) {
  const [current, setCurrent] = useState<TeamArt | null>(null);
  const [leaving, setLeaving] = useState<TeamArt | null>(null);
  const currentRef = useRef<TeamArt | null>(null);
  const clearTimer = useRef<number | undefined>(undefined);
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

  const swapTo = useCallback((next: TeamArt | null) => {
    if (currentRef.current?.key === next?.key) return;
    setLeaving(currentRef.current);
    currentRef.current = next;
    setCurrent(next);
  }, []);

  const show = useCallback(
    (art: TeamArt | null) => {
      window.clearTimeout(clearTimer.current);
      if (art) swapTo(art);
      else clearTimer.current = window.setTimeout(() => swapTo(null), CLEAR_DELAY);
    },
    [swapTo],
  );

  // 舊層淡出後移除。
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(null), FADE_MS);
    return () => window.clearTimeout(t);
  }, [leaving]);

  useEffect(() => () => window.clearTimeout(clearTimer.current), []);

  return (
    <ShowContext.Provider value={show}>
      {children}
      {mounted &&
        createPortal(
          <>
            {leaving && leaving.key !== current?.key && (
              <TeamLayer key={`out-${leaving.key}`} art={leaving} side={side} out />
            )}
            {current && <TeamLayer key={`in-${current.key}`} art={current} side={side} />}
          </>,
          document.body,
        )}
    </ShowContext.Provider>
  );
}

function TeamLayer({ art, side, out = false }: { art: TeamArt; side: boolean; out?: boolean }) {
  // Logo 主色只當底下很淡的光暈，不閃爍（原本的光點閃爍造成跳動感）。
  const color = useLogoColor(art.logo);
  return (
    <div
      aria-hidden="true"
      className={`team-layer ${side ? "team-layer-side" : ""} ${out ? "is-leaving" : ""}`}
      style={color ? ({ "--glow": color } as React.CSSProperties) : undefined}
    >
      <span className="team-layer-tint" />
      {art.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- 本機快取的 Leaguepedia 合照，當背景裝飾
        <img src={art.photo} alt="" className="team-layer-photo" />
      ) : art.cutouts.length > 0 ? (
        <span className="team-layer-cutouts">
          {art.cutouts.map((src) => (
            // eslint-disable-next-line @next/next/no-img-element -- 本機快取的選手去背照，當背景裝飾
            <img key={src} src={src} alt="" />
          ))}
        </span>
      ) : null}
    </div>
  );
}

/** 滑到這個區塊（隊伍 Logo、隊伍列）就把整頁背景換成該隊；不影響版面（display: contents）。 */
export function TeamBackdropTrigger({
  art,
  children,
}: {
  art: TeamArt;
  children: React.ReactNode;
}) {
  const show = useContext(ShowContext);
  return (
    <div
      className="contents"
      onMouseEnter={() => show(art)}
      onMouseLeave={() => show(null)}
      onFocus={() => show(art)}
      onBlur={() => show(null)}
    >
      {children}
    </div>
  );
}
