/**
 * 樣本多寡的色階（對位表的 Games、H2H）：固定局數門檻，同一個數字在哪一局都是同一色。
 * 局數多不代表好壞，所以用單一暗黃色的明暗，不用紅綠或陣營色。
 *
 * 門檻依實際分布定（2026-05 到 11 月 1,380 局、賽前近一年的局數）：
 * Games 中位數 5、P75 10；H2H 中位數 20、P75 45。兩欄的尺度差很多，不能共用。
 * 最亮一級約佔三成、亮起來（前兩級）約佔近六成。
 */

export type SampleKind = "player" | "h2h";

const THRESHOLDS: Record<SampleKind, { high: number; mid: number }> = {
  player: { high: 10, mid: 5 },
  h2h: { high: 40, mid: 15 },
};

/** 少於這個局數最暗；和勝率「少於 3 局不上色」同一條線。 */
const MIN_GAMES = 3;

export function sampleTone(games: number | null | undefined, kind: SampleKind): string {
  if (!games || games < MIN_GAMES) return "text-muted/60";
  const { high, mid } = THRESHOLDS[kind];
  if (games >= high) return "text-warn";
  if (games >= mid) return "text-warn/65";
  return "text-muted";
}
