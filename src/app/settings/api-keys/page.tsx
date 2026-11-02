import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageShell } from "@/features/shell/page-shell";
import { RIOT_PLATFORMS } from "@/lib/config/riot";
import { formatDateTime } from "@/lib/format";
import {
  getApiKeyService,
  isLocalHost,
  SECRET_INFO,
  type SecretStatus,
} from "@/server/services/settings/api-key-service";
import { removeKeyAction, saveKeyAction, testRiotKeyAction } from "./actions";

export const metadata: Metadata = { title: "API 金鑰設定", robots: { index: false } };

export default function ApiKeysPage(props: PageProps<"/settings/api-keys">) {
  return (
    <PageShell>
      <h1 className="text-3xl font-bold tracking-tight">API 金鑰設定</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">載入中…</p>}>
        <ApiKeys {...props} />
      </Suspense>
    </PageShell>
  );
}

async function ApiKeys({ searchParams }: PageProps<"/settings/api-keys">) {
  await connection();
  const host = (await headers()).get("host");
  if (!isLocalHost(host)) {
    return (
      <p className="mt-6 rounded-lg border border-border bg-surface p-6 text-sm">
        為了安全，金鑰只能在執行本程式的電腦上，以 <code>http://localhost</code> 開啟此頁設定。
      </p>
    );
  }
  const sp = await searchParams;
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const error = typeof sp.error === "string" ? sp.error : null;
  const statuses = getApiKeyService().statuses();

  return (
    <div className="mt-4 max-w-3xl space-y-6">
      <div className="rounded-lg border border-warn/40 bg-warn/10 p-4 text-sm leading-relaxed">
        <p className="font-semibold">安全提醒</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
          <li>
            金鑰只存在這台電腦的 <code>data/local-secrets.json</code>（已排除於
            git，權限只限本人讀寫），不會上傳。
          </li>
          <li>頁面只顯示末 4 碼；請勿把金鑰貼到聊天、截圖或 issue。</li>
          <li>
            若 <code>.env</code> 已設定同名變數，以 <code>.env</code> 為準，此頁不能覆寫。
          </li>
        </ul>
      </div>

      {ok && (
        <p
          role="status"
          className="rounded-md border border-win/40 bg-win/10 px-4 py-2 text-sm text-win"
        >
          {ok}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-md border border-loss/40 bg-loss/10 px-4 py-2 text-sm text-loss"
        >
          {error}
        </p>
      )}

      {statuses.map((s) => (
        <KeyCard key={s.name} status={s} />
      ))}
    </div>
  );
}

function KeyCard({ status: s }: { status: SecretStatus }) {
  const info = SECRET_INFO[s.name];
  const inputId = `key-${s.name}`;
  return (
    <section
      aria-labelledby={`${inputId}-heading`}
      className="rounded-lg border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${inputId}-heading`} className="text-lg font-semibold">
          {info.label}
        </h2>
        <span className="text-sm">
          {s.source === "none" ? (
            <span className="text-muted">未設定</span>
          ) : (
            <>
              <span className="font-mono tabular-nums">{s.masked}</span>
              <span className="ml-2 text-xs text-muted">
                {s.source === "env" ? "由 .env 設定" : "本機檔案"}
              </span>
            </>
          )}
        </span>
      </div>
      <p className="mt-1 text-xs text-muted">{info.hint}</p>
      {s.lastCheck && (
        <p className={`mt-2 text-xs ${s.lastCheck.ok ? "text-win" : "text-loss"}`}>
          最近驗證（{formatDateTime(s.lastCheck.at)}）：{s.lastCheck.message}
        </p>
      )}

      {s.source !== "env" && (
        <form action={saveKeyAction} className="mt-4 flex flex-wrap items-end gap-2">
          <input type="hidden" name="name" value={s.name} />
          <label
            htmlFor={inputId}
            className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted"
          >
            {s.source === "file" ? "更換金鑰" : "輸入金鑰"}
            <input
              id={inputId}
              name="value"
              type="password"
              autoComplete="off"
              spellCheck={false}
              required
              maxLength={500}
              placeholder={info.example}
              className="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-sm text-foreground"
            />
          </label>
          <button
            type="submit"
            className="h-9 rounded-md bg-foreground px-4 text-sm text-background"
          >
            儲存
          </button>
        </form>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        {s.name === "RIOT_API_KEY" && s.source !== "none" && (
          <form action={testRiotKeyAction} className="flex items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted">
              測試伺服器
              <select
                name="platform"
                defaultValue="tw2"
                className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground"
              >
                {RIOT_PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="h-9 rounded-md border border-border px-4 text-sm">
              測試連線
            </button>
          </form>
        )}
        {s.source === "file" && (
          <form action={removeKeyAction}>
            <input type="hidden" name="name" value={s.name} />
            <button
              type="submit"
              className="h-9 rounded-md border border-loss/50 px-4 text-sm text-loss"
            >
              移除
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
