/**
 * 機率色階（UI_DESIGN 第 39 條，使用者 2026-11-07）：機率越高越暖，灰 → 青 → 綠 → 黃 → 橘紅。
 * 門檻固定，不隨當下名單變動，同一個顏色在哪一手都代表差不多的機率。
 * 門檻依職業賽選用的機率分布：第一名常在 5～25%，其餘多在 5% 以下。
 */
export interface ProbabilityTier {
  /** 這一級的下限（0–1）。 */
  from: number;
  label: string;
  /** 文字顏色；高機率加粗，一眼看得到。 */
  text: string;
  /** 比例條（漸層，起點淡、往末端變亮）。 */
  bar: string;
}

// class 要寫完整字串，Tailwind 才掃得到。
export const PROBABILITY_TIERS: readonly ProbabilityTier[] = [
  {
    from: 0.2,
    label: "橘紅",
    text: "text-prob-5 font-semibold",
    bar: "bg-linear-to-r from-prob-5/40 to-prob-5",
  },
  {
    from: 0.1,
    label: "黃",
    text: "text-prob-4 font-semibold",
    bar: "bg-linear-to-r from-prob-4/40 to-prob-4",
  },
  { from: 0.05, label: "綠", text: "text-prob-3", bar: "bg-linear-to-r from-prob-3/40 to-prob-3" },
  { from: 0.03, label: "青", text: "text-prob-2", bar: "bg-linear-to-r from-prob-2/40 to-prob-2" },
  { from: 0, label: "灰", text: "text-prob-1", bar: "bg-linear-to-r from-prob-1/40 to-prob-1" },
];

export function probabilityTier(p: number): ProbabilityTier {
  return PROBABILITY_TIERS.find((t) => p >= t.from) ?? PROBABILITY_TIERS.at(-1)!;
}

/** 色階說明（懸停用）：由低到高。 */
export function probabilityLegend(): string {
  const asc = [...PROBABILITY_TIERS].reverse();
  return asc
    .map((t, i) => {
      const lo = Math.round(t.from * 100);
      const next = asc[i + 1];
      return next ? `${t.label} ${lo}–${Math.round(next.from * 100)}%` : `${t.label} ${lo}% 以上`;
    })
    .join("、");
}
