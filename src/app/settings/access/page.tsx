import { SelectBox } from "@/features/common/select-box";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CircleCheck, Link2, RefreshCw, TriangleAlert, UserPlus } from "@/features/common/icons";
import { InfoTip } from "@/features/common/tip";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { CopyLink, RemoveKey, SubmitIcon } from "@/features/settings/key-form";
import { PageShell } from "@/features/shell/page-shell";
import { formatDateTime } from "@/lib/format";
import {
  accessMode,
  currentIdentity,
  loadAccess,
  readSeen,
  type SeenEntry,
} from "@/server/access/access";
import { cloudSyncConfigured, readSyncStatus } from "@/server/access/access-store";
import { inviteBaseUrl, isActive, readInvites, type Invite } from "@/server/access/invites";
import { Missing } from "@/features/common/missing";
import {
  createInviteAction,
  removeMemberAction,
  resyncAction,
  revokeInviteAction,
  saveMemberAction,
} from "./actions";

export const metadata: Metadata = { title: "使用者", robots: { index: false } };

/** 2 分鐘內有請求算在線（LIVE 頁會定時更新，開著就一直有請求）。 */
const ONLINE_MS = 2 * 60_000;

const HELP =
  "在這裡新增或移除可以使用網站的人（email）。Viewer 只能瀏覽，不能修改資料、不能進這一頁與 API 金鑰頁；Owner 可以管理一切（ADR-267）。同一個 email 再存一次可以改名稱或角色。雲端主機上存檔時會同步到 Cloudflare Access，名單外的人在登入頁就被擋下；本機模式只寫入 data/access.json（不進 git）。";

export default function AccessPage(props: PageProps<"/settings/access">) {
  return (
    <PageShell>
      <h1 className="sr-only">使用者</h1>
      <Suspense fallback={<PageSkeleton />}>
        <Access {...props} />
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

/** 讀名單、使用紀錄與同步狀態、取現在時間（在元件外，render 本身保持純粹）。 */
function snapshot() {
  return {
    config: loadAccess(),
    seen: readSeen(),
    sync: readSyncStatus(),
    cloud: cloudSyncConfigured(),
    mode: accessMode(),
    inviteBase: inviteBaseUrl(),
    invites: readInvites(),
    now: Date.now(),
  };
}

const INPUT =
  "h-9 rounded-md bg-surface-raised/60 px-3 text-sm text-foreground ring-1 ring-transparent transition-shadow outline-none placeholder:text-muted/50 focus:ring-accent/50";

async function Access({ searchParams }: PageProps<"/settings/access">) {
  await connection();
  // Proxy 已擋朋友；這裡再檢查一次，不是擁有者就當作沒有這一頁。
  const me = await currentIdentity();
  if (me.role !== "owner") notFound();
  const sp = await searchParams;
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const error = typeof sp.error === "string" ? sp.error : null;
  const { config, seen, sync, cloud, mode, inviteBase, invites, now } = snapshot();
  const rows: Array<{
    key: string;
    label: string;
    role: "owner" | "friend" | "guest" | "removed";
    entry: SeenEntry | undefined;
    removable: boolean;
  }> = [
    // 雲端模式沒有「本機開就是擁有者」，不列本機。
    ...(mode === "cloudflare"
      ? []
      : [
          {
            key: "local",
            label: "本機（你）",
            role: "owner" as const,
            entry: seen.local,
            removable: false,
          },
        ]),
    ...config.owners.map((login) => ({
      key: login,
      label: login,
      role: "owner" as const,
      entry: seen[login],
      // 不能在這裡移除自己（雲端會把自己鎖在外面）。
      removable: login !== me.login,
    })),
    ...config.friends.map((f) => ({
      key: f.login,
      label: f.name ? `${f.name}（${f.login}）` : f.login,
      role: "friend" as const,
      entry: seen[f.login],
      removable: true,
    })),
    // 不在名單上的：訪客（訪客模式，ACCESS_GUESTS）或曾經用過、已從名單拿掉的，留著看最後一次。
    ...Object.values(seen)
      .filter(
        (e) =>
          e.key !== "local" &&
          !config.owners.includes(e.key) &&
          !config.friends.some((f) => f.login === e.key),
      )
      .map((e) => ({
        key: e.key,
        label: e.name ?? e.key,
        role: e.role === "guest" ? ("guest" as const) : ("removed" as const),
        entry: e,
        removable: false,
      })),
  ];
  return (
    <>
      <section aria-label="使用者" className="mx-auto mt-4 max-w-3xl">
        <div className="flex min-h-9 items-center gap-2">
          <h2 className="section-label flex min-w-0 flex-1 items-center gap-1.5 text-sm text-muted">
            Access<span className="section-sub">使用者</span>
            <InfoTip label={HELP} />
          </h2>
          {cloud && (
            <form action={resyncAction} className="flex items-center gap-1 text-xs text-muted">
              {sync && (
                <span
                  className={`flex items-center gap-1 tabular-nums ${sync.ok ? "" : "text-warn"}`}
                  title={sync.ok ? "上次同步 Cloudflare Access" : `上次同步失敗：${sync.error}`}
                >
                  {sync.ok ? (
                    <CircleCheck size={12} aria-hidden="true" className="text-win" />
                  ) : (
                    <TriangleAlert size={12} aria-hidden="true" />
                  )}
                  {formatDateTime(sync.at)}
                </span>
              )}
              <SubmitIcon
                label="Sync Cloudflare"
                icon={<RefreshCw size={16} aria-hidden="true" />}
              />
            </form>
          )}
        </div>

        {(ok || error) && (
          <p
            role={error ? "alert" : "status"}
            className={`motion-rise mb-2 flex items-center gap-2 text-sm ${error ? "text-loss" : "text-win"}`}
          >
            {error ? (
              <TriangleAlert size={14} aria-hidden="true" className="shrink-0" />
            ) : (
              <CircleCheck size={14} aria-hidden="true" className="shrink-0" />
            )}
            {error ?? ok}
          </p>
        )}

        <form action={saveMemberAction} className="mb-3 flex flex-wrap items-center gap-1">
          <input
            name="login"
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            spellCheck={false}
            aria-label="Email"
            placeholder="friend@gmail.com"
            className={`${INPUT} min-w-0 flex-[2_1_14rem]`}
          />
          <input
            name="name"
            maxLength={40}
            autoComplete="off"
            aria-label="顯示名稱（選填）"
            placeholder="名稱（選填）"
            className={`${INPUT} min-w-0 flex-[1_1_8rem]`}
          />
          <SelectBox
            name="role"
            defaultValue="friend"
            aria-label="角色"
            className={`${INPUT} pl-3 text-xs`}
          >
            <option value="friend">Viewer</option>
            <option value="owner">Owner</option>
          </SelectBox>
          <SubmitIcon label="Add / update" icon={<UserPlus size={16} aria-hidden="true" />} />
        </form>

        {/* 包進圓角卡片、每格左右留白（使用者 2026-11-09：表頭底色貼著文字、看起來爆版）。 */}
        <div className="overflow-x-auto rounded-xl bg-surface">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-border/50">
                <th className="px-4 py-2 text-left font-normal">User</th>
                <th className="px-4 py-2 text-left font-normal">Role</th>
                <th
                  className="px-4 py-2 text-right font-normal"
                  title="上線次數：隔 30 分鐘以上再回來算新的一次"
                >
                  Used
                </th>
                <th className="px-4 py-2 text-left font-normal whitespace-nowrap">Last seen</th>
                <th className="px-4 py-2 text-left font-normal">Page</th>
                <th className="w-12 px-2 py-2" aria-label="移除" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ key, label, role, entry, removable }) => {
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
                      {role === "owner"
                        ? "Owner"
                        : role === "friend"
                          ? "Viewer"
                          : role === "guest"
                            ? "Guest"
                            : "Removed"}
                    </td>
                    <td className="px-4 py-2 text-right text-muted tabular-nums">
                      {entry ? (entry.visits ?? 1) : <Missing />}
                    </td>
                    <td
                      className="px-4 py-2 whitespace-nowrap tabular-nums"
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
                    <td className="px-2 py-0.5">
                      {removable && (
                        <RemoveKey action={removeMemberAction} name={key} label={key} float />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {inviteBase && <Invites base={inviteBase} invites={invites} now={now} />}
    </>
  );
}

const INVITE_HELP =
  "產生一條 24 小時有效的連結，對方點開就能以訪客（唯讀）瀏覽，不用登入或收驗證碼；適合私下寄給特定面試官。連結本身就是憑證，轉寄出去拿到的人都能看，所以不要放在履歷或公開的地方；不需要時可以隨時撤銷，立即生效。";

function inviteStatus(inv: Invite, now: number) {
  if (inv.revoked) return { text: "已撤銷", tone: "text-muted line-through" };
  const left = Date.parse(inv.expiresAt) - now;
  if (left <= 0) return { text: "已過期", tone: "text-muted" };
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  return { text: h > 0 ? `剩 ${h} 小時 ${m} 分` : `剩 ${m} 分`, tone: "text-foreground" };
}

/** 邀請連結（src/server/access/invites.ts）：產生、複製、撤銷；只在設了 INVITE_BASE_URL 的雲端主機顯示。 */
function Invites({ base, invites, now }: { base: string; invites: Invite[]; now: number }) {
  return (
    <section aria-label="邀請連結" className="mx-auto mt-8 max-w-3xl">
      <div className="flex min-h-9 items-center gap-2">
        <h2 className="section-label flex min-w-0 flex-1 items-center gap-1.5 text-sm text-muted">
          Invites<span className="section-sub">邀請連結</span>
          <InfoTip label={INVITE_HELP} />
        </h2>
      </div>
      <form action={createInviteAction} className="mb-3 flex items-center gap-1">
        <input
          name="label"
          required
          maxLength={40}
          autoComplete="off"
          aria-label="連結名稱"
          placeholder="給誰（例如公司名）"
          className={`${INPUT} min-w-0 flex-1`}
        />
        <SubmitIcon label="Create link（24h）" icon={<Link2 size={16} aria-hidden="true" />} />
      </form>
      {invites.length > 0 && (
        <div className="overflow-x-auto rounded-xl bg-surface">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-border/50">
                <th className="px-4 py-2 text-left font-normal">Link</th>
                <th className="px-4 py-2 text-left font-normal">Expires</th>
                <th className="px-4 py-2 text-left font-normal">Used</th>
                <th className="w-20 px-2 py-2" aria-label="複製與撤銷" />
              </tr>
            </thead>
            <tbody>
              {invites.map((inv) => {
                const st = inviteStatus(inv, now);
                const active = isActive(inv, now);
                const url = `${base}/i/${inv.token}`;
                return (
                  <tr key={inv.id} className="border-b border-border/30 last:border-b-0">
                    <td className="px-4 py-2">
                      <span className={active ? "" : "text-muted"}>{inv.label}</span>
                    </td>
                    <td
                      className={`px-4 py-2 tabular-nums ${st.tone}`}
                      title={formatDateTime(inv.expiresAt)}
                    >
                      {st.text}
                    </td>
                    <td
                      className="px-4 py-2 text-muted tabular-nums"
                      title={
                        inv.lastUsedAt ? `最後開啟 ${formatDateTime(inv.lastUsedAt)}` : undefined
                      }
                    >
                      {inv.uses > 0 ? `${inv.uses} 次` : <Missing />}
                    </td>
                    <td className="px-2 py-0.5">
                      {active && (
                        <span className="flex items-center justify-end">
                          <CopyLink url={url} label="Copy link" />
                          <RemoveKey
                            action={revokeInviteAction}
                            name={inv.id}
                            label={inv.label}
                            float
                          />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
