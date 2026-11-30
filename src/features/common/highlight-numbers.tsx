/**
 * 數據文字中的數字加亮（UI_DESIGN 原則 29，使用者 2026-11-04）：整串灰白色的數據文字裡，數字改用較亮的顏色，
 * 一眼就能抓到數值。顏色依語境判斷：
 * - 勝率（前面寫「勝率」或「WR」的百分比）：過半綠、未過半紅、剛好五成白色。
 * - 其他數字：亮黃色（站內暗黃色的亮版）。
 * 呼叫端可用 tone 覆寫特定數字的顏色（例如改版數值的增減）。
 */
import { HIT_RATE_GOOD, metricKind, numberOf } from "@/lib/stats/metric-tone";

/** 數字連同緊接的單位（%、秒、次、點、層、碼）一起上色，例如「8 秒」「3 次」「30%」。 */
// 不算緊接在英文字母後面的數字：T1、G2 是名字，不是數值。
const NUMBER = /((?<![A-Za-z])[+-]?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|秒|次|點|層|碼))?)/;

export type NumberTone = "gold" | "win" | "loss" | "plain" | "win-soft" | "loss-soft";

const TONE_CLASS: Record<NumberTone, string> = {
  gold: "text-kw-gold",
  win: "text-win",
  loss: "text-loss",
  plain: "text-foreground",
  "win-soft": "text-win/75",
  "loss-soft": "text-loss/75",
};

/** 依數字前面的文字判斷顏色。 */
export function contextTone(before: string, value: string): NumberTone {
  const label = before.slice(-6);
  if (/勝率|WR/i.test(label) && value.endsWith("%")) {
    const n = Number(value.replace(/[%,+\s]/g, ""));
    return n > 50 ? "win" : n < 50 ? "loss" : "plain";
  }
  return "gold";
}

/**
 * 浮出說明的數字（使用者 2026-11-07）：中性數字白色；勝率 50% 為界雙色；Score 依區間色階；命中率夠高才上色。
 * 裝備與技能說明不走這裡，遊戲數值維持原本的亮黃色。
 */
export function tipNumberTone(value: string, before: string): NumberTone {
  const n = numberOf(value);
  switch (metricKind(before, value)) {
    case "rate":
      return n > 50 ? "win" : n < 50 ? "loss" : "plain";
    case "score":
      // 帶正負號的是加減分（「成就加分 +8」），不是 0～100 的分數：加分綠、扣分紅。
      if (/^[+-]/.test(value)) return value.startsWith("+") ? "win" : "loss";
      return n >= 80
        ? "win"
        : n >= 60
          ? "win-soft"
          : n >= 40
            ? "plain"
            : n >= 20
              ? "loss-soft"
              : "loss";
    case "bonus":
      return n > 0 ? "win" : n < 0 ? "loss" : "plain";
    case "hit":
      return n >= HIT_RATE_GOOD * 100 ? "win" : "plain";
    default:
      return "plain";
  }
}

export function HighlightNumbers({
  text,
  tone,
  renderText,
}: {
  text: string;
  /** 覆寫某個數字的顏色；回傳 undefined 時用語境判斷。 */
  tone?: (value: string, before: string) => NumberTone | undefined;
  /** 非數字的文字段怎麼畫（例如懸停卡把賽事名稱加上 Logo）；預設原樣。 */
  renderText?: (text: string) => React.ReactNode;
}) {
  // 先算出每段之前的文字（判斷語境用），render 時不改變數。
  const parts = text.split(NUMBER);
  const segments = parts.map((part, i) => ({
    part,
    isNumber: i % 2 === 1,
    before: parts.slice(0, i).join(""),
  }));
  return (
    <>
      {segments.map(({ part, isNumber, before }, i) => {
        if (!isNumber) return renderText ? <span key={i}>{renderText(part)}</span> : part;
        const t = tone?.(part, before) ?? contextTone(before, part);
        return (
          <span key={i} className={`tabular-nums ${TONE_CLASS[t]}`}>
            {part}
          </span>
        );
      })}
    </>
  );
}
