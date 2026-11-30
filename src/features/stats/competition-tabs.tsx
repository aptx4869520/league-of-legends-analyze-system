import { FilterMenu } from "@/features/common/filter-menu";
import { Flag, TrophyAll } from "@/features/common/icons";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import {
  ALL_COMPETITIONS,
  competitionLabel,
  FEATURED_COMPETITION_IDS,
} from "@/lib/config/competitions";

/**
 * 賽事篩選（URL `?comp=`），保留其他查詢參數（ADR-024）：
 * 預設「主賽區」（LCK、LPL、國際賽），可選單一主賽區賽事或「全部賽區」（含其他一級聯賽）。
 * 下拉選單（使用者 2026-11-08，ADR-192；原本是往右展開一排 Logo）：按鈕顯示選中賽事的 Logo 與名稱，
 * 選項是 Logo＋名稱，和排行頁的賽區選單相同；展開時不推開同一列的其他篩選。
 */
export function CompetitionTabs({
  basePath,
  current,
  extra = {},
}: {
  basePath: string;
  current: string | null;
  extra?: Record<string, string>;
}) {
  const href = (comp: string | null) => {
    const p = new URLSearchParams(extra);
    if (comp) p.set("comp", comp);
    const q = p.toString();
    return q ? `${basePath}?${q}` : basePath;
  };
  const mark = (id: string | null) =>
    id === null ? (
      <Flag size={15} aria-hidden="true" />
    ) : id === ALL_COMPETITIONS ? (
      <TrophyAll size={17} aria-hidden="true" />
    ) : (
      <CompetitionMark competition={{ id }} size={18} />
    );
  const ids = [null, ...FEATURED_COMPETITION_IDS, ALL_COMPETITIONS];
  return (
    <FilterMenu
      label="Event"
      icon={<Flag size={15} aria-hidden="true" />}
      plain
      items={ids.map((id) => ({
        key: id ?? "featured",
        label: tabLabel(id),
        href: href(id),
        active: current === id,
        icon: mark(id),
      }))}
    />
  );
}

/** 選項的英文標籤（UI_DESIGN 第 36 條）；其他頁面句子裡的中文名稱仍用 competitionLabel。 */
function tabLabel(id: string | null): string {
  if (id === null) return "All Events";
  if (id === ALL_COMPETITIONS) return "All Tier 1";
  return competitionLabel(id);
}
