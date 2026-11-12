import { Equal } from "@/features/common/icons";
import { SubTip, Tip } from "@/features/common/tip";
import { isEmptyDiff, type ChampionDiff } from "@/lib/catalog/diff";

/**
 * 版本變更（UI_DESIGN §6）：只列 Data Dragon 可比對的欄位，並標示來源。
 * 來源說明與「沒有差異」改成標題列上的圖示，懸停浮出說明（使用者 2026-11-05：一行字就能說完的不另佔一塊卡片）；
 * 有差異時才在下方列出明細。
 */
export function ChampionChanges({
  version,
  changes,
}: {
  version: string;
  changes: { fromVersion: string; diff: ChampionDiff } | null;
}) {
  const empty = changes ? isEmptyDiff(changes.diff) : true;
  return (
    <section aria-labelledby="changes-heading" className="mt-6">
      {/* 標題只放英文主標＋副標，比對範圍說明收進副標懸停；版本與比對結果是內容（使用者 2026-11-12）。 */}
      <h2
        id="changes-heading"
        className="section-label mb-2 flex items-center gap-1.5 text-sm text-muted"
      >
        Patch Changes
        <SubTip
          label={
            changes
              ? "Data Dragon 數值與技能資料比對；官方 patch notes 文字不在比對範圍。"
              : "需要先同步前一個版本才能比較（例如 npm run sync:catalog -- --version 前一版）。"
          }
        >
          改版差異
        </SubTip>
      </h2>
      {changes ? (
        <p className="flex items-center gap-2 text-sm text-muted tabular-nums">
          <span>
            {changes.fromVersion} → <span className="text-foreground">{version}</span>
          </span>
          {/* 沒差異只放 = 符號，說明在懸停卡（使用者 2026-11-12）。 */}
          {empty && (
            <Tip label="數值與技能沒有差異" mode="float" focusable>
              <Equal size={14} className="text-win/80" aria-label="數值與技能沒有差異" />
            </Tip>
          )}
        </p>
      ) : (
        <p className="text-sm text-muted">尚無前一版本可比對</p>
      )}
      {changes && !empty && (
        <div className="mt-2 text-sm">
          <ul className="space-y-1">
            {changes.diff.stats.map((s) => (
              <li key={s.key} className="tabular-nums">
                {s.label}：{s.from ?? "—"} → <span className="font-semibold">{s.to ?? "—"}</span>
                {s.from !== null && s.to !== null && (
                  <span className={`ml-2 text-xs ${s.to > s.from ? "text-win" : "text-loss"}`}>
                    {s.to > s.from ? "▲" : "▼"}{" "}
                    {Math.abs(Math.round((s.to - s.from) * 1000) / 1000)}
                  </span>
                )}
              </li>
            ))}
            {changes.diff.abilities.map((a) => (
              <li key={a.key}>
                <span className="text-accent">{a.key}</span> {a.name}：
                {a.fields.map((f) => `${f.field} ${f.from ?? "—"} → ${f.to ?? "—"}`).join("；")}
                {a.descriptionChanged && (
                  <span className="text-muted">{a.fields.length ? "；" : ""}說明文字有更動</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
