import Link from "next/link";
import { Globe, Flag, Trophy } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import {
  ALL_COMPETITIONS,
  competitionLabel,
  FEATURED_COMPETITION_IDS,
} from "@/lib/config/competitions";
import { CompetitionGroup } from "./competition-group";

/**
 * 賽事篩選（URL `?comp=`），保留其他查詢參數（ADR-024）：
 * 預設「主賽區」（LCK、LPL、國際賽），可選單一主賽區賽事或「全部賽區」（含其他一級聯賽）。
 * 全部包在一個賽事圖示裡展開收合，選中的賽事帶名稱留在外面（使用者 2026-11-07）。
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
  const tab = (id: string | null) => {
    const active = current === id;
    const mark =
      id === null ? (
        <Flag size={15} aria-hidden="true" />
      ) : id === ALL_COMPETITIONS ? (
        <Globe size={15} aria-hidden="true" />
      ) : (
        <CompetitionMark competition={{ id }} size={18} />
      );
    // 選中時名稱一直展開；其他賽事懸停才從右側展開（UI_DESIGN 原則 18）。
    if (active) {
      return (
        <Link
          href={href(id)}
          aria-current="page"
          className="glow-on inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs tracking-wide"
        >
          {mark}
          <span>{tabLabel(id)}</span>
        </Link>
      );
    }
    return (
      <Tip label={tabLabel(id)}>
        <Link
          href={href(id)}
          aria-label={tabLabel(id)}
          className="inline-flex h-8 items-center rounded-full px-2.5 text-muted opacity-70 hover:text-foreground hover:opacity-100"
        >
          {mark}
        </Link>
      </Tip>
    );
  };
  const ids = [null, ...FEATURED_COMPETITION_IDS, ALL_COMPETITIONS];
  return (
    <ul className="flex flex-wrap items-center gap-1" aria-label="賽事篩選">
      <CompetitionGroup
        label="Events"
        icon={<Trophy size={15} aria-hidden="true" />}
        selected={tab(current)}
        others={ids
          .filter((id) => id !== current)
          .map((id) => (
            <li key={id ?? "featured"}>{tab(id)}</li>
          ))}
      />
    </ul>
  );
}

/** 分頁按鈕的英文標籤（UI_DESIGN 第 36 條）；其他頁面句子裡的中文名稱仍用 competitionLabel。 */
function tabLabel(id: string | null): string {
  if (id === null) return "All Events";
  if (id === ALL_COMPETITIONS) return "All Tier 1";
  return competitionLabel(id);
}
