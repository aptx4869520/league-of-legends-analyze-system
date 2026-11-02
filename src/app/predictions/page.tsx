import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageShell } from "@/features/shell/page-shell";
import { formatDateTime } from "@/lib/format";
import { getPredictionService } from "@/server/services/predict/prediction-service";

export const metadata: Metadata = { title: "預測模型 · LOL 觀賽分析系統" };

export default function PredictionsPage() {
  return (
    <PageShell>
      <h1 className="text-3xl font-bold tracking-tight">預測模型</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">載入中…</p>}>
        <ModelCardView />
      </Suspense>
    </PageShell>
  );
}

const fmt = (x: number | null, d = 3) => (x === null ? "—" : x.toFixed(d));

async function ModelCardView() {
  await connection();
  const card = getPredictionService().modelCard();
  const bt = card.backtest;
  const better = bt.logLoss !== null && bt.logLoss < bt.baseline.logLoss;
  return (
    <div className="mt-6 space-y-6">
      <section
        aria-labelledby="card-heading"
        className="rounded-lg border border-border bg-surface p-5 text-sm"
      >
        <h2 id="card-heading" className="font-semibold">
          模型卡 · {card.modelVersion}
        </h2>
        <p className="mt-2 text-muted">{card.description}</p>
        <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">資料期間</dt>
          <dd className="tabular-nums">
            {formatDateTime(card.trainedRange.from)} – {formatDateTime(card.trainedRange.to)}
          </dd>
          <dt className="text-muted">對局／隊伍</dt>
          <dd className="tabular-nums">
            {card.games} 局／{card.teams} 隊
          </dd>
        </dl>
        <h3 className="mt-4 text-xs text-muted">已知偏差</h3>
        <ul className="mt-1 list-disc pl-5 text-muted">
          {card.knownBias.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="bt-heading"
        className="rounded-lg border border-border bg-surface p-5 text-sm"
      >
        <h2 id="bt-heading" className="font-semibold">
          時間序列回測
        </h2>
        <p className="mt-1 text-xs text-muted">
          每局只用該局之前的資料預測；兩隊各需 5 局以上歷史才納入評估。
        </p>
        {bt.n === 0 ? (
          <p className="mt-3 text-muted">
            尚無足夠資料回測。匯入歷史職業賽（npm run import:oracles）後再查看。
          </p>
        ) : (
          <>
            <table className="mt-3 w-full max-w-md tabular-nums">
              <thead>
                <tr className="text-xs text-muted">
                  <th scope="col" className="py-1 text-left font-normal">
                    指標（越低越好）
                  </th>
                  <th scope="col" className="py-1 text-right font-normal">
                    模型
                  </th>
                  <th scope="col" className="py-1 text-right font-normal">
                    一律 50%
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-border">
                  <th scope="row" className="py-1 text-left font-normal">
                    Log Loss
                  </th>
                  <td className="py-1 text-right">{fmt(bt.logLoss)}</td>
                  <td className="py-1 text-right">{fmt(bt.baseline.logLoss)}</td>
                </tr>
                <tr className="border-t border-border">
                  <th scope="row" className="py-1 text-left font-normal">
                    Brier
                  </th>
                  <td className="py-1 text-right">{fmt(bt.brier)}</td>
                  <td className="py-1 text-right">{fmt(bt.baseline.brier)}</td>
                </tr>
              </tbody>
            </table>
            <p className={`mt-2 ${better ? "text-win" : "text-warn"}`}>
              {better ? "優於一律 50% 的基準" : "未優於一律 50% 的基準：估計僅供參考"}（{bt.n} 局）
            </p>
            <h3 className="mt-4 text-xs text-muted">校準（預測機率 vs 實際勝率）</h3>
            <table className="mt-1 w-full max-w-md tabular-nums">
              <tbody>
                {bt.calibration.map((c) => (
                  <tr key={c.bin} className="border-t border-border">
                    <th scope="row" className="py-1 text-left font-normal">
                      {c.bin}
                    </th>
                    <td className="py-1 text-right">預測 {(c.predicted * 100).toFixed(0)}%</td>
                    <td className="py-1 text-right">實際 {(c.actual * 100).toFixed(0)}%</td>
                    <td className="py-1 text-right text-muted">{c.n} 局</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
    </div>
  );
}
