import { Tip } from "@/features/common/tip";
import { countryFlag } from "@/lib/esports/country-flag";
import type { EventInfoView } from "@/server/services/esports/event-info";

const usd = (v: number) => `$ ${v.toLocaleString("en-US")}`;

/**
 * 賽事的主辦國與總獎金（使用者 2026-11-10，ADR-305）：國旗＋國名 · 獎金，城市與來源懸停顯示。
 * 國家來自 Leaguepedia／Liquipedia，獎金只有國際賽（Liquipedia）；沒有資料整列不顯示。
 */
export function EventHost({
  info,
  className = "",
  stacked = false,
}: {
  info: EventInfoView | null;
  className?: string;
  /**
   * 賽事詳情頁標頭右側（使用者 2026-11-10，ADR-311）：上排小字國旗＋國名、下排放大的獎金，靠右對齊，
   * 不和日期、場數擠在同一行。
   */
  stacked?: boolean;
}) {
  if (!info || (info.countries.length === 0 && info.prizeUsd === null)) return null;
  const source = info.source === "liquipedia" ? "Liquipedia" : "Leaguepedia";
  const tip = [
    info.cities.length > 0 ? `城市：${[...new Set(info.cities)].join("、")}` : null,
    info.prizeUsd !== null ? `總獎金：${usd(info.prizeUsd)}（美元）` : null,
    `來源：${source}（${info.fetchedAt.slice(0, 10)} 取得）`,
  ]
    .filter(Boolean)
    .join("；");
  const places = info.countries.map((c, i) => (
    <span key={c} className="flex items-center gap-1.5">
      {i > 0 && <span className="text-muted/50">/</span>}
      {countryFlag(c) && <span aria-hidden="true">{countryFlag(c)}</span>}
      <span>{c}</span>
    </span>
  ));
  if (stacked)
    return (
      <Tip mode="float" label={tip} align="right" className={`relative z-10 ${className}`}>
        <span className="flex flex-col items-end gap-1 text-right">
          {places.length > 0 && (
            <span className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted">
              {places}
            </span>
          )}
          {info.prizeUsd !== null && (
            <span className="text-2xl font-semibold text-foreground/90 tabular-nums">
              {usd(info.prizeUsd)}
            </span>
          )}
        </span>
      </Tip>
    );
  return (
    <Tip mode="float" label={tip} className={`relative z-10 ${className}`}>
      <span className="flex min-w-0 items-center gap-2 text-sm text-muted">
        {places}
        {info.prizeUsd !== null && (
          <>
            {info.countries.length > 0 && <span className="text-muted/50">·</span>}
            <span className="tabular-nums text-foreground/85">{usd(info.prizeUsd)}</span>
          </>
        )}
      </span>
    </Tip>
  );
}
