/**
 * 數字配色規則（使用者 2026-11-07）：中性數字（局數、次數）維持白色；和分數、勝率、機率有關的依類別配色。
 * - 百分位 Score：區間色階，50% 附近白色，往上綠、往下紅。
 * - 勝率：50% 為界的高低雙色（`probabilityTone`）。
 * - 預測命中率：只有夠高才上單色，低的不算壞事（版本混亂時本來就難猜）。
 * 下一手機率另有固定色階（`probability-tier.ts`）。class 要寫完整字串，Tailwind 才掃得到。
 */
export const SCORE_TIERS = [
  { from: 80, label: "80% 以上深綠", text: "text-win font-semibold" },
  { from: 60, label: "60–80% 淡綠", text: "text-win/75" },
  { from: 40, label: "40–60% 白色", text: "text-foreground" },
  { from: 20, label: "20–40% 淡紅", text: "text-loss/75" },
  { from: 0, label: "20% 以下深紅", text: "text-loss font-semibold" },
] as const;

/** Score 是和歷史比較的百分位（0–100）。 */
export function scoreTone(score: number | null | undefined): string {
  if (score === null || score === undefined) return "text-muted";
  return (SCORE_TIERS.find((t) => score >= t.from) ?? SCORE_TIERS[SCORE_TIERS.length - 1]).text;
}

/** 畫面上的 Score 不帶 %（使用者 2026-11-07：帶 % 容易看成勝率，只在懸停說明顯示）。 */
export const scoreValue = (score: number | null | undefined, digits = 0): string =>
  score === null || score === undefined ? "–" : score.toFixed(digits);

/** 懸停說明用：Score 是百分位，帶 %。 */
export const scoreText = (score: number | null | undefined, digits = 0): string =>
  score === null || score === undefined ? "–" : `${score.toFixed(digits)}%`;

/** 色階說明（懸停用）。 */
export const scoreLegend = (): string => SCORE_TIERS.map((t) => t.label).join("、");

/**
 * 單排近況評分（`formScore`，0–100、50 普通）的級距色（使用者 2026-11-08：分級距顏色、做成圓環，不只用黃色）。
 * 評分會往 50 收，實際多落在 30–70，所以級距比百分位 Score 窄：65 以上金色（突出）、55 以上綠、
 * 45–55 白、35 以上淡紅、35 以下紅。
 */
export const FORM_SCORE_TIERS = [
  { from: 65, label: "65 以上金色", text: "text-kw-gold" },
  { from: 55, label: "55–65 綠色", text: "text-win" },
  { from: 45, label: "45–55 白色", text: "text-foreground/85" },
  { from: 35, label: "35–45 淡紅", text: "text-loss/75" },
  { from: 0, label: "35 以下紅色", text: "text-loss" },
] as const;

export function formScoreTone(score: number | null): string {
  if (score === null) return "text-muted";
  return (
    FORM_SCORE_TIERS.find((t) => score >= t.from) ?? FORM_SCORE_TIERS[FORM_SCORE_TIERS.length - 1]
  ).text;
}

/** 預測命中率（0–1）：回測整體約 56%，60% 以上才算表現好。 */
export const HIT_RATE_GOOD = 0.6;
export function hitRateTone(rate: number | null): string {
  if (rate === null) return "text-muted";
  return rate >= HIT_RATE_GOOD ? "text-win" : "text-foreground";
}

export type MetricKind = "rate" | "score" | "hit" | "neutral";

/** 依數字前面的文字判斷類別（浮出說明用）：只看緊鄰數字的標籤，整句提到勝率不代表每個數字都是勝率。 */
export function metricKind(before: string, value: string): MetricKind {
  const label = before.slice(-6);
  const percent = value.endsWith("%");
  if (percent && /勝率|WR|Lane/i.test(label)) return "rate";
  if (/Score|評分|高於歷史/i.test(label)) return "score";
  if (percent && /命中|Hit|禁用|選用/i.test(label)) return "hit";
  return "neutral";
}

export const numberOf = (value: string): number => Number(value.replace(/[%,+\s]/g, ""));

/**
 * 表格的顏色分級（UI_DESIGN §1 第 40 條，使用者 2026-11-07）：顏色是為了好讀，不是每欄都要有。
 * 多數格子維持白色，只讓真的該注意的數字跳出來；只有主要判斷欄（勝率、Score）用完整色階。
 */

/** value 在 peers 裡的百分位（0–1）；相同的值取中間，只有一個對象時視為中間。 */
export function percentileIn(value: number, peers: readonly number[]): number {
  if (peers.length <= 1) return 0.5;
  const below = peers.filter((v) => v < value).length;
  const same = peers.filter((v) => v === value).length;
  return (below + Math.max(0, same - 1) / 2) / (peers.length - 1);
}

/** 有好壞、沒有天然中間值（KDA、DPM）：只標同路裡明顯突出的，其餘白色。 */
export function outlierPercentileTone(p: number): string {
  if (p >= 0.9) return "text-win";
  if (p <= 0.1) return "text-loss";
  return "";
}

/** 有天然中間值的次要欄（贏線率、金差）：離中間值夠遠才上色，其餘白色。 */
export function outlierMidpointTone(value: number, mid: number, strong: number): string {
  if (value >= mid + strong) return "text-win";
  if (value <= mid - strong) return "text-loss";
  return "";
}

/** 有天然中間值的主要欄（勝率）：高低雙色，超過 strong 才加粗。 */
export function midpointTone(value: number, mid: number, strong: number): string {
  if (value === mid) return "";
  if (value > mid) return value >= mid + strong ? "text-win font-semibold" : "text-win/75";
  return value <= mid - strong ? "text-loss font-semibold" : "text-loss/75";
}

/** 沒有好壞的使用量（BP%、禁用、場數）：不用顏色，只用明暗，越亮越多。 */
export function usageTone(p: number): string {
  if (p >= 0.9) return "font-semibold text-foreground";
  if (p > 0.3) return "text-foreground/80";
  return "text-muted";
}

/**
 * 表格裡的 Score 圓環：單色色階，越高越亮（使用者 2026-11-07）。圈長已經表達高低，
 * 不再用紅綠重複一次；旁邊的 WR 已經有紅綠，低分也多半只是冷門，不一定代表表現差。
 */
export function scoreRingTone(score: number): string {
  if (score >= 80) return "text-kw-gold font-semibold";
  if (score >= 60) return "text-kw-gold/75";
  if (score >= 40) return "text-kw-gold/50";
  return "text-muted";
}
