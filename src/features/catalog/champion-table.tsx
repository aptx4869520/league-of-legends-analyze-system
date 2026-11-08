"use client";

import Link from "next/link";
import { useState } from "react";
import { CHAMPION_ROLE_LABELS, POSITION_ROLES } from "@/lib/catalog/champion-wiki";
import { championImageUrl } from "@/lib/catalog/images";
import type { Champion, WikiChampion } from "@/lib/domain/catalog";
import { RoleBadge } from "@/features/common/viz";
import { BlueEssenceIcon, RiotPointsIcon } from "@/features/common/currency-icons";
import { NoteTip, Tip } from "@/features/common/tip";
import { formatDateSlash } from "@/lib/format";
import { GameImage } from "./game-image";

/** 價格欄以貨幣圖示表示（名稱懸停才出現）。 */
function HeaderLabel({ sortKey, label }: { sortKey: string | null; label: string }) {
  if (sortKey === "be" || sortKey === "rp")
    return (
      <Tip label={label} mode="float">
        {sortKey === "be" ? <BlueEssenceIcon size={16} /> : <RiotPointsIcon size={16} />}
      </Tip>
    );
  return <>{label}</>;
}

/** 列表需要的 Wiki 欄位（只傳這些，減少頁面資料量）。 */
export type WikiChampionSummary = Pick<
  WikiChampion,
  "roles" | "positions" | "releaseDate" | "price"
>;

type SortKey = "name" | "release" | "be" | "rp";

const COLUMNS: Array<{ key: SortKey | null; label: string; className?: string }> = [
  { key: "name", label: "英雄" },
  { key: null, label: "子職業", className: "hidden md:table-cell" },
  { key: null, label: "定位" },
  { key: "release", label: "上市日期", className: "hidden sm:table-cell" },
  { key: "be", label: "藍色精萃", className: "text-right" },
  { key: "rp", label: "RP", className: "text-right hidden sm:table-cell" },
];

/**
 * 英雄資料表（參考 LoL Wiki「List of champions」）：子職業、定位、上市日期與價格來自 Wiki（Meraki），
 * 點欄位標題排序；Wiki 沒有的新英雄顯示「—」。
 */
export function ChampionTable({
  champions,
  wiki,
  wikiDate,
  versionQuery,
}: {
  champions: Champion[];
  wiki: Record<string, WikiChampionSummary>;
  wikiDate: string | null;
  versionQuery: string;
}) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "name", desc: false });
  const value = (c: Champion): string | number => {
    const w = wiki[c.id];
    switch (sort.key) {
      case "release":
        return w?.releaseDate ?? "";
      case "be":
        return w?.price?.blueEssence ?? -1;
      case "rp":
        return w?.price?.rp ?? -1;
      default:
        return c.name;
    }
  };
  const rows = [...champions].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    const cmp =
      typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y), "zh-Hant");
    return sort.desc ? -cmp : cmp;
  });

  return (
    <div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            {COLUMNS.map((col) => (
              <th
                key={col.label}
                scope="col"
                className={`pb-2 font-normal ${col.className ?? ""}`}
                aria-sort={
                  col.key && sort.key === col.key
                    ? sort.desc
                      ? "descending"
                      : "ascending"
                    : undefined
                }
              >
                {col.key ? (
                  <button
                    type="button"
                    onClick={() =>
                      setSort((s) => ({
                        key: col.key!,
                        desc: s.key === col.key ? !s.desc : col.key !== "name",
                      }))
                    }
                    className={`inline-flex items-center gap-1 ${sort.key === col.key ? "glow-on" : "hover:text-foreground"}`}
                  >
                    <HeaderLabel sortKey={col.key} label={col.label} />
                    {sort.key === col.key && (sort.desc ? " ↓" : " ↑")}
                  </button>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const w = wiki[c.id];
            return (
              <tr key={c.id} className="hover-glow">
                <td className="py-1.5 pr-3">
                  <Link
                    href={`/champions/${c.slug}${versionQuery}`}
                    className="flex items-center gap-2.5"
                  >
                    <GameImage
                      src={championImageUrl(c.version, c.image)}
                      alt=""
                      label={c.name}
                      size={28}
                    />
                    <span className="min-w-0">
                      <span className="block font-medium">{c.name}</span>
                      <span className="block truncate text-xs text-muted">{c.title}</span>
                    </span>
                  </Link>
                </td>
                <td className="hidden py-1.5 pr-3 text-xs text-muted md:table-cell">
                  {w ? w.roles.map((r) => CHAMPION_ROLE_LABELS[r] ?? r).join("・") : "—"}
                </td>
                <td className="py-1.5 pr-3">
                  {w ? (
                    <span className="inline-flex gap-1.5">
                      {w.positions.map((p) => (
                        <RoleBadge key={p} role={POSITION_ROLES[p] ?? p.toLowerCase()} size={14} />
                      ))}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </td>
                <td className="hidden py-1.5 pr-3 text-xs text-muted tabular-nums sm:table-cell">
                  {formatDateSlash(w?.releaseDate)}
                </td>
                <td className="py-1.5 pr-3 text-right text-kw-mana tabular-nums">
                  {w?.price?.blueEssence ?? "—"}
                </td>
                <td className="hidden py-1.5 text-right text-kw-gold tabular-nums sm:table-cell">
                  {w?.price?.rp ?? "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <NoteTip
        className="mt-3"
        label={`子職業、定位、上市日期與價格：LoL Wiki（Meraki${wikiDate ? ` · ${wikiDate}` : ""}），可能已變動。`}
      />
    </div>
  );
}
