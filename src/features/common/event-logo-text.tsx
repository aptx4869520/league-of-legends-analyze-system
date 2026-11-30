"use client";
import { AdaptiveLogo } from "./adaptive-logo";

/**
 * 懸停文字裡的賽事名稱前面自動加上賽事 Logo（使用者 2026-11-28：「賽事用 Logo」，全站懸停一次套用）。
 * 只認主要賽事與盃賽：Logo 由 `npm run sync:logos` 下載到 /media/competitions/，檔名固定（盃賽是 webp）。
 * 名稱文字保留（Logo 是輔助辨識，不取代文字，懸停卡要能讀）。
 */
const EVENTS: Array<[RegExp, string]> = [
  // 盃賽（使用者 2026-11-28：盃賽也要有 Logo）放最前面，「LCK Season Opening」才不會先被當成 LCK。
  // 簡寫 AG、Opening 太容易誤判，不收。
  [/LCK Season Opening|LCK Opening/, "lck-opening.webp"],
  [/KeSPA Cup|KeSPA|KeSPA 盃/, "kespa-cup.webp"],
  [/Demacia Cup|Demacia|德瑪西亞盃/, "demacia-cup.webp"],
  [/Asian Games|亞運/, "asian-games.webp"],
  [/Worlds|世界賽/, "worlds"],
  [/MSI|季中賽/, "msi"],
  [/First Stand/, "first-stand"],
  // LCK CL（挑戰者聯賽）不是 LCK，不加 Logo。
  [/LCK(?!\s?CL)/, "lck"],
  [/LPL/, "lpl"],
  [/LEC/, "lec"],
  [/LCS/, "lcs"],
  [/LCP/, "lcp"],
  [/CBLOL/, "cblol"],
  [/EWC/, "ewc"],
];

// 英文名稱前後不能接英文字母（避免 MSIX、LCSA 之類誤判）；中文名稱不限。
const PATTERN = new RegExp(
  EVENTS.map(([re]) =>
    re.source
      .split("|")
      .map((alt) => (/^[A-Za-z]/.test(alt) ? `(?<![A-Za-z])${alt}(?![A-Za-z])` : alt))
      .join("|"),
  ).join("|"),
  "g",
);

function idOf(name: string): string | null {
  return EVENTS.find(([re]) => new RegExp(`^(?:${re.source})$`).test(name))?.[1] ?? null;
}

export function EventLogoText({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(PATTERN)) {
    const id = idOf(m[0]);
    if (!id) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <span key={m.index} className="inline-flex items-center gap-1 align-[-2px]">
        <AdaptiveLogo
          src={`/media/competitions/${id.includes(".") ? id : `${id}.png`}`}
          size={12}
        />
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (out.length === 0) return text;
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}
