import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatDateTime } from "@/lib/format";
import { getLastDataTime } from "@/server/services/freshness/freshness-service";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { Tip } from "@/features/common/tip";
import { isFeatureEnabled } from "@/lib/config/features";
import { NAV_ITEMS, visibleNavItems } from "@/lib/config/navigation";
import { SettingsMenu } from "./settings-menu";
import { Logo } from "./logo";
import { TopNav } from "./top-nav";
import { Clock } from "@/features/common/icons";
import { currentIdentity } from "@/server/access/access";

export function TopBar() {
  const items = visibleNavItems(NAV_ITEMS, isFeatureEnabled);
  // 完全不透明（使用者 2026-11-10，ADR-360）：下方緊接不透明的精簡標頭，透出的只是模糊雜訊。
  return (
    <header className="sticky top-0 z-30 bg-background">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-2 px-4 sm:gap-4 sm:px-6">
        <Link href="/" className="shrink-0" aria-label="Wardlight 首頁">
          <Logo />
        </Link>
        <TopNav items={items} />
        <Suspense fallback={null}>
          <PatchBadge />
        </Suspense>
        <p
          className="hidden shrink-0 items-center gap-1.5 text-xs text-muted md:flex"
          title="最後一次成功同步時間"
        >
          <Clock size={12} aria-hidden="true" />
          <span className="sr-only">資料時間：</span>
          <Suspense fallback={<span className="text-foreground">…</span>}>
            <DataTime />
          </Suspense>
        </p>
        <Suspense fallback={<SettingsMenu />}>
          <OwnerSettingsMenu />
        </Suspense>
      </div>
    </header>
  );
}

async function DataTime() {
  await connection();
  const at = getLastDataTime();
  return (
    <span className="text-foreground tabular-nums">{at ? formatDateTime(at) : "尚未同步"}</span>
  );
}

/** 目前遊戲資料版本（縮寫，例如 v16.21）；懸停顯示完整版本與語系。各頁不再重複顯示。 */
async function PatchBadge() {
  await connection();
  const status = getCatalogService().status();
  const version = status.activePatch?.version;
  if (!version) return null;
  const short = version.split(".").slice(0, 2).join(".");
  return (
    <Tip
      label={`Patch ${version} · ${status.locale}`}
      mode="float"
      focusable
      className="hidden shrink-0 text-xs text-muted tabular-nums sm:inline-flex"
    >
      <span>v{short}</span>
    </Tip>
  );
}

/** 依身分決定設定選單要不要列擁有者專用的分類（API Keys、Access）。 */
async function OwnerSettingsMenu() {
  await connection();
  return <SettingsMenu owner={(await currentIdentity()).role === "owner"} />;
}
