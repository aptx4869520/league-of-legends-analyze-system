import { Suspense } from "react";
import { connection } from "next/server";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { FEATURES, FEATURE_LABELS, type FeatureKey } from "@/lib/config/features";
import { PageShell, Panel } from "@/features/shell/page-shell";
import { getHealthReport } from "@/server/services/health/health-service";

export default function Home() {
  return (
    <PageShell
      left={
        <Panel label="服務狀態" id="status-heading">
          <Suspense fallback={<p className="text-sm text-muted">檢查中…</p>}>
            <DatabaseStatus />
          </Suspense>
        </Panel>
      }
      right={
        <Panel label="首版賽事" id="scope-heading">
          <ul className="space-y-2">
            {SUPPORTED_COMPETITIONS.map((c) => (
              <li key={c.id} className="flex items-baseline gap-2">
                <span className="w-14 shrink-0 font-semibold">{c.code}</span>
                <span className="truncate text-sm text-muted">{c.name}</span>
              </li>
            ))}
          </ul>
        </Panel>
      }
    >
      <h1 className="text-3xl font-bold uppercase tracking-tight">賽程</h1>
      <div className="mt-6 rounded-lg border border-border bg-surface p-8 text-center">
        <p className="font-medium">尚未匯入賽程</p>
        <p className="mt-1 text-sm text-muted">
          賽程功能（I-09）完成後，這裡會依日期列出 LCK、LPL 與 Worlds 的比賽。
        </p>
      </div>

      <section aria-labelledby="features-heading" className="mt-8">
        <h2 id="features-heading" className="mb-2 text-sm text-muted">
          功能進度
        </h2>
        <ul className="grid gap-x-8 gap-y-2 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2 xl:grid-cols-3">
          {(Object.keys(FEATURES) as FeatureKey[]).map((key) => (
            <li key={key} className="flex items-center justify-between gap-2 text-sm">
              <span>{FEATURE_LABELS[key]}</span>
              <StatusBadge on={FEATURES[key]} onText="已開啟" offText="尚未開放" />
            </li>
          ))}
        </ul>
      </section>
    </PageShell>
  );
}

async function DatabaseStatus() {
  // 同步資料庫查詢必須在請求時執行，不可被預先渲染。
  await connection();
  const db = getHealthReport().database;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-muted">SQLite</dt>
      <dd>
        <StatusBadge on={db.ok} onText="正常" offText="異常" />
      </dd>
      <dt className="text-muted">Schema</dt>
      <dd className="tabular-nums">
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
    <span className={`inline-flex items-center gap-1 font-medium ${on ? "text-win" : "text-off"}`}>
      <span aria-hidden="true">{on ? "●" : "○"}</span>
      {on ? onText : offText}
    </span>
  );
}
