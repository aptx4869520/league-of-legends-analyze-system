import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { InfoTip } from "@/features/common/tip";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { PageShell } from "@/features/shell/page-shell";
import { formatDateTime } from "@/lib/format";
import { currentIdentity, loadAccess, readSeen, type SeenEntry } from "@/server/access/access";
import { Missing } from "@/features/common/missing";

export const metadata: Metadata = { title: "使用者", robots: { index: false } };

/** 2 分鐘內有請求算在線（LIVE 頁會定時更新，開著就一直有請求）。 */
const ONLINE_MS = 2 * 60_000;

const HELP =
  '名單在本機的 data/access.json（不進 git）：{ "owners": ["你的 Tailscale 帳號"], "friends": [{ "login": "朋友的 Tailscale 帳號", "name": "顯示名稱" }] }。改檔立即生效；要停用某人，從 friends 拿掉，或在 Tailscale 取消分享這台電腦。朋友只能瀏覽，不能修改任何資料、不能進這一頁與 API 金鑰頁（ADR-267）。';

export default function AccessPage() {
  return (
    <PageShell>
      <h1 className="sr-only">使用者</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Access />
      </Suspense>
    </PageShell>
  );
}

function ago(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} 秒前`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} 分鐘前`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} 小時前` : `${Math.round(h / 24)} 天前`;
}

/** 讀名單與使用紀錄、取現在時間（在元件外，render 本身保持純粹）。 */
function snapshot() {
  return { config: loadAccess(), seen: readSeen(), now: Date.now() };
}

async function Access() {
  await connection();
  // Proxy 已擋朋友；這裡再檢查一次，不是擁有者就當作沒有這一頁。
  if ((await currentIdentity()).role !== "owner") notFound();
  const { config, seen, now } = snapshot();
  const rows: Array<{
    key: string;
    label: string;
    role: "owner" | "friend" | "removed";
    entry: SeenEntry | undefined;
  }> = [
    { key: "local", label: "本機（你）", role: "owner", entry: seen.local },
    ...config.owners.map((login) => ({
      key: login,
      label: login,
      role: "owner" as const,
      entry: seen[login],
    })),
    ...config.friends.map((f) => ({
      key: f.login,
      label: f.name ? `${f.name}（${f.login}）` : f.login,
      role: "friend" as const,
      entry: seen[f.login],
    })),
    // 曾經用過、但已從名單拿掉的：留著看最後一次。
    ...Object.values(seen)
      .filter(
        (e) =>
          e.key !== "local" &&
          !config.owners.includes(e.key) &&
          !config.friends.some((f) => f.login === e.key),
      )
      .map((e) => ({ key: e.key, label: e.name ?? e.key, role: "removed" as const, entry: e })),
  ];
  return (
    <section aria-label="使用者" className="mx-auto mt-4 max-w-3xl">
      <h2 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
        Access<span className="section-sub">使用者</span>
        <InfoTip label={HELP} />
      </h2>
      {/* 包進圓角卡片、每格左右留白（使用者 2026-11-09：表頭底色貼著文字、看起來爆版）。 */}
      <div className="overflow-x-auto rounded-xl bg-surface">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted">
            <tr className="border-b border-border/50">
              <th className="px-4 py-2 text-left font-normal">User</th>
              <th className="px-4 py-2 text-left font-normal">Role</th>
              <th className="px-4 py-2 text-left font-normal">Last seen</th>
              <th className="px-4 py-2 text-left font-normal">Page</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, role, entry }) => {
              const online = !!entry && now - entry.lastSeen < ONLINE_MS;
              return (
                <tr key={key} className="border-b border-border/30 last:border-b-0">
                  <td className="px-4 py-2">
                    <span className="flex items-center gap-2">
                      <span
                        aria-label={online ? "在線" : "離線"}
                        className={`inline-block size-1.5 shrink-0 rounded-full ${online ? "bg-win" : "bg-muted/40"}`}
                      />
                      <span className={role === "removed" ? "text-muted line-through" : ""}>
                        {label}
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-2 text-muted">
                    {role === "owner" ? "Owner" : role === "friend" ? "Viewer" : "Removed"}
                  </td>
                  <td
                    className="px-4 py-2 tabular-nums"
                    title={
                      entry ? formatDateTime(new Date(entry.lastSeen).toISOString()) : undefined
                    }
                  >
                    {entry ? (
                      <span className={online ? "text-foreground" : "text-muted"}>
                        {ago(now - entry.lastSeen)}
                      </span>
                    ) : (
                      <Missing />
                    )}
                  </td>
                  <td className="px-4 py-2 text-muted">{entry?.lastPage ?? <Missing />}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
