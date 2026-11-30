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
      {art.photos.length > 1 && !out ? (
        <RotatingPhotos photos={art.photos} artKey={art.key} />
      ) : art.photo ? (
        // 淡出的舊層用輪播當下那一張，不會先跳回第一張再消失。
        // eslint-disable-next-line @next/next/no-img-element -- 本機快取的 Leaguepedia 合照，當背景裝飾
        <img
          src={art.photos[shownPhoto.get(art.key) ?? 0] ?? art.photo}
          alt=""
          className="team-layer-photo"
        />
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

/** 輪播間隔與淡入淡出時間（使用者 2026-11-25：同一隊有不同樣式的合照就輪播）。 */
const ROTATE_MS = 4500;
const ROTATE_FADE = "opacity 1200ms ease, filter 1400ms ease";
/** 各隊輪播目前顯示第幾張（離開時淡出的舊層沿用）。 */
const shownPhoto = new Map<string, number>();

/**
 * 同一隊多張合照（同一年的不同賽事）疊在一起，每 ROTATE_MS 交叉淡換下一張。
 * 透明度沿用 .team-layer-photo 的設定，只把非目前那張設成 0（不改 globals.css）。
 */
function RotatingPhotos({ photos, artKey }: { photos: string[]; artKey: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    shownPhoto.set(artKey, 0);
    const t = window.setInterval(
      () =>
        setI((n) => {
          const next = (n + 1) % photos.length;
          shownPhoto.set(artKey, next);
          return next;
        }),
      ROTATE_MS,
    );
    return () => window.clearInterval(t);
  }, [photos.length, artKey]);
  return (
    <>
      {photos.map((src, n) => (
        // eslint-disable-next-line @next/next/no-img-element -- 本機快取的 Leaguepedia 合照，當背景裝飾
        <img
          key={src}
          src={src}
          alt=""
          className="team-layer-photo"
          style={{ transition: ROTATE_FADE, ...(n === i ? {} : { opacity: 0 }) }}
        />
      ))}
    </>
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
