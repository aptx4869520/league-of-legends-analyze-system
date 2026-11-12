import Link from "next/link";
import { Tip } from "@/features/common/tip";
import { type LucideIcon, Gamepad2, User } from "@/features/common/icons";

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
              <Tip label={t.text}>
                <t.icon size={15} aria-hidden="true" />
              </Tip>
            ) : (
              t.text
            )}
          </Link>
        </li>
      ))}
    </ul>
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
  extra = {},
}: {
  basePath: string;
  source: "pro" | "soloq";
  window: string;
  windows: Array<{ key: string; label: string }>;
  extra?: Record<string, string>;
}) {
  const href = (params: Record<string, string>) => {
    const q = new URLSearchParams({ ...extra, ...params }).toString();
    return q ? `${basePath}?${q}` : basePath;
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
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
      {source === "soloq" && (
        <Tabs
          label="時間範圍"
          items={windows.map((w) => ({
            key: w.key,
            text: w.label,
            href: href({ src: "soloq", win: w.key }),
            current: window === w.key,
          }))}
        />
      )}
    </div>
  );
}
