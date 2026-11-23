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
/** 欄群組：英文主標＋淡色中文（UI 原則 36）。 */
const GROUPS = [
  { span: 1, label: "禁用" },
  { span: 4, label: "第一輪選角" },
  { span: 1, label: "禁用" },
  { span: 3, label: "第二輪選角" },
];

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
        <thead>
          <tr className="text-xs text-muted">
            <th className="text-left font-normal">Champion</th>
            {DRAFT_SLOTS.map((s, i) => (
              <th key={s} className={`font-normal ${BAN_SLOTS.has(i) ? "text-foreground" : ""}`}>
                <Tip label={SLOT_NAME[i]} mode="float">
                  <span>{s}</span>
                </Tip>
              </th>
            ))}
            <th className="font-normal">
              <Tip label="BP%：被禁或被選的局數佔有 BP 紀錄局數的比例" mode="float" align="right">
                <span>BP%</span>
              </Tip>
            </th>
          </tr>
          <tr className="text-[10px] text-muted/70">
            <th />
            {GROUPS.map((g, i) => (
              <th key={i} colSpan={g.span} className="pb-1 font-normal">
                {g.label}
              </th>
            ))}
            <th />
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
                    <td key={i} className="p-0">
                      {v === 0 ? (
                        <span className="grid h-7 min-w-12 place-items-center text-xs text-muted/30">
                          ·
                        </span>
                      ) : (
                        <Tip
                          label={`${n?.name ?? r.championId}・${SLOT_NAME[i]}：${v} 次（${Math.round((v / heat.games) * 100)}% 的局）`}
                          mode="float"
                          className="block"
                        >
                          <span
                            className={`grid h-7 min-w-12 place-items-center rounded text-xs ${a > 0.45 ? "font-semibold text-background" : "text-foreground"}`}
                            style={{ background: bg }}
                          >
                            {v}
                          </span>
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
