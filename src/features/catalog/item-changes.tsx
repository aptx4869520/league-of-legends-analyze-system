import { Equal } from "@/features/common/icons";
import { GoldStackIcon } from "@/features/common/currency-icons";
import { SubTip, Tip } from "@/features/common/tip";
import { isEmptyItemDiff, type ItemDiff } from "@/lib/catalog/diff";
import { ITEM_STAT_EN } from "@/lib/catalog/item-groups";
import { Missing } from "@/features/common/missing";

/** 「45」「40%」→ 數字；無法解析回傳 null。 */
const num = (v: string | null) => (v === null ? null : Number.parseFloat(v));

/**
 * 裝備改版差異（使用者 2026-11-12：常用英雄下方比照英雄頁新增）：與英雄頁 ChampionChanges 相同的版面——
 * 英文主標＋副標（比對範圍在懸停）、卡片內版本列；沒差異只放 = 符號，有差異逐項列出。
 * 配色比照技能文字：欄位與舊值灰、新值亮黃，升降紅綠；價格上漲對買家不利，漲價紅、降價綠。
 */
export function ItemChanges({
  version,
  changes,
}: {
  version: string;
  changes: { fromVersion: string; diff: ItemDiff } | null;
}) {
  const empty = changes ? isEmptyItemDiff(changes.diff) : true;
  return (
    <section aria-labelledby="item-changes-heading" className="mt-8">
      <h2
        id="item-changes-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        Patch Changes
        <SubTip
          label={
            changes
              ? "Data Dragon 價格、屬性、合成材料與效果說明比對；官方 patch notes 文字不在比對範圍。"
              : "需要先同步前一個版本才能比較（例如 npm run sync:catalog -- --version 前一版）。"
          }
        >
          改版差異
        </SubTip>
      </h2>
      <div className="rounded-xl bg-surface p-4">
        {changes ? (
          <p className="flex items-center gap-2 text-sm text-muted tabular-nums">
            <span>
              {changes.fromVersion} → <span className="text-foreground">{version}</span>
            </span>
            {empty && (
              <Tip label="價格、屬性與效果沒有差異" mode="float" focusable>
                <Equal size={14} className="text-win/80" aria-label="價格、屬性與效果沒有差異" />
              </Tip>
            )}
          </p>
        ) : (
          <p className="text-sm text-muted">尚無前一版本可比對</p>
        )}
        {changes && !empty && (
          <ul className="mt-2 space-y-2 text-sm">
            {changes.diff.gold && (
              <li className="flex flex-wrap items-center gap-x-1.5 text-muted tabular-nums">
                <GoldStackIcon size={14} />
                <span>Price：</span>
                {changes.diff.gold.from} →{" "}
                <span className="font-semibold text-kw-gold">{changes.diff.gold.to}</span>
                <Delta
                  from={changes.diff.gold.from}
                  to={changes.diff.gold.to}
                  higherIsBetter={false}
                />
              </li>
            )}
            {changes.diff.stats.map((s) => (
              <li
                key={s.label}
                className="flex flex-wrap items-center gap-x-1.5 text-muted tabular-nums"
              >
                <span>{ITEM_STAT_EN[s.label] ?? s.label}：</span>
                {s.from ?? <Missing inline />} →{" "}
                <span className="font-semibold text-kw-gold">{s.to ?? "移除"}</span>
                <Delta from={num(s.from)} to={num(s.to)} higherIsBetter />
              </li>
            ))}
            {changes.diff.recipeChanged && <li className="text-muted">合成材料有更動</li>}
            {changes.diff.effectsChanged && <li className="text-muted">效果說明有更動</li>}
          </ul>
        )}
      </div>
    </section>
  );
}

/** 升降箭頭＋差值；higherIsBetter 決定紅綠（價格越低越好）。 */
function Delta({
  from,
  to,
  higherIsBetter,
}: {
  from: number | null;
  to: number | null;
  higherIsBetter: boolean;
}) {
  if (from === null || to === null || Number.isNaN(from) || Number.isNaN(to) || from === to)
    return null;
  const up = to > from;
  const good = up === higherIsBetter;
  return (
    <span className={`ml-1 text-xs ${good ? "text-win" : "text-loss"}`}>
      {up ? "▲" : "▼"} {Math.abs(Math.round((to - from) * 100) / 100)}
    </span>
  );
}
