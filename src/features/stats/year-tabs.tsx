import { CalendarDays } from "@/features/common/icons";
import { FilterMenu } from "@/features/common/filter-menu";

/**
 * 職業賽數據的年份切換（URL `?year=`，ADR-031），保留其他查詢參數；預設年份不寫進網址。
 * 只有一個年份時不顯示。
 */
export function YearTabs({
  basePath,
  years,
  current,
  defaultYear,
  extra = {},
  plain = false,
}: {
  basePath: string;
  years: readonly number[];
  current: number | null;
  defaultYear: number | null;
  extra?: Record<string, string>;
  /** 不畫底色（無底色的篩選列）。 */
  plain?: boolean;
}) {
  if (years.length <= 1) return null;
  const href = (year: number) => {
    const p = new URLSearchParams(extra);
    p.delete("year");
    if (year !== defaultYear) p.set("year", String(year));
    const q = p.toString();
    return q ? `${basePath}?${q}` : basePath;
  };
  // 展開收合式選單（FilterMenu），平常只顯示目前年份。
  return (
    <FilterMenu
      plain={plain}
      label="Year"
      icon={<CalendarDays size={14} aria-hidden="true" />}
      items={years.map((y) => ({
        key: String(y),
        label: String(y),
        href: href(y),
        active: current === y,
      }))}
    />
  );
}
