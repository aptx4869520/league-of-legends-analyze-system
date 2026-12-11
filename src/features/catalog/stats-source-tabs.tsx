import Link from "next/link";
import { NoteTip, Tip } from "@/features/common/tip";
import { type LucideIcon, CalendarRange, Gamepad2, User } from "@/features/common/icons";
import { PeriodTabs } from "@/features/common/period-tabs";

/**
 * 分頁連結（文字微光標示目前選項，UI_DESIGN 原則 11）。不畫底色（使用者 2026-11-05：篩選列整理成一條無底色的控制列）；
 * 有圖示的項目只顯示圖示，名稱懸停彈出（原則 11 圖示優先）。
 */
function Tabs({
  label,
  items,
}: {
  label: string;
  items: Array<{ key: string; text: string; href: string; current: boolean; icon?: LucideIcon }>;
}) {
  return (
    <ul className="flex flex-wrap gap-0.5" aria-label={label}>
      {items.map((t) => (
        <li key={t.key}>
          <Link
            href={t.href}
            aria-current={t.current ? "page" : undefined}
            className={`inline-flex h-8 items-center rounded-full px-2 text-xs ${
              t.current ? "glow-on" : "text-muted hover-glow"
            }`}
          >
            {t.icon ? (
              // 目前選中的固定顯示文字（使用者 2026-11-12：改成 expand）；其他只放圖示、浮出說明。
              // 文字固定不隨懸停出現，不會推動旁邊的按鈕（懸停才展開會讓游標來回跳）。
              t.current ? (
                <span className="inline-flex items-center gap-1.5">
                  <t.icon size={15} aria-hidden="true" />
                  {t.text}
                </span>
              ) : (
                <Tip label={t.text} mode="float">
                  <t.icon size={15} aria-hidden="true" />
                </Tip>
              )
            ) : (
              t.text
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 目前看的是較早一段期間：日期加提醒。 */
export function OlderRange({ range }: { range: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted tabular-nums">
      {range}
      <NoteTip align="right" label="近期的單排對局還沒更新，先顯示最近一段有資料的期間" />
    </span>
  );
}

/**
 * 英雄頁數據來源：職業賽（Leaguepedia 匯入）或單排（Riot API 爬取，ADR-026）；
 * 單排時另列時間範圍。按鈕文字用英文 Pro／SoloQ（使用者 2026-11-12）。
 */
export function StatsSourceTabs({
  basePath,
  source,
  window,
  windows,
  olderRange = null,
  extra = {},
}: {
  basePath: string;
  source: "pro" | "soloq";
  window: string;
  windows: Array<{ key: string; label: string }>;
  /** 近期沒有單排資料、改看較早一段時的日期（例如「11/1–11/14」，ADR-519）。 */
  olderRange?: string | null;
  extra?: Record<string, string>;
}) {
  const href = (params: Record<string, string>) => {
    const q = new URLSearchParams({ ...extra, ...params }).toString();
    return q ? `${basePath}?${q}` : basePath;
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Tabs
        label="數據來源"
        items={[
          { key: "pro", text: "Pro", href: href({}), current: source === "pro", icon: Gamepad2 },
          {
            key: "soloq",
            text: "SoloQ",
            href: href({ src: "soloq" }),
            current: source === "soloq",
            icon: User,
          },
        ]}
      />
      {/* 與職業賽視圖相同，來源和期間之間用細直線分隔、間距 12px（使用者 2026-11-12：統一區隔方式）。 */}
      {source === "soloq" && <span aria-hidden="true" className="h-4 v-rule" />}
      {source === "soloq" && (
        // 時間範圍：日曆圖示＋目前期間，滑過才橫向展開其他期間（使用者 2026-11-12，與排行頁每日戰況相同）。
        <PeriodTabs
          icon={<CalendarRange size={14} aria-hidden="true" />}
          items={windows.map((w) => ({
            key: w.key,
            label: w.label,
            href: href({ src: "soloq", win: w.key }),
            active: window === w.key,
          }))}
        />
      )}
      {source === "soloq" && olderRange && <OlderRange range={olderRange} />}
    </div>
  );
}
