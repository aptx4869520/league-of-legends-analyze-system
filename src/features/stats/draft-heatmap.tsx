import Link from "next/link";
import { GameImage } from "@/features/catalog/game-image";
import { ChampionHover } from "@/features/catalog/champion-icon";
import { NoteTip, Tip } from "@/features/common/tip";
import { championImageUrl } from "@/lib/catalog/images";
import { BAN_SLOTS, DRAFT_SLOTS, type DraftSlotHeat } from "@/server/services/draft/draft-slots";

/** 欄位的中文說明（懸停用）。 */
const SLOT_NAME = [
  "第一輪禁用",
  "第 1 手",
  "第 2–3 手",
  "第 4–5 手",
  "第 6 手",
  "第二輪禁用",
  "第 7 手",
  "第 8–9 手",
  "第 10 手",
];
/** 欄群組：標籤一律英文、不中英混用（使用者 2026-11-23，UI 原則 36）；禁用欄的欄名已是 Ban，不重複標。 */
const GROUPS = [
  { span: 1, label: "" },
  { span: 4, label: "Phase 1 Picks" },
  { span: 1, label: "" },
  { span: 3, label: "Phase 2 Picks" },
];

/** 每個順位欄所屬群組的標籤（"" 表示沒有群組標籤，表頭跨兩列）。 */
const GROUP_OF = GROUPS.flatMap((g) => Array.from({ length: g.span }, () => g.label));

/**
 * 英雄 × BP 順位熱圖（使用者 2026-11-23，ADR-505：Champions 表格保留，可切換成熱圖）：
 * 每格＝這隻英雄在該順位被禁或被選的次數，越亮越多；禁用灰階、選角金色（只讓關鍵處有顏色）。
 * 看得出強勢角是第一輪就禁掉、留到第一手搶，還是第二輪才處理。依 BP 次數排序。
 */
export function DraftHeatmap({
  heat,
  names,
}: {
  heat: DraftSlotHeat;
  names: Map<string, { name: string; slug: string; image: string; version: string }>;
}) {
  if (heat.games === 0 || heat.rows.length === 0)
    return (
      <div className="rounded-xl bg-surface p-6">
        <NoteTip label="這個範圍沒有 BP 順序紀錄" />
      </div>
    );
  const max = Math.max(1, ...heat.rows.flatMap((r) => r.counts));
  return (
    <div className="overflow-x-auto rounded-xl bg-surface px-4 py-3">
      <table className="w-full border-separate border-spacing-[3px] text-sm tabular-nums">
        {/*
         * 表頭（使用者 2026-11-23）：上列欄名、下列 Phase 標籤；下列沒有標籤的格子（英雄、兩個禁用、BP%）
         * 與上列合併成一格，字上下左右置中，不留空白的灰底格。欄寬維持原本的分配。
         */}
        <thead>
          <tr className="text-xs text-muted">
            <th rowSpan={2} className="text-center align-middle font-normal">
              Champion
            </th>
            {DRAFT_SLOTS.map((s, i) => {
              const merged = GROUP_OF[i] === "";
              return (
                <th
                  key={s}
                  rowSpan={merged ? 2 : undefined}
                  className={`font-normal ${merged ? "align-middle" : ""} ${BAN_SLOTS.has(i) ? "text-foreground" : ""}`}
                >
                  <Tip label={SLOT_NAME[i]} mode="float">
                    <span>{s}</span>
                  </Tip>
                </th>
              );
            })}
            <th rowSpan={2} className="align-middle font-normal">
              <Tip label="BP%：被禁或被選的局數佔有 BP 紀錄局數的比例" mode="float" align="right">
                <span>BP%</span>
              </Tip>
            </th>
          </tr>
          <tr className="text-[10px] text-muted/70">
            {GROUPS.filter((g) => g.label).map((g) => (
              <th key={g.label} colSpan={g.span} className="pb-1 font-normal">
                {g.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {heat.rows.map((r) => {
            const n = names.get(r.championId);
            return (
              <tr key={r.championId}>
                <td className="pr-3 whitespace-nowrap">
                  {n ? (
                    <Link
                      href={`/champions/${n.slug}`}
                      className="flex items-center gap-2 hover:text-accent"
                    >
                      <ChampionHover src={championImageUrl(n.version, n.image)}>
                        <GameImage
                          src={championImageUrl(n.version, n.image)}
                          alt=""
                          label={n.name}
                          size={24}
                        />
                      </ChampionHover>
                      <span className="truncate">{n.name}</span>
                    </Link>
                  ) : (
                    <span className="text-muted">#{r.championId}</span>
                  )}
                </td>
                {r.counts.map((v, i) => {
                  const a = v / max;
                  const ban = BAN_SLOTS.has(i);
                  // 禁用灰階、選角暗黃；越多越亮，亮到一半以上時數字改深色才看得清。
                  const bg =
                    v === 0
                      ? undefined
                      : ban
                        ? `color-mix(in srgb, var(--foreground) ${Math.round(6 + a * 50)}%, transparent)`
                        : `color-mix(in srgb, var(--kw-gold) ${Math.round(8 + a * 75)}%, transparent)`;
                  return (
                    // 底色直接上在儲存格：撐滿整欄，與表頭同一條中線（使用者 2026-11-23：沒有對齊）。
                    <td
                      key={i}
                      className={`h-7 min-w-12 rounded p-0 text-center text-xs ${v === 0 ? "text-muted/30" : `mark-cell ${a > 0.45 ? "font-semibold text-background" : "text-foreground"}`}`}
                      style={
                        { background: bg, "--mark-color": "var(--kw-gold)" } as React.CSSProperties
                      }
                    >
                      {v === 0 ? (
                        "·"
                      ) : (
                        <Tip
                          label={`${n?.name ?? r.championId}・${SLOT_NAME[i]}：${v} 次（${Math.round((v / heat.games) * 100)}% 的局）`}
                          mode="float"
                        >
                          <span>{v}</span>
                        </Tip>
                      )}
                    </td>
                  );
                })}
                <td className="pl-2 text-center text-xs text-muted">
                  {Math.round((r.total / heat.games) * 100)}%
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
