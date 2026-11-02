import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import type { CatalogStatus, VersionResolution } from "@/server/services/catalog/catalog-service";

/** 資料版本與新鮮度（C-04、AC-07）：顯示版本、同步時間、stale 與 fallback。 */
export function CatalogStatusBar({
  status,
  resolution,
  basePath,
}: {
  status: CatalogStatus;
  resolution: VersionResolution;
  basePath: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span>
          資料版本 <span className="text-foreground tabular-nums">{resolution.version}</span>
        </span>
        <span>語系 {status.locale}</span>
        <span>同步時間 {formatDateTime(status.lastSuccessAt)}</span>
        {status.patches.length > 1 && (
          <span className="flex items-center gap-1">
            切換版本：
            {status.patches.map((p) => (
              <Link
                key={p.version}
                href={p.isActive ? basePath : `${basePath}?version=${p.version}`}
                aria-current={p.version === resolution.version ? "true" : undefined}
                className={`rounded px-1.5 py-0.5 tabular-nums ${
                  p.version === resolution.version
                    ? "bg-surface-raised text-foreground"
                    : "hover:text-foreground"
                }`}
              >
                {p.version}
              </Link>
            ))}
          </span>
        )}
      </div>
      {status.stale && (
        <p role="status" className="rounded-md border border-warn/40 px-3 py-2 text-sm text-warn">
          最近一次同步失敗（{formatDateTime(status.lastAttempt?.at)}）：{status.lastAttempt?.error}
          。目前顯示的是較早成功的版本。
        </p>
      )}
      {resolution.fallback && (
        <p role="status" className="rounded-md border border-warn/40 px-3 py-2 text-sm text-warn">
          找不到版本 {resolution.requested}，改為顯示目前版本 {resolution.version}。
        </p>
      )}
    </div>
  );
}

export function CatalogEmptyState() {
  return (
    <div className="rounded-lg border border-border bg-surface p-8 text-center">
      <p className="font-medium">尚未同步英雄與道具資料</p>
      <p className="mt-2 text-sm text-muted">在專案資料夾執行以下其中一個指令：</p>
      <pre className="mx-auto mt-3 w-fit rounded-md bg-surface-raised px-4 py-2 text-left text-sm">
        npm run sync:catalog{"\n"}npm run sync:catalog -- --source fixture
      </pre>
      <p className="mt-2 text-xs text-muted">第二行使用離線示範資料。</p>
    </div>
  );
}
