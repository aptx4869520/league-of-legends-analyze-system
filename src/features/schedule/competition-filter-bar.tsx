/**
 * 首頁賽事篩選列（使用者 2026-11-25：原本 All｜MAIN Logo…｜CUPS Logo…｜SHOW 的文字組名夾在 Logo 之間很怪）。
 * 定案 A：左邊 All／Main／Cups／Show 分段切換，右邊只列目前這一組的 Logo（D 版組名小標在上方，未採用）。
 * 伺服器元件；網址由頁面傳入（保留 view 等其他參數）。
 */
import Link from "next/link";
import { TrophyAll, TrophyCup, TrophyMain, TrophyStar } from "@/features/common/icons";
import { CompetitionMark } from "./competition-mark";

type Item = { id: string; code: string; logo?: string | null; finished?: boolean };
type Group = { key: string; label: string; list: ReadonlyArray<Item> };

const iconLink = (active: boolean) =>
  `inline-flex h-8 items-center rounded-full px-[clamp(4px,0.6vw,8px)] text-sm ${
    active ? "glow-on" : "text-muted hover-glow hover:text-foreground"
  }`;

export function CompetitionFilterBar({
  groups,
  competitionId,
  groupKey,
  allHref,
  groupHref,
  competitionHref,
}: {
  groups: readonly Group[];
  competitionId: string | null;
  groupKey: string | null;
  allHref: string;
  groupHref: (key: string) => string;
  competitionHref: (id: string) => string;
}) {
  const allActive = !competitionId && !groupKey;
  // 表演賽活動（id 為 event:<slug>）用同步下來的活動 Logo，沒有 Logo 時用 Show 的星形獎盃；名稱懸停顯示。
  const groupItems = (g: Group) =>
    g.list.map((c) => {
      const markId = c.logo ?? (c.id.startsWith("event:") ? null : c.id);
      return (
        <Link
          key={c.id}
          href={competitionHref(c.id)}
          aria-current={competitionId === c.id ? "page" : undefined}
          aria-label={c.code}
          className={iconLink(competitionId === c.id)}
        >
          {markId ? (
            <CompetitionMark competition={{ id: markId }} size={22} />
          ) : (
            <TrophyStar size={18} aria-hidden="true" />
          )}
          <span aria-hidden="true" className="tip-label">
            <span>{c.code}</span>
          </span>
        </Link>
      );
    });

  // 目前這一組：選了單一賽事就是它所在的組，否則是選中的組（All 時改列全部）。
  const current =
    groups.find((g) => g.list.some((c) => c.id === competitionId)) ??
    groups.find((g) => g.key === groupKey) ??
    groups[0];
  // 分組用獎盃圖示（使用者 2026-11-25 選 M1＋C2＋S2），組名懸停才出現；和其他組一樣灰色，選中才亮（使用者 2026-11-25）。
  const ICONS: Record<string, React.ReactNode> = {
    All: <TrophyAll size={18} aria-hidden="true" />,
    Main: <TrophyMain size={18} aria-hidden="true" />,
    Cups: <TrophyCup size={18} aria-hidden="true" />,
    Show: <TrophyStar size={18} aria-hidden="true" />,
  };
  const tab = (label: string, href: string, active: boolean) => (
    <Link
      key={label}
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={label}
      className={`inline-flex h-9 items-center rounded-full px-2.5 text-xs ${
        active ? "glow-on" : "text-muted hover-glow hover:text-foreground"
      }`}
    >
      {ICONS[label] ?? label}
      {ICONS[label] && (
        <span aria-hidden="true" className="tip-label">
          <span>{label}</span>
        </span>
      )}
    </Link>
  );
  return (
    // 分組與 Logo 各一張膠囊卡片分開（使用者 2026-11-25：兩區要有分隔）；Logo 依寬度自動縮放
    //（--logo 在 14～22px 之間跟著視窗寬度變化），All 時組與組之間用細直線分開。
    // 上距 6px：上方檢視切換列 38px＋6px＝側欄標題 36px＋8px，篩選列和左右兩欄的第一張卡切齊（使用者 2026-11-26）。
    <nav aria-label="賽事篩選" className="mt-1.5 flex items-center gap-3 overflow-x-auto">
      <div
        role="group"
        aria-label="賽事分組"
        className="flex shrink-0 items-center gap-0.5 rounded-full bg-surface p-0.5"
      >
        {tab("All", allHref, allActive)}
        {groups.map((g) =>
          tab(
            g.label,
            groupHref(g.key),
            groupKey === g.key || g.list.some((c) => c.id === competitionId),
          ),
        )}
      </div>
      <div className="flex min-w-0 items-center rounded-full bg-surface px-1.5 py-0.5 whitespace-nowrap [--logo:clamp(14px,1.25vw,18px)] [&_.logo-lit]:!size-[var(--logo)] [&_img]:!size-[var(--logo)] [&_svg]:!size-[var(--logo)]">
        {allActive
          ? groups
              // All 時 Show 只列還沒結束的活動，避免整排都是往年表演賽（使用者 2026-11-25）。
              .map((g) =>
                g.key === "show" ? { ...g, list: g.list.filter((c) => !c.finished) } : g,
              )
              .filter((g) => g.list.length > 0)
              .map((g, i) => (
                <span key={g.key} className="flex items-center">
                  {i > 0 && <span aria-hidden="true" className="mx-2 h-5 w-px bg-foreground/25" />}
                  {groupItems(g)}
                </span>
              ))
          : current && groupItems(current)}
      </div>
    </nav>
  );
}
