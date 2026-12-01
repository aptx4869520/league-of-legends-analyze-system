import { SelectBox } from "@/features/common/select-box";
import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  Circle,
  CircleCheck,
  ExternalLink,
  KeyRound,
  PlugZap,
  TriangleAlert,
} from "@/features/common/icons";
import { InfoTip, Tip } from "@/features/common/tip";
import { KeyForm, RemoveKey, SubmitIcon } from "@/features/settings/key-form";
import { PageShell } from "@/features/shell/page-shell";
import { resolveIdentity } from "@/server/access/access";
import { RIOT_PLATFORMS } from "@/lib/config/riot";
import { formatDateTime } from "@/lib/format";
import {
  getApiKeyService,
  SECRET_INFO,
  type SecretName,
  type SecretStatus,
} from "@/server/services/settings/api-key-service";
import { removeKeyAction, saveKeyAction, testRiotKeyAction } from "./actions";

export const metadata: Metadata = { title: "API 金鑰設定", robots: { index: false } };

/** 依服務分組（使用者 2026-11-07 重新設計）：Leaguepedia 的名稱和密碼是同一組，放一起才看得出要成對。 */
const PROVIDERS: Array<{
  name: string;
  use: string;
  href: string;
  keys: Array<{ secret: SecretName; label: string }>;
}> = [
  {
    name: "Riot Games",
    use: "單排資料與帳號查詢",
    href: "https://developer.riotgames.com/",
    keys: [{ secret: "RIOT_API_KEY", label: "API Key" }],
  },
  {
    name: "Leaguepedia",
    use: "賽事匯入，登入後限流較少",
    href: "https://lol.fandom.com/wiki/Special:BotPasswords",
    keys: [
      { secret: "LEAGUEPEDIA_BOT_USER", label: "Bot Name" },
      { secret: "LEAGUEPEDIA_BOT_PASSWORD", label: "Bot Password" },
    ],
  },
  {
    name: "Anthropic",
    use: "AI 分析師",
    href: "https://console.anthropic.com/",
    keys: [{ secret: "ANTHROPIC_API_KEY", label: "API Key" }],
  },
];

const SECURITY_NOTE =
  "金鑰只存在這台電腦的 data/local-secrets.json（已排除於 git，權限只限本人讀寫），不會上傳。頁面只顯示末 4 碼，已存的金鑰不會傳回瀏覽器。請勿把金鑰貼到聊天、截圖或 issue。若 .env 已設定同名變數，以 .env 為準，此頁不能覆寫。";

export default function ApiKeysPage(props: PageProps<"/settings/api-keys">) {
  return (
    <PageShell>
      <h1 className="sr-only">API 金鑰設定</h1>
      <Suspense fallback={<PageSkeleton />}>
        <ApiKeys {...props} />
      </Suspense>
    </PageShell>
  );
}

async function ApiKeys({ searchParams }: PageProps<"/settings/api-keys">) {
  await connection();
  const who = resolveIdentity(await headers());
  if (who.role !== "owner" || who.via !== "local") {
    return (
      <p className="mx-auto mt-6 flex max-w-3xl items-center gap-2 text-sm text-muted">
        <TriangleAlert size={16} aria-hidden="true" className="shrink-0 text-warn" />
        為了安全，金鑰只能在執行本程式的電腦上，以 <code>http://localhost</code> 開啟此頁設定。
      </p>
    );
  }
  const sp = await searchParams;
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const error = typeof sp.error === "string" ? sp.error : null;
  const statuses = getApiKeyService().statuses();
  const statusOf = (name: SecretName) => statuses.find((s) => s.name === name)!;
  const configured = statuses.filter((s) => s.source !== "none").length;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center gap-2">
        <h2 className="section-label flex min-w-0 flex-1 items-center gap-1.5 text-sm text-muted">
          <KeyRound size={14} aria-hidden="true" className="shrink-0" />
          API Keys
          <span className="section-sub">金鑰設定</span>
          <InfoTip label={SECURITY_NOTE} />
        </h2>
        <Tip label={`已設定 ${configured} 個，共 ${statuses.length} 個`} mode="float" align="right">
          <span className="flex items-center gap-2 text-xs text-muted tabular-nums">
            <span aria-hidden="true" className="flex gap-0.5">
              {statuses.map((s) => (
                <span
                  key={s.name}
                  className={`h-1.5 w-3 rounded-full ${s.source === "none" ? "bg-surface-raised" : "bg-win/70"}`}
                />
              ))}
            </span>
            {configured}/{statuses.length}
          </span>
        </Tip>
      </div>

      {(ok || error) && (
        <p
          role={error ? "alert" : "status"}
          className={`motion-rise mt-3 flex items-center gap-2 text-sm ${error ? "text-loss" : "text-win"}`}
        >
          {error ? (
            <TriangleAlert size={14} aria-hidden="true" className="shrink-0" />
          ) : (
            <CircleCheck size={14} aria-hidden="true" className="shrink-0" />
          )}
          {error ?? ok}
        </p>
      )}

      <div className="mt-2">
        {PROVIDERS.map((p) => (
          <section
            key={p.name}
            aria-label={p.name}
            className="grid gap-x-8 gap-y-3 border-b border-border/40 py-6 last:border-b-0 sm:grid-cols-[10rem_minmax(0,1fr)]"
          >
            <div>
              <a
                href={p.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group/link inline-flex items-center gap-1.5 text-sm font-semibold hover:text-accent"
              >
                {p.name}
                <ExternalLink
                  size={12}
                  aria-hidden="true"
                  className="text-muted group-hover/link:text-accent"
                />
              </a>
              <p className="mt-1 text-xs leading-relaxed text-muted">{p.use}</p>
            </div>
            <div className="min-w-0 space-y-5">
              {p.keys.map((k) => (
                <KeyRow key={k.secret} status={statusOf(k.secret)} label={k.label} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function KeyRow({ status: s, label }: { status: SecretStatus; label: string }) {
  const info = SECRET_INFO[s.name];
  const failed = s.lastCheck?.ok === false;
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {s.source === "none" ? (
          <Circle size={14} aria-label="未設定" className="shrink-0 text-muted/50" />
        ) : failed ? (
          <TriangleAlert size={14} aria-label="最近驗證失敗" className="shrink-0 text-warn" />
        ) : (
          <CircleCheck size={14} aria-label="已設定" className="shrink-0 text-win" />
        )}
        <span className="font-medium">{label}</span>
        <InfoTip label={info.hint} />
        <span className="ml-auto flex items-center gap-2 text-xs text-muted">
          {s.source === "none" ? (
            "Not set"
          ) : (
            <>
              <span className="font-mono text-foreground/85 tabular-nums">{s.masked}</span>
              {s.source === "env" ? ".env" : "Local"}
            </>
          )}
        </span>
      </div>

      <div className="mt-2 flex min-w-0 flex-wrap items-center justify-end gap-1">
        {s.source === "env" ? (
          <p className="mr-auto text-xs text-muted">由 .env 設定，要更換請改 .env。</p>
        ) : (
          <KeyForm
            action={saveKeyAction}
            name={s.name}
            label={`${s.source === "file" ? "更換" : "輸入"} ${info.label}`}
            placeholder={s.source === "file" ? "輸入新值以更換" : info.example}
          />
        )}
        {s.name === "RIOT_API_KEY" && s.source !== "none" && (
          <form action={testRiotKeyAction} className="flex items-center gap-1">
            <SelectBox
              name="platform"
              defaultValue="kr"
              aria-label="測試伺服器"
              className="h-9 rounded-md bg-surface-raised/60 pl-3 text-xs text-foreground outline-none"
            >
              {RIOT_PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id.toUpperCase()}
                </option>
              ))}
            </SelectBox>
            <SubmitIcon label="Test" icon={<PlugZap size={16} aria-hidden="true" />} />
          </form>
        )}
        {s.source === "file" && (
          <RemoveKey action={removeKeyAction} name={s.name} label={info.label} />
        )}
      </div>

      {s.lastCheck && (
        <p
          className={`mt-1.5 text-xs ${s.lastCheck.ok ? "text-muted" : "text-warn"}`}
          title="最近一次測試連線的結果"
        >
          {formatDateTime(s.lastCheck.at)} · {s.lastCheck.message}
        </p>
      )}
    </div>
  );
}
