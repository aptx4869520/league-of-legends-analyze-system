import { isEmptyDiff, type ChampionDiff } from "@/lib/catalog/diff";

/** 版本變更（UI_DESIGN §6）：只列 Data Dragon 可比對的欄位，並標示來源。 */
export function ChampionChanges({
  version,
  changes,
}: {
  version: string;
  changes: { fromVersion: string; diff: ChampionDiff } | null;
}) {
  return (
    <section aria-labelledby="changes-heading" className="mt-6">
      <h2 id="changes-heading" className="mb-2 text-sm text-muted">
        版本變更
      </h2>
      <div className="rounded-lg border border-border bg-surface p-4 text-sm">
        {!changes ? (
          <p className="text-muted">
            需要先同步前一個版本才能比較（例如 npm run sync:catalog -- --version 前一版）。
          </p>
        ) : (
          <>
            <p className="text-xs text-muted">
              {changes.fromVersion} → {version}（Data Dragon 比對；官方 patch notes
              文字不在比對範圍）
            </p>
            {isEmptyDiff(changes.diff) ? (
              <p className="mt-2">這兩個版本的數值與技能資料沒有差異。</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {changes.diff.stats.map((s) => (
                  <li key={s.key} className="tabular-nums">
                    {s.label}：{s.from ?? "—"} →{" "}
                    <span className="font-semibold">{s.to ?? "—"}</span>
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
                      <span className="text-muted">
                        {a.fields.length ? "；" : ""}說明文字有更動
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
