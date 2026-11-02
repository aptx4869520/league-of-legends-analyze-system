import { Suspense } from "react";
import { connection } from "next/server";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { FEATURES, FEATURE_LABELS, type FeatureKey } from "@/lib/config/features";
import { getDatabase } from "@/server/db/client";
import { checkHealth } from "@/server/health/health-service";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
      <header className="mb-8">
        <p className="text-sm font-medium text-accent">League of Legends Analyze System</p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">LOL 觀賽分析系統</h1>
        <p className="mt-2 text-muted">
          專案骨架已就緒。功能會依 <code className="font-mono text-sm">docs/TASKS.md</code>{" "}
          逐步開啟。
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <section
          aria-labelledby="status-heading"
          className="rounded-lg border border-border bg-surface p-5"
        >
          <h2 id="status-heading" className="mb-3 font-semibold">
            服務狀態
          </h2>
          <Suspense fallback={<p className="text-muted">檢查中…</p>}>
            <DatabaseStatus />
          </Suspense>
        </section>

        <section
          aria-labelledby="scope-heading"
          className="rounded-lg border border-border bg-surface p-5"
        >
          <h2 id="scope-heading" className="mb-3 font-semibold">
            首版賽事
          </h2>
          <ul className="space-y-1">
            {SUPPORTED_COMPETITIONS.map((c) => (
              <li key={c.id} className="flex items-baseline gap-2">
                <span className="font-mono font-semibold">{c.code}</span>
                <span className="text-sm text-muted">{c.name}</span>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="features-heading"
          className="rounded-lg border border-border bg-surface p-5 sm:col-span-2"
        >
          <h2 id="features-heading" className="mb-3 font-semibold">
            功能
          </h2>
          <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-3">
            {(Object.keys(FEATURES) as FeatureKey[]).map((key) => (
              <li key={key} className="flex items-center justify-between gap-2 text-sm">
                <span>{FEATURE_LABELS[key]}</span>
                <StatusBadge on={FEATURES[key]} onText="已開啟" offText="尚未開放" />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <footer className="mt-10 text-xs text-muted">
        本專案為非商用個人作品，未獲 Riot Games 背書。League of Legends 為 Riot Games, Inc. 之商標。
      </footer>
    </main>
  );
}

async function DatabaseStatus() {
  // 同步資料庫查詢必須在請求時執行，不可被預先渲染。
  await connection();
  const report = checkHealth(getDatabase);
  const db = report.database;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-muted">SQLite</dt>
      <dd>
        <StatusBadge on={db.ok} onText="正常" offText="異常" />
      </dd>
      <dt className="text-muted">Schema</dt>
      <dd className="font-mono">
        {db.schemaVersion ?? "未知"} / {db.expectedSchemaVersion}
      </dd>
      {db.error && (
        <>
          <dt className="text-muted">錯誤</dt>
          <dd className="text-warn">{db.error}</dd>
        </>
      )}
    </dl>
  );
}

function StatusBadge({ on, onText, offText }: { on: boolean; onText: string; offText: string }) {
  // 以文字＋圖形表達狀態，不只依賴顏色。
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${on ? "text-ok" : "text-off"}`}>
      <span aria-hidden="true">{on ? "●" : "○"}</span>
      {on ? onText : offText}
    </span>
  );
}
