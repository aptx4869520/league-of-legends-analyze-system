import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatDateTime } from "@/lib/format";
import { getLastDataTime } from "@/server/services/freshness/freshness-service";
import { isFeatureEnabled } from "@/lib/config/features";
import { NAV_ITEMS, visibleNavItems } from "@/lib/config/navigation";
import { SettingsMenu } from "./settings-menu";
import { TopNav } from "./top-nav";

export function TopBar() {
  const items = visibleNavItems(NAV_ITEMS, isFeatureEnabled);
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="shrink-0 font-semibold tracking-tight">
          <span className="text-accent">LoL</span> 觀賽分析
        </Link>
        <TopNav items={items} />
        <p className="hidden shrink-0 text-xs text-muted md:block">
          資料時間：
          <Suspense fallback={<span className="text-foreground">…</span>}>
            <DataTime />
          </Suspense>
        </p>
        <SettingsMenu />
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
