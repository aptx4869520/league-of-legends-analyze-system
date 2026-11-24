import { FilterMenu } from "@/features/common/filter-menu";
import { Tag } from "@/features/common/icons";
import { formatDateTime } from "@/lib/format";
import type { CatalogStatus, VersionResolution } from "@/server/services/catalog/catalog-service";

/**
 * 資料版本異常提示（C-04、AC-07）：同步失敗（stale）與版本 fallback 一定顯示；
 * 有多個已同步版本時才顯示切換。目前版本固定顯示在頂部列右上角（PatchBadge），頁面不再重複。
 */
export function CatalogStatusBar({
  status,
  resolution,
  basePath,
}: {
  status: CatalogStatus;
  resolution: VersionResolution;
  basePath: string;
}) {
  if (status.patches.length <= 1 && !status.stale && !resolution.fallback) return null;
  return (
    <div className="space-y-2">
      <CatalogVersionSwitch status={status} resolution={resolution} basePath={basePath} />
      <CatalogStatusNotices status={status} resolution={resolution} />
    </div>
  );
}

/**
 * 版本切換（有多個已同步版本時才顯示）：下拉選單（使用者 2026-11-05：版本之後會變多），
 * 與改版頁的版本選單同一個元件（FilterMenu，展開用共用彈出動畫 popIn）。可單獨放進標題列（英雄列表頁）。
 */
export function CatalogVersionSwitch({
  status,
  resolution,
  basePath,
  align,
  plain = false,
  className = "",
}: {
  status: CatalogStatus;
  resolution: VersionResolution;
  basePath: string;
  /** 清單對齊方向；放在頁面右側時傳 right。 */
  align?: "left" | "right";
  /** 不畫底色（放進詳細頁頂部無底色的篩選列）。 */
  plain?: boolean;
  className?: string;
}) {
  if (status.patches.length <= 1) return null;
  return (
    // w-fit：外層不撐滿整行，清單寬度才會跟按鈕一樣（min-w-full 以這層為準）。
    <div className={`w-fit ${className}`}>
      <FilterMenu
        plain={plain}
        label="Patch"
        icon={<Tag size={13} aria-hidden="true" />}
        align={align}
        items={status.patches.map((p) => ({
          key: p.version,
          label: `v${p.version}`,
          href: p.isActive ? basePath : `${basePath}?version=${p.version}`,
          active: p.version === resolution.version,
        }))}
      />
    </div>
  );
}

/** 同步失敗（stale）與版本 fallback 的提示，一定顯示（AC-07）。 */
export function CatalogStatusNotices({
  status,
  resolution,
}: {
  status: CatalogStatus;
  resolution: VersionResolution;
}) {
  if (!status.stale && !resolution.fallback) return null;
  return (
    <div className="space-y-2">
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
    <div className="rounded-xl bg-surface p-8 text-center">
      <p className="font-medium">尚未同步英雄與道具資料</p>
      <p className="mt-2 text-sm text-muted">在專案資料夾執行以下其中一個指令：</p>
      <pre className="mx-auto mt-3 w-fit rounded-md bg-surface-raised px-4 py-2 text-left text-sm">
        npm run sync:catalog{"\n"}npm run sync:catalog -- --source fixture
      </pre>
      <p className="mt-2 text-xs text-muted">第二行使用離線示範資料。</p>
    </div>
  );
}
