"use client";

import type { PaneMotion } from "@/lib/ui/pane-motion";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

/** 點擊後兩個小點停留多久才淡出。 */
const DOTS_MS = 1600;

const Ctx = createContext<{
  view: number;
  /** 檢視數量（預設 2；角色池對比有 3 種，ADR-456）。 */
  count: number;
  dots: boolean;
  /** 使用者按過幾次切換；0 表示剛載入，翻轉動畫不播。 */
  toggles: number;
  toggle: () => void;
} | null>(null);

/**
 * 兩種檢視的切換（使用者 2026-11-10，ADR-333／334）：鏡像比例條與數字表。
 * 標題旁的文字本身是按鈕（`ViewToggleButton`），點一下換到另一種；右側浮出上下兩個小點標示目前是第幾種，
 * 停一下再淡出。內容用 `ViewTogglePane` 包住，兩種都由伺服器先算好，這裡只切換顯示。
 * 選擇記在這台瀏覽器（localStorage `storageKey`），載入後延後一拍套用（避免在 effect 裡同步 setState）。
 * `count` 大於 2 時依序輪流切換，小點也跟著變多（ADR-456）。
 */
export function ViewToggle({
  storageKey,
  count = 2,
  children,
}: {
  storageKey: string;
  count?: number;
  children: ReactNode;
}) {
  const [view, setView] = useState(0);
  const [dots, setDots] = useState(false);
  const [toggles, setToggles] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const restore = window.setTimeout(() => {
      try {
        const saved = Number(localStorage.getItem(storageKey));
        if (Number.isInteger(saved) && saved >= 0 && saved < count) setView(saved);
      } catch {
        // 私密模式等讀不到時維持預設。
      }
    }, 0);
    return () => {
      window.clearTimeout(restore);
      window.clearTimeout(timer.current);
    };
  }, [storageKey, count]);
  const toggle = useCallback(() => {
    setView((v) => {
      const next = (v + 1) % count;
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {
        // 寫不進去也不影響切換。
      }
      return next;
    });
    setToggles((n) => n + 1);
    setDots(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDots(false), DOTS_MS);
  }, [storageKey, count]);
  return <Ctx.Provider value={{ view, count, dots, toggles, toggle }}>{children}</Ctx.Provider>;
}

const useToggle = () => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("ViewToggleButton／ViewTogglePane 要放在 ViewToggle 裡");
  return ctx;
};

/** 切換按鈕：文字本身可點，懸停微光；右側上下兩個 3px 小點（使用者 2026-11-10：再小一點）（上＝第一種、下＝第二種）點擊後出現再淡出，不佔版面。 */
export function ViewToggleButton({
  label,
  names,
  className = "",
}: {
  label: ReactNode;
  /** 各檢視的名稱，給螢幕閱讀器。 */
  names: readonly string[];
  className?: string;
}) {
  const { view, count, dots, toggle } = useToggle();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`切換為${names[(view + 1) % count]}`}
      className={`hover-glow relative inline-flex cursor-pointer items-center rounded-full ${className}`}
    >
      {label}
      <span
        aria-hidden="true"
        className={`absolute top-1/2 -right-0.5 flex -translate-y-1/2 flex-col gap-[3px] transition-opacity duration-500 ${dots ? "opacity-100" : "opacity-0"}`}
      >
        {Array.from({ length: count }, (_, v) => (
          <span
            key={v}
            className={`size-[3px] rounded-full transition-colors duration-300 ${v === view ? "bg-foreground" : "bg-foreground/25"}`}
          />
        ))}
      </span>
    </button>
  );
}

/**
 * 只在目前檢視是 `index` 時顯示。切換進來的內容預設逐列波浪上浮；`flip` 時逐張上下翻
 * （使用者 2026-11-10：Champion Pool 上下旋轉切換，ADR-350／363）；剛載入時不播。
 */
export function ViewTogglePane({
  index,
  flip = false,
  motion,
  children,
}: {
  index: number;
  flip?: boolean;
  /** 其他進場動畫（角色池對比試用中，ADR-456）；有給時取代 flip／wave。 */
  motion?: PaneMotion;
  children: ReactNode;
}) {
  const { view, toggles } = useToggle();
  if (view !== index) return null;
  if (motion && motion !== "flip" && motion !== "wave")
    return (
      <MotionIn play={toggles > 0} motion={motion}>
        {children}
      </MotionIn>
    );
  if (motion === "wave") return <WaveIn play={toggles > 0}>{children}</WaveIn>;
  if (motion === "flip") return <FlipIn play={toggles > 0}>{children}</FlipIn>;
  // 預設波浪上浮（使用者 2026-11-10，ADR-363：全站切換統一）；flip 是使用者指定上下旋轉的地方（Champion Pool）。
  return flip ? (
    <FlipIn play={toggles > 0}>{children}</FlipIn>
  ) : (
    <WaveIn play={toggles > 0}>{children}</WaveIn>
  );
}

/** 每列錯開多久、最多錯開幾列（列多時後面的列一起出現，整體不超過約 0.6 秒）。 */
const WAVE_STEP_MS = 30;
const WAVE_MAX_STEPS = 10;

/**
 * 波浪上浮：切換進來的內容逐列淡入、由下往上浮 10px（ADR-363）。
 * 「列」是清單項目與表格資料列；都沒有時用直接子元素。只在切換時播，剛載入時不播。
 */
function WaveIn({ play, children }: { play: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!play || !el?.animate) return;
    const rows = el.querySelectorAll<HTMLElement>("li, tbody tr");
    const items = rows.length > 0 ? [...rows] : [...(el.children as HTMLCollectionOf<HTMLElement>)];
    const anims = items.map((item, i) =>
      item.animate(
        [
          { transform: "translateY(10px)", opacity: 0 },
          { transform: "translateY(0)", opacity: 1 },
        ],
        {
          duration: 320,
          delay: Math.min(i, WAVE_MAX_STEPS) * WAVE_STEP_MS,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          fill: "backwards",
        },
      ),
    );
    return () => anims.forEach((a) => a.cancel());
    // 只在掛載（切換進來）時播一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref}>{children}</div>;
}

/**
 * 逐張上下翻（使用者 2026-11-10，ADR-363：Champion Pool 用範例第 3 種）：
 * 每個清單項目依序繞水平軸由 -90° 翻到 0°，錯開 45ms；沒有清單項目時整塊翻。只在切換時播。
 */
function FlipIn({ play, children }: { play: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!play || !el?.animate) return;
    const rows = el.querySelectorAll<HTMLElement>("li");
    const items = rows.length > 0 ? [...rows] : [el];
    const anims = items.map((item, i) =>
      item.animate(
        [
          { transform: "perspective(600px) rotateX(-90deg)", opacity: 0 },
          { transform: "perspective(600px) rotateX(0deg)", opacity: 1 },
        ],
        {
          duration: 380,
          delay: Math.min(i, WAVE_MAX_STEPS) * 45,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
          fill: "backwards",
        },
      ),
    );
    return () => anims.forEach((a) => a.cancel());
    // 只在掛載（切換進來）時播一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref}>{children}</div>;
}

/** 依目前檢視顯示對應文字（例如副標標示目前的統計範圍，ADR-454）。 */
export function ViewToggleText({ texts }: { texts: readonly string[] }) {
  const { view } = useToggle();
  return <>{texts[view]}</>;
}

/**
 * 角色池對比的候選進場動畫（使用者 2026-11-14：換別種切換動畫，先做幾種選，ADR-456）。
 * - blur：整塊由模糊淡入。
 * - ripple：圖示從中線往兩側依距離錯開彈出。
 * - spread：每一列由中線往左右展開（clip-path）。
 * - sparkle：圖示以固定的偽隨機順序閃現。
 * 「圖示」＝不含其他清單的 li；只在切換時播。
 */
function MotionIn({
  play,
  motion,
  children,
}: {
  play: boolean;
  motion: Exclude<PaneMotion, "flip" | "wave">;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!play || !el?.animate) return;
    const ease = "cubic-bezier(0.2, 0.8, 0.2, 1)";
    const anims: Animation[] = [];
    if (motion === "blur") {
      anims.push(
        el.animate(
          [
            { filter: "blur(8px)", opacity: 0 },
            { filter: "blur(0)", opacity: 1 },
          ],
          { duration: 420, easing: ease, fill: "backwards" },
        ),
      );
    } else if (motion === "spread") {
      const rows = [...el.querySelectorAll<HTMLElement>("li:has(li)")];
      rows.forEach((row, i) =>
        anims.push(
          row.animate(
            [
              { clipPath: "inset(0 50% 0 50%)", opacity: 0.2 },
              { clipPath: "inset(0 0 0 0)", opacity: 1 },
            ],
            { duration: 460, delay: i * 40, easing: ease, fill: "backwards" },
          ),
        ),
      );
    } else {
      const box = el.getBoundingClientRect();
      const center = box.left + box.width / 2;
      const icons = [...el.querySelectorAll<HTMLElement>("li:not(:has(li))")];
      icons.forEach((icon, i) => {
        const r = icon.getBoundingClientRect();
        const delay =
          motion === "ripple"
            ? (Math.abs(r.left + r.width / 2 - center) / (box.width / 2)) * 360
            : ((i * 7919) % 97) * 4.5;
        anims.push(
          icon.animate(
            motion === "ripple"
              ? [
                  { transform: "scale(0.4)", opacity: 0 },
                  { transform: "scale(1.08)", opacity: 1, offset: 0.7 },
                  { transform: "scale(1)", opacity: 1 },
                ]
              : [
                  { opacity: 0, filter: "brightness(2.2)" },
                  { opacity: 1, filter: "brightness(1.6)", offset: 0.4 },
                  { opacity: 1, filter: "brightness(1)" },
                ],
            { duration: motion === "ripple" ? 360 : 420, delay, easing: ease, fill: "backwards" },
          ),
        );
      });
    }
    return () => anims.forEach((a) => a.cancel());
    // 只在掛載（切換進來）時播一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref}>{children}</div>;
}
