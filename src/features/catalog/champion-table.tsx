"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { Crosshair, Swords } from "lucide-react";
import {
  ADAPTIVE_TYPE_LABELS,
  ATTACK_TYPE_LABELS,
  CHAMPION_ROLE_LABELS,
  POSITION_ROLES,
} from "@/lib/catalog/champion-wiki";
import { championImageUrl } from "@/lib/catalog/images";
import type { Champion, WikiChampion } from "@/lib/domain/catalog";
import { RoleBadge, roleName } from "@/features/common/viz";
import { BlueEssenceIcon, RiotPointsIcon } from "@/features/common/currency-icons";
import { NoteTip, Tip } from "@/features/common/tip";
import { scoreRingTone } from "@/lib/stats/metric-tone";
import { ChampionIcon } from "./champion-icon";
import { MoveTriangle } from "@/features/rankings/rank-movement";
import { Missing } from "@/features/common/missing";

/** 列表需要的 Wiki 欄位（只傳這些，減少頁面資料量）。 */
export type WikiChampionSummary = Pick<
  WikiChampion,
  "roles" | "positions" | "releaseDate" | "price" | "attackType" | "adaptiveType" | "ratings"
>;

type Rating = keyof NonNullable<WikiChampion["ratings"]>;
type SortKey = "tier" | "name" | "release" | "be" | "rp" | Rating;

/** 今年職業賽的 Tier（與 Pro Stats 的 Score 同一套：同主要位置百分位）。 */
export interface ChampionTableTier {
  tier: "S" | "A" | "B" | "C" | "D";
  score: number;
  rank: number;
  of: number;
  role: string;
  /** 一週前同路線的名次；沒有或換了主要路線時為 null。 */
  previousRank: number | null;
  previousLabel: string | null;
}

/** Riot 官方 0–3 分評分（遊戲用戶端的英雄能力圖）；表頭用縮寫，說明懸停才出現。 */
const RATINGS: Array<{ key: Rating; label: string; tip: string }> = [
  { key: "damage", label: "DMG", tip: "傷害" },
  { key: "toughness", label: "TGH", tip: "坦度" },
  { key: "control", label: "CC", tip: "控場" },
  { key: "mobility", label: "MOB", tip: "機動" },
  { key: "utility", label: "UTL", tip: "輔助能力" },
  { key: "difficulty", label: "Diff", tip: "操作難度" },
];

/** 路線依上、野、中、下、輔排列（Wiki 原順序是主要路線優先，看起來每列不一樣）。 */
const LANE_ORDER = ["top", "jungle", "mid", "bot", "support"];
const laneOf = (p: string) => POSITION_ROLES[p] ?? p.toLowerCase();

const HEAD = "py-2 text-[0.6875rem] font-normal whitespace-nowrap";
const ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const;

/** 三格評分條：不上顏色，只用明暗區分，滿 3 格最亮（整欄常見 3 分，上色會滿版都是黃，UI_DESIGN 第 40 條）。 */
function Pips({ value }: { value: number }) {
  return (
    <span className="flex justify-center gap-0.5" aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className={`h-1 w-3 rounded-full ${
            n > value ? "bg-surface-raised" : value >= 3 ? "bg-foreground/90" : "bg-foreground/45"
          }`}
        />
      ))}
    </span>
  );
}

/**
 * 英雄資料表（參考 LoL Wiki「List of champions」，使用者 2026-11-08 重做）：
 * 職業、路線、近戰／遠程、AD／AP、官方六項評分、上市日期與價格。欄寬固定、職業欄吃剩餘空間；
 * 點表頭排序（評分、日期、價格預設高到低）。Wiki 沒有的新英雄顯示「–」。
 */
export function ChampionTable({
  champions,
  wiki,
  wikiDate,
  versionQuery,
  tiers,
  tierYear,
}: {
  champions: Champion[];
  wiki: Record<string, WikiChampionSummary>;
  wikiDate: string | null;
  versionQuery: string;
  /** 英雄 ID → 今年職業賽 Tier；場次不足的英雄沒有。 */
  tiers: Record<string, ChampionTableTier>;
  tierYear: number | null;
}) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "name", desc: false });
  const value = (c: Champion): string | number => {
    const w = wiki[c.id];
    switch (sort.key) {
      case "tier":
        return tiers[c.id]?.score ?? -1;
      case "name":
        return c.name;
      case "release":
        return w?.releaseDate ?? "";
      case "be":
        return w?.price?.blueEssence ?? -1;
      case "rp":
        return w?.price?.rp ?? -1;
      default:
        return w?.ratings?.[sort.key] ?? -1;
    }
  };
  const rows = [...champions].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    const cmp =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y), "zh-Hant");
    // 同分時依名稱，排序後同一級的英雄才不會亂跳。
    const tie = cmp === 0 ? a.name.localeCompare(b.name, "zh-Hant") : 0;
    return (sort.desc ? -cmp : cmp) || tie;
  });

  const sortable = (
    key: SortKey,
    label: React.ReactNode,
    tip: string,
    align: keyof typeof ALIGN = "center",
  ) => (
    <th
      scope="col"
      className={`${HEAD} ${ALIGN[align]}`}
      aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined}
    >
      <Tip label={tip} mode="float">
        <button
          type="button"
          onClick={() => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== "name" }))}
          className={`group/sort relative inline-flex items-center ${sort.key === key ? "glow-on" : "hover:text-foreground"}`}
        >
          {label}
          <span
            aria-hidden="true"
            className={`absolute left-full ml-0.5 ${sort.key === key ? "" : "opacity-0 transition-opacity group-hover/sort:opacity-50"}`}
          >
            {sort.key === key ? (sort.desc ? "↓" : "↑") : "↕"}
          </span>
        </button>
      </Tip>
    </th>
  );

  return (
    <div data-region>
      {/* 最後一欄右邊多留空間給排序箭頭（箭頭浮在文字右側、不佔寬度；使用者 2026-11-09：最後一欄太擠）。 */}
      <table className="w-full min-w-[60rem] table-fixed text-sm [&_tr>*:last-child]:pr-5">
        {/* 文字欄固定寬度，剩下的空間平均分給評分欄；不讓職業欄撐出一大片空白（使用者 2026-11-08）。 */}
        <colgroup>
          {/* Tier：左距 8＋字母 12＋間距 12＋箭頭 18＝50px；依實際字寬配置，字母→箭頭、箭頭→頭像兩段等距。 */}
          <col className="w-[3.125rem]" />
          <col className="w-56" />
          <col className="w-56" />
          <col className="w-24" />
          <col className="w-14" />
          <col className="w-12" />
          {RATINGS.map((r) => (
            <col key={r.key} />
          ))}
          <col className="w-24" />
          <col className="w-16" />
          <col className="w-16" />
        </colgroup>
        <thead className="sticky top-14 z-20">
          <tr className="text-muted [&>th:first-child]:rounded-l-md [&>th:first-child]:pl-2 [&>th:last-child]:rounded-r-md">
            {sortable(
              "tier",
              "Tier",
              `${tierYear ?? ""} 職業賽 Tier：同主要位置的調整後勝率與 BP% 百分位（與 Pro Stats 的 Score 相同），選用少於 10 場不分級`,
              "left",
            )}
            {sortable("name", "Champion", "英雄（依名稱排序）", "left")}
            <th scope="col" className={`${HEAD} text-left`}>
              <Tip label="子職業（Riot 官方分類）" mode="float">
                <span>Class</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="常見路線" mode="float">
                <span>Roles</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="近戰／遠程" mode="float">
                <span>Range</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              <Tip label="主要傷害類型：AD 物理、AP 魔法" mode="float">
                <span>Type</span>
              </Tip>
            </th>
            {RATINGS.map((r) => (
              <Fragment key={r.key}>
                {sortable(r.key, r.label, `${r.tip}（官方評分 0–3）`)}
              </Fragment>
            ))}
            {/* 日期與價格置中（使用者 2026-11-08）。 */}
            {sortable("release", "Release", "上市日期")}
            {sortable("be", <BlueEssenceIcon size={15} />, "藍色精萃")}
            {sortable("rp", <RiotPointsIcon size={15} />, "RP")}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const w = wiki[c.id];
            const lanes = w
              ? [...w.positions].sort(
                  (a, b) => LANE_ORDER.indexOf(laneOf(a)) - LANE_ORDER.indexOf(laneOf(b)),
                )
              : [];
            const date = w?.releaseDate?.match(/^(\d{4})-(\d{2})-(\d{2})/);
            const dash = <Missing />;
            const t = tiers[c.id];
            return (
              <tr
                key={c.id}
                data-team-search={`${c.name} ${c.slug} ${c.title}`.toLowerCase()}
                className="border-t border-border/50 hover-glow"
              >
                <td className="py-1.5 pl-2 text-left">
                  {t ? (
                    <Tip
                      label={`${roleName(t.role)} ${t.of} 隻中第 ${t.rank} 名 · Score ${t.score}${
                        t.previousRank !== null && t.previousLabel
                          ? `\n${t.previousLabel}: #${t.previousRank}`
                          : ""
                      }`}
                      mode="float"
                    >
                      {/* 等級字母＋同路線名次升降（正三角，綠升紅降，沒變不顯示）：固定「字母 12px｜間距 12px｜箭頭 18px」，
                          英雄欄左距也是 12px，三者等距；字母靠左，與表頭「Tier」和「–」對齊（使用者 2026-11-08）。 */}
                      <span className="inline-grid grid-cols-[0.75rem_1.125rem] items-center gap-3 tabular-nums">
                        <span className={`text-left text-sm ${scoreRingTone(t.score)}`}>
                          {t.tier}
                        </span>
                        <span
                          className={`flex items-center gap-1 text-[0.6875rem] leading-none ${
                            t.previousRank !== null && t.previousRank > t.rank
                              ? "text-win"
                              : "text-loss"
                          }`}
                        >
                          {t.previousRank !== null && t.previousRank !== t.rank && (
                            <>
                              <MoveTriangle up={t.previousRank > t.rank} />
                              {Math.abs(t.previousRank - t.rank)}
                            </>
                          )}
                        </span>
                      </span>
                    </Tip>
                  ) : (
                    // 沒有 Tier 的「–」放在字母那一格，和字母對齊。
                    <span className="inline-grid grid-cols-[0.75rem_1.125rem] gap-3">{dash}</span>
                  )}
                </td>
                <td className="py-1.5 pr-3 pl-4">
                  <span className="flex items-center gap-3">
                    <ChampionIcon
                      slug={c.slug}
                      version={c.version}
                      src={championImageUrl(c.version, c.image)}
                      name={c.name}
                      size={36}
                      className="rounded-md"
                      lit
                    />
                    <Link
                      href={`/champions/${c.slug}${versionQuery}`}
                      className="min-w-0 transition-colors hover:text-warn"
                    >
                      <span className="block truncate font-medium">{c.name}</span>
                      <span className="block truncate text-xs text-muted">{c.title}</span>
                    </Link>
                  </span>
                </td>
                <td className="truncate py-1.5 pr-3 text-xs">
                  {w && w.roles.length > 0 ? (
                    <>
                      <span>{CHAMPION_ROLE_LABELS[w.roles[0]] ?? w.roles[0]}</span>
                      {w.roles.length > 1 && (
                        <span className="text-muted">
                          {" · "}
                          {w.roles
                            .slice(1)
                            .map((r) => CHAMPION_ROLE_LABELS[r] ?? r)
                            .join(" · ")}
                        </span>
                      )}
                    </>
                  ) : (
                    dash
                  )}
                </td>
                <td className="py-1.5 text-center">
                  {w ? (
                    <span className="inline-flex gap-1.5">
                      {lanes.map((p) => (
                        <RoleBadge key={p} role={laneOf(p)} size={14} />
                      ))}
                    </span>
                  ) : (
                    dash
                  )}
                </td>
                <td className="py-1.5 text-center text-muted">
                  {w ? (
                    <Tip label={ATTACK_TYPE_LABELS[w.attackType] ?? w.attackType} mode="float">
                      {w.attackType === "RANGED" ? (
                        <Crosshair size={15} aria-label="遠程" />
                      ) : (
                        <Swords size={15} aria-label="近戰" />
                      )}
                    </Tip>
                  ) : (
                    dash
                  )}
                </td>
                <td className="py-1.5 text-center text-xs text-muted">
                  {w ? (
                    <Tip
                      label={`${ADAPTIVE_TYPE_LABELS[w.adaptiveType] ?? w.adaptiveType}傷害`}
                      mode="float"
                    >
                      <span>{w.adaptiveType === "MAGIC_DAMAGE" ? "AP" : "AD"}</span>
                    </Tip>
                  ) : (
                    dash
                  )}
                </td>
                {RATINGS.map((r) => (
                  <td key={r.key} className="py-1.5 text-center">
                    {w?.ratings ? (
                      <>
                        <span className="sr-only">
                          {r.tip} {w.ratings[r.key]} / 3
                        </span>
                        <Pips value={w.ratings[r.key]} />
                      </>
                    ) : (
                      dash
                    )}
                  </td>
                ))}
                <td className="py-1.5 text-center text-xs tabular-nums">
                  {date ? (
                    <>
                      <span>{date[1]}</span>
                      <span className="text-muted">
                        /{date[2]}/{date[3]}
                      </span>
                    </>
                  ) : (
                    dash
                  )}
                </td>
                <td className="py-1.5 text-center tabular-nums">{w?.price?.blueEssence ?? dash}</td>
                <td className="py-1.5 pr-2 text-center text-muted tabular-nums">
                  {w?.price?.rp ?? dash}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {/* 表格的說明圖示一律放右下角（使用者 2026-11-08）。 */}
      <div className="mt-3 flex justify-end">
        <NoteTip
          align="right"
          label={`職業、路線、近戰／遠程、傷害類型、評分、上市日期與價格：LoL Wiki（Meraki${wikiDate ? ` · ${wikiDate}` : ""}），可能已變動。`}
        />
      </div>
    </div>
  );
}
