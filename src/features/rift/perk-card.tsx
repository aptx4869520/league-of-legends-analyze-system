"use client";

/**
 * 符文懸停資訊卡（使用者 2026-11-05：比照裝備資訊卡——主名稱、效果分段、數字與關鍵字上色）。
 * 掛在 body（portal），預設在圖示右側、空間不足改到左側，上下夾在視窗內，所以不會被捲動區或
 * overflow-hidden 的容器裁切。只在滑鼠懸停或鍵盤聚焦（:focus-visible）時出現，點擊後不殘留（UI 原則 31）。
 */
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import type { PerkView } from "@/lib/map/perks";

const CARD_WIDTH = 320;
const GAP = 10;

/** 說明裡的關鍵字 → 顏色（與裝備說明的 --kw-* 一致；適性傷害沿用遊戲內的青色）。 */
const KEYWORDS: Array<[RegExp, string]> = [
  [/適性(?:傷害|之力)/, "text-[#48c4b7]"],
  [/物理傷害/, "text-kw-physical"],
  [/魔法傷害/, "text-kw-magic"],
  [/真實傷害/, "font-semibold text-kw-true"],
  [/治療|回復|生命恢復/, "text-kw-heal"],
  [/護盾/, "text-kw-shield"],
  [/魔力/, "text-kw-mana"],
  [/跑速|移動速度/, "text-kw-speed"],
  [/攻擊速度|攻速/, "text-kw-attack"],
  [/護甲/, "text-kw-armor"],
  [/魔法抗性|魔抗/, "text-kw-mr"],
];
const KEYWORD_RE = new RegExp(KEYWORDS.map(([re]) => re.source).join("|"), "g");

/** 一行說明：關鍵字上色，其餘數字依語境加亮。 */
function RuneLine({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(KEYWORD_RE)) {
    if (m.index > last)
      parts.push(<HighlightNumbers key={last} text={text.slice(last, m.index)} />);
    const tone = KEYWORDS.find(([re]) => re.test(m[0]))?.[1] ?? "";
    parts.push(
      <span key={`k${m.index}`} className={tone}>
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(<HighlightNumbers key={last} text={text.slice(last)} />);
  return <>{parts}</>;
}

/** 「冷卻時間：20秒」這類短標籤行拆成標籤＋數值，放在效果下方的數值區。 */
const STAT_LINE = /^([^：:，。\d]{1,8})[：:]\s*(.+)$/;

export function PerkCard({
  perk,
  color,
  where,
  anchor,
}: {
  perk: PerkView;
  color: string;
  where?: string;
  anchor: DOMRect;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const height = ref.current?.offsetHeight ?? 0;
    const right = anchor.right + GAP;
    const left =
      right + CARD_WIDTH <= window.innerWidth - GAP
        ? right
        : Math.max(GAP, anchor.left - GAP - CARD_WIDTH);
    const top = Math.min(Math.max(GAP, anchor.top - 8), window.innerHeight - height - GAP);
    setPos({ left, top: Math.max(GAP, top) });
  }, [anchor, perk]);

  const effects: string[] = [];
  const stats: Array<[string, string]> = [];
  for (const line of perk.long) {
    const m = line.match(STAT_LINE);
    if (m && effects.length > 0) stats.push([m[1]!.trim(), m[2]!]);
    else effects.push(line);
  }

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className="motion-card pointer-events-none fixed z-50 max-h-[calc(100vh-20px)] overflow-hidden rounded-xl bg-surface-raised p-4 text-sm shadow-2xl shadow-black/50 ring-1 ring-border"
      style={{
        width: CARD_WIDTH,
        left: pos?.left ?? -9999,
        top: pos?.top ?? 0,
        visibility: pos ? "visible" : "hidden",
      }}
    >
      <div className="flex items-center gap-3">
        <span
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#0b0d12]"
          style={{ boxShadow: `0 0 0 1.5px ${color}, 0 0 14px -3px ${color}` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文圖示 */}
          <img src={perk.icon} alt="" width={36} height={36} className="size-9" />
        </span>
        <div className="min-w-0">
          <p className="text-base font-semibold" style={{ color }}>
            {perk.name}
          </p>
          {where && <p className="text-xs text-muted">{where}</p>}
        </div>
      </div>

      <div className="mt-3 space-y-1.5 border-t border-border pt-3 text-xs leading-relaxed text-foreground/85">
        {effects.map((line, i) => (
          <p key={i}>
            <RuneLine text={line} />
          </p>
        ))}
      </div>

      {stats.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-3 text-xs leading-relaxed">
          {stats.map(([k, v], i) => (
            <Fragment key={i}>
              <dt className="text-muted">{k}</dt>
              <dd className="text-foreground/85">
                <RuneLine text={v} />
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
    </div>,
    document.body,
  );
}

/** 包住符文圖示：懸停或鍵盤聚焦時顯示 PerkCard，移開或失焦即關閉。 */
export function PerkHover({
  perk,
  color,
  where,
  children,
}: {
  perk: PerkView;
  color: string;
  where?: string;
  children: React.ReactNode;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  return (
    <span
      className="inline-flex"
      onPointerEnter={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      onPointerLeave={() => setAnchor(null)}
      onFocus={(e) =>
        e.target.matches(":focus-visible") && setAnchor(e.currentTarget.getBoundingClientRect())
      }
      onBlur={() => setAnchor(null)}
    >
      {children}
      {anchor && <PerkCard perk={perk} color={color} where={where} anchor={anchor} />}
    </span>
  );
}

/**
 * 符文頁按鈕的浮出說明（使用者 2026-11-05：空圓格不再寫「選擇…」，改成懸停浮出、美化過的說明）：
 * 掛在 body、出現在元素右側並垂直置中；標題用該系顏色、左側一條色條，下方可加一行提示。
 * 懸停或鍵盤聚焦時出現，按下（pointerdown）、移開或失焦就消失，點擊後不殘留（UI 原則 31）。
 */
export function HoverLabel({
  label,
  hint,
  color,
  children,
}: {
  label: string;
  hint?: string;
  color: string;
  children: React.ReactNode;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  return (
    <span
      className="inline-flex"
      onPointerEnter={(e) => setAnchor(e.currentTarget.getBoundingClientRect())}
      onPointerLeave={() => setAnchor(null)}
      onPointerDown={() => setAnchor(null)}
      onFocus={(e) =>
        e.target.matches(":focus-visible") && setAnchor(e.currentTarget.getBoundingClientRect())
      }
      onBlur={() => setAnchor(null)}
    >
      {children}
      {anchor &&
        createPortal(
          <div
            role="tooltip"
            className="motion-card pointer-events-none fixed z-50 flex max-w-[16rem] -translate-y-1/2 gap-2.5 rounded-lg bg-surface-raised/95 py-2 pr-3.5 pl-2.5 shadow-xl shadow-black/50 ring-1 ring-border backdrop-blur-sm"
            style={{ left: anchor.right + 12, top: anchor.top + anchor.height / 2 }}
          >
            <span
              aria-hidden="true"
              className="w-0.5 shrink-0 rounded-full"
              style={{ background: color, boxShadow: `0 0 6px ${color}` }}
            />
            <span className="min-w-0">
              <span className="block text-sm font-semibold tracking-wide" style={{ color }}>
                {label}
              </span>
              {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
            </span>
          </div>,
          document.body,
        )}
    </span>
  );
}
