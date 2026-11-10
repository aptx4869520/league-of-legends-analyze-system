import { Tip } from "@/features/common/tip";
import { leader, shareOf } from "@/lib/esports/compare";

/** 比對列一邊的數值：value 用來比大小與畫條，display 是顯示的文字。 */
export interface CompareValue {
  value: number | null;
  display: string;
  /** 附帶的次要數字（例如勝敗、局數）：左側寫在主值後面、右側寫在主值前面，兩側都靠中線（鏡像）。 */
  sub?: string;
}

/**
 * 比對頁（ADR-188）的鏡像數據列（UI_DESIGN 第 16、17 條）：A 藍在左、B 紅在右，數字朝中線對齊；
 * 下方一條滿寬的分段比例條，左段是 A 的占比、右段是 B，各自從外側往中線長；
 * 只有領先段上半透明隊伍色、數字白色加粗，落後方轉灰。
 */
export function CompareRow({
  label,
  hint,
  a,
  b,
  lowerIsBetter = false,
  neutral = false,
}: {
  label: string;
  /** 懸停說明（白話）。 */
  hint?: string;
  a: CompareValue;
  b: CompareValue;
  /** 越小越好（例如名次、死亡數）。 */
  lowerIsBetter?: boolean;
  /** 沒有好壞方向（例如平均時長）：不分領先方，只畫灰條。 */
  neutral?: boolean;
}) {
  const lead = neutral ? null : leader(a.value, b.value, lowerIsBetter);
  const share = shareOf(a.value, b.value, lowerIsBetter);
  const num = (side: "a" | "b") =>
    lead === side
      ? "font-semibold text-foreground"
      : lead === null
        ? "text-foreground/85"
        : "text-muted";
  const seg = (side: "a" | "b") =>
    lead === side ? (side === "a" ? "bg-blue-side/60" : "bg-red-side/60") : "bg-foreground/15";
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_9rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 py-1.5">
      <span className={`text-right text-sm tabular-nums ${num("a")}`}>
        {a.sub ? `${a.display} · ${a.sub}` : a.display}
      </span>
      <span className="text-center text-xs text-muted">
        {hint ? (
          <Tip label={hint} mode="float">
            <span>{label}</span>
          </Tip>
        ) : (
          label
        )}
      </span>
      <span className={`text-left text-sm tabular-nums ${num("b")}`}>
        {b.sub ? `${b.sub} · ${b.display}` : b.display}
      </span>
      {share === null ? (
        <span aria-hidden="true" className="col-span-3 h-0.5 rounded-full bg-foreground/[0.06]" />
      ) : (
        <span aria-hidden="true" className="col-span-3 flex h-0.5 gap-0.5">
          <span
            className={`motion-grow-x h-full rounded-l-full ${seg("a")}`}
            style={{ width: `${share * 100}%` }}
          />
          <span
            className={`motion-grow-x h-full flex-1 rounded-r-full ${seg("b")}`}
            style={{ transformOrigin: "right" }}
          />
        </span>
      )}
    </li>
  );
}

/** 比對頁的區塊：英文主標＋淡色中文副標（UI_DESIGN 第 36 條），以留白與細線分隔、不包卡片。 */
export function CompareSection({
  id,
  title,
  sub,
  aside,
  children,
}: {
  id: string;
  title: string;
  sub: string;
  /** 標題列右側（說明圖示等）。 */
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-t border-border/60 pt-5">
      <h2 id={id} className="mb-3 flex items-center justify-center gap-2 text-sm">
        <span className="font-medium">{title}</span>
        <span className="text-xs text-muted">{sub}</span>
        {aside}
      </h2>
      {children}
    </section>
  );
}
