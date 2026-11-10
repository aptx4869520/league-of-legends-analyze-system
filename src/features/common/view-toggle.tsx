"use client";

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
 */
export function ViewToggle({ storageKey, children }: { storageKey: string; children: ReactNode }) {
  const [view, setView] = useState(0);
  const [dots, setDots] = useState(false);
  const [toggles, setToggles] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const restore = window.setTimeout(() => {
      try {
        const saved = Number(localStorage.getItem(storageKey));
        if (saved === 0 || saved === 1) setView(saved);
      } catch {
        // 私密模式等讀不到時維持預設。
      }
    }, 0);
    return () => {
      window.clearTimeout(restore);
      window.clearTimeout(timer.current);
    };
  }, [storageKey]);
  const toggle = useCallback(() => {
    setView((v) => {
      const next = v === 0 ? 1 : 0;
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
  }, [storageKey]);
  return <Ctx.Provider value={{ view, dots, toggles, toggle }}>{children}</Ctx.Provider>;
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
  /** 兩種檢視的名稱，給螢幕閱讀器。 */
  names: readonly [string, string];
  className?: string;
}) {
  const { view, dots, toggle } = useToggle();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`切換為${names[view === 0 ? 1 : 0]}`}
      className={`hover-glow relative inline-flex cursor-pointer items-center rounded-full ${className}`}
    >
      {label}
      <span
        aria-hidden="true"
        className={`absolute top-1/2 -right-1.5 flex -translate-y-1/2 flex-col gap-[3px] transition-opacity duration-500 ${dots ? "opacity-100" : "opacity-0"}`}
      >
        {[0, 1].map((v) => (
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
 * 只在目前檢視是 `index` 時顯示。`flip` 時切換進來的內容繞水平軸上下翻轉出現
 * （使用者 2026-11-10：Champion Pool 上下旋轉切換，ADR-350）；剛載入時不播。
 */
export function ViewTogglePane({
  index,
  flip = false,
  children,
}: {
  index: 0 | 1;
  flip?: boolean;
  children: ReactNode;
}) {
  const { view, toggles } = useToggle();
  if (view !== index) return null;
  return flip ? <FlipIn play={toggles > 0}>{children}</FlipIn> : <>{children}</>;
}

function FlipIn({ play, children }: { play: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!play || !el?.animate) return;
    const anim = el.animate(
      [
        { transform: "perspective(800px) rotateX(-90deg)", opacity: 0 },
        { transform: "perspective(800px) rotateX(0deg)", opacity: 1 },
      ],
      { duration: 420, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
    return () => anim.cancel();
    // 只在掛載（切換進來）時播一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} style={{ transformOrigin: "50% 0%" }}>
      {children}
    </div>
  );
}
