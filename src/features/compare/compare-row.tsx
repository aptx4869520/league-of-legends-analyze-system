import { MISSING, Missing, orMissing } from "@/features/common/missing";
import { Tip } from "@/features/common/tip";
import { leader, shareOf } from "@/lib/esports/compare";

/** 比對列一邊的數值：value 用來比大小與畫條，display 是顯示的文字。 */
export interface CompareValue {
  value: number | null;
  display: string;
  /** 附帶的次要數字（例如勝敗、局數）：左側寫在主值後面、右側寫在主值前面，兩側都靠中線（鏡像）。 */
  sub?: string;
  /** 數值前的圖示（例如單排段位徽章，ADR-386）；鏡像列中左側放在數值右邊、右側放在左邊，都靠中線。 */
  icon?: React.ReactNode;
  /** 懸停說明（例如完整段位名稱）。 */
  title?: string;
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
      <span
        className={`flex items-center justify-end gap-1.5 text-right text-sm tabular-nums ${num("a")}`}
        title={a.title}
      >
        {a.display === MISSING && !a.sub ? (
          <Missing className="w-full" />
        ) : (
          [a.display, a.sub].filter(Boolean).join(" · ")
        )}
        {a.icon}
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
      <span
        className={`flex items-center justify-start gap-1.5 text-left text-sm tabular-nums ${num("b")}`}
        title={b.title}
      >
        {b.icon}
        {b.display === MISSING && !b.sub ? (
          <Missing className="w-full" />
        ) : (
          [b.sub, b.display].filter(Boolean).join(" · ")
        )}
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
  /** 主標；可以是元件（例如切換按鈕）。 */
  title: React.ReactNode;
  /** 副標：懸停主標時以浮出卡片顯示；省略時沒有卡片。 */
  sub?: string;
  /** 標題列右側（說明圖示等）。 */
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="pt-2">
      {/* 只顯示主標，副標改在浮出卡片；標題左右各一條往外淡出的細線（使用者 2026-11-10，ADR-335）。 */}
      <h2 id={id} className="mb-4 flex items-center justify-center gap-3 text-sm">
        <span
          aria-hidden="true"
          className="h-px flex-1 bg-linear-to-l from-foreground/25 to-transparent"
        />
        <span className="flex items-center gap-2">
          {sub ? (
            <Tip label={sub} mode="float">
              <span className="font-medium">{title}</span>
            </Tip>
          ) : (
            <span className="font-medium">{title}</span>
          )}
          {aside}
        </span>
        <span
          aria-hidden="true"
          className="h-px flex-1 bg-linear-to-r from-foreground/25 to-transparent"
        />
      </h2>
      {children}
    </section>
  );
}

/** 數字表的一欄（比對項目）：與 CompareRow 相同的資料。 */
export interface CompareMetric {
  label: string;
  hint?: string;
  a: CompareValue;
  b: CompareValue;
  lowerIsBetter?: boolean;
  neutral?: boolean;
}

/**
 * 比對的數字表檢視（使用者 2026-11-10，ADR-334）：兩隊各一列、每個比對項目一欄，數字上下並排。
 * 欄太多時每 `perTable` 欄分一張表上下排，不必橫向捲動；樣式同全站小型數據表（.data-table）。
 * 有好壞方向的欄領先方白色加粗、另一方轉灰；沒有方向的欄兩邊都一般白；次要數字放主值下方。
 */
export function CompareTable({
  sides,
  metrics,
  perTable = 8,
}: {
  /** 列首：兩隊的 Logo＋名稱（已含連結）。 */
  sides: readonly [React.ReactNode, React.ReactNode];
  metrics: readonly CompareMetric[];
  perTable?: number;
}) {
  const chunks: CompareMetric[][] = [];
  for (let i = 0; i < metrics.length; i += perTable) chunks.push(metrics.slice(i, i + perTable));
  const cell = (m: CompareMetric, side: "a" | "b") => {
    const lead = m.neutral ? null : leader(m.a.value, m.b.value, m.lowerIsBetter);
    const v = side === "a" ? m.a : m.b;
    const tone =
      lead === null
        ? "text-foreground/85"
        : lead === side
          ? "font-semibold text-foreground"
          : "text-muted";
    return (
      <td key={m.label} className="text-center tabular-nums">
        {/* 欄寬固定：太長的內容截斷加刪節號，不壓到隔壁欄（ADR-386）；完整內容懸停 title。 */}
        <span
          className="flex min-w-0 flex-col items-center gap-1 leading-none"
          title={v.title ?? (v.sub ? `${v.display} · ${v.sub}` : v.display)}
        >
          {v.icon ? (
            <span className={`flex max-w-full items-center gap-1 ${tone}`}>
              {v.icon}
              {v.display && <span className="min-w-0 truncate">{orMissing(v.display, true)}</span>}
            </span>
          ) : (
            <span className={`max-w-full truncate ${tone}`}>{orMissing(v.display)}</span>
          )}
          {v.sub && <span className="max-w-full truncate text-[11px] text-muted">{v.sub}</span>}
        </span>
      </td>
    );
  };
  return (
    <div className="space-y-5">
      {chunks.map((cols) => (
        <div key={cols[0].label} className="overflow-x-auto">
          <table className="data-table w-full min-w-[36rem] table-fixed text-sm whitespace-nowrap">
            <colgroup>
              {/* 列首窄一點，讓出寬度給數據欄（使用者 2026-11-11，ADR-386）。 */}
              <col className="w-28" />
            </colgroup>
            <thead>
              <tr>
                <th />
                {cols.map((m) => (
                  <th key={m.label} className="text-center">
                    {m.hint ? (
                      <Tip label={m.hint} mode="float">
                        <span>{m.label}</span>
                      </Tip>
                    ) : (
                      m.label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(["a", "b"] as const).map((side, i) => (
                <tr key={side}>
                  <th scope="row" className="text-left font-semibold">
                    {sides[i]}
                  </th>
                  {cols.map((m) => cell(m, side))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
