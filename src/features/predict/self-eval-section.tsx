import { Crosshair } from "@/features/common/icons";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { gamesLabel, MiniBar } from "@/features/common/viz";
import { formatDateTime } from "@/lib/format";
import { selfEvalReport, type SelfEvalReport } from "@/server/services/draft/self-eval-service";

const pct = (v: number | null, d = 1) => (v === null ? "—" : `${(v * 100).toFixed(d)}%`);
const LINES = [
  { key: "pick", label: "Pick", color: "var(--win)" },
  { key: "ban", label: "Ban", color: "var(--accent)" },
] as const;

/**
 * 選角自評（使用者 2026-11-07，ADR-139）：預測的英雄有沒有被選到，用來看模型有沒有學到東西，不是勝率。
 * 回測看不同時期準不準，擬合紀錄才看得出進步，比賽紀錄是實際讀轉播時的表現；三種分開標示，不混在一起算。
 */
export function SelfEvalSection() {
  const report = selfEvalReport();
  const { backtest, live, fits, window } = report;
  return (
    <section aria-labelledby="self-eval-heading">
      <div className="mb-3 flex items-center gap-2">
        <h2
          id="self-eval-heading"
          className="section-label flex items-center gap-1.5 text-sm text-muted"
        >
          <Crosshair size={14} aria-hidden="true" />
          Prediction Hit
          <span className="section-sub">選角自評</span>
        </h2>
        <InfoTip label="實際禁選的英雄落在系統當下預測前 5 名的比例，用來看預測模型有沒有進步，不是勝率。Backtest 用目前的權重重播歷史比賽（這些比賽沒有拿來訓練權重），看得出不同時期準不準；Model Updates 是每次重新訓練時，新舊權重在同一批比賽的比較，這才代表模型有沒有進步；Live 是實際讀轉播時的表現。" />
      </div>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <div className="min-w-0">
          {backtest ? (
            <>
              <Legend report={report} />
              <TrendChart series={backtest.series} />
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                Rolling {gamesLabel(window)} · By Game · Historical
                <InfoTip
                  label={`資料模式：歷史回測。${backtest.overall.games} 局（${backtest.testFrom} 起），模型 ${backtest.modelVersion}。每個點是往前 ${window} 局的比例，橫軸依局數排列，比賽多的時期佔得比較寬。取得時間：${formatDateTime(backtest.generatedAt)}。`}
                />
              </p>
            </>
          ) : (
            <NoteTip label="還沒有回測資料：執行 npm run backtest:draft-hits 後重新整理。比賽紀錄與擬合紀錄不受影響。" />
          )}
        </div>
        <div className="min-w-0 space-y-6">
          <LiveBlock live={live} />
          <FitTable fits={fits} />
        </div>
      </div>
    </section>
  );
}

function Legend({ report }: { report: SelfEvalReport }) {
  const recent = report.backtest!.recent;
  return (
    <dl className="mb-2 flex flex-wrap items-end gap-x-8 gap-y-2">
      {LINES.map((l) => (
        <div key={l.key} className="flex flex-col gap-0.5">
          <dt className="flex items-center gap-1.5 text-xs text-muted">
            <span
              aria-hidden="true"
              className="h-0.5 w-3 rounded-full"
              style={{ background: l.color }}
            />
            {l.label}
          </dt>
          <dd className="text-2xl font-bold tabular-nums">{pct(recent[l.key])}</dd>
        </div>
      ))}
      <div className="flex flex-col gap-0.5">
        <dt className="text-xs text-muted">All</dt>
        <dd className="text-2xl font-bold tabular-nums text-muted">{pct(recent.all)}</dd>
      </div>
      <dd className="pb-1 text-xs text-muted">Last {recent.games} Games</dd>
    </dl>
  );
}

function TrendChart({ series }: { series: NonNullable<SelfEvalReport["backtest"]>["series"] }) {
  if (series.length < 2) return <NoteTip label="局數還不夠畫走勢。" />;
  const W = 720;
  const H = 180;
  const PAD = { l: 34, r: 8, t: 8, b: 20 };
  const values = series.flatMap((s) => [s.ban, s.pick]).filter((v): v is number => v !== null);
  const low = Math.floor(Math.min(...values) * 10) / 10;
  const high = Math.ceil(Math.max(...values) * 10) / 10;
  const x = (i: number) => PAD.l + (i / (series.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + ((high - v) / (high - low || 1)) * (H - PAD.t - PAD.b);
  const ticks: number[] = [];
  for (let v = low; v <= high + 1e-9; v += 0.1) ticks.push(Math.round(v * 10) / 10);
  const dates = [0, Math.floor((series.length - 1) / 2), series.length - 1];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`選角自評走勢，最近一點：選用 ${pct(series.at(-1)!.pick)}、禁用 ${pct(series.at(-1)!.ban)}`}
      className="block h-auto w-full"
    >
      <defs>
        {LINES.map((l) => (
          <linearGradient key={l.key} id={`self-eval-${l.key}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor={l.color} stopOpacity="0.3" />
            <stop offset="1" stopColor={l.color} />
          </linearGradient>
        ))}
      </defs>
      {ticks.map((v) => (
        <g key={v}>
          <line
            x1={PAD.l}
            x2={W - PAD.r}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--border)"
            strokeOpacity="0.5"
            strokeWidth="1"
          />
          <text x={PAD.l - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="var(--muted)">
            {Math.round(v * 100)}%
          </text>
        </g>
      ))}
      {dates.map((i, k) => (
        <text
          key={i}
          x={x(i)}
          y={H - 5}
          fontSize="10"
          fill="var(--muted)"
          textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}
        >
          {series[i].at.slice(5, 10).replace("-", "/")}
        </text>
      ))}
      {LINES.map((l) => (
        <polyline
          key={l.key}
          fill="none"
          stroke={`url(#self-eval-${l.key})`}
          strokeWidth="1.5"
          strokeLinejoin="round"
          // 水平線的 bounding box 高度是 0，漸層會失效；這裡的走勢不會完全水平，真的發生時只是線變淡。
          points={series
            .flatMap((s, i) => {
              const v = s[l.key];
              return v === null ? [] : [`${x(i).toFixed(1)},${y(v).toFixed(1)}`];
            })
            .join(" ")}
        />
      ))}
    </svg>
  );
}

function LiveBlock({ live }: { live: SelfEvalReport["live"] }) {
  const { overall, games } = live;
  return (
    <div>
      <h3 className="mb-1 flex items-center gap-1.5 text-xs text-muted">
        Live
        <InfoTip label="實際分享轉播時，選完角存下的自評（data/captures 的 summary.json）。資料模式：手動（畫面辨識），讀錯的格子也會算進來，所以和回測不完全能比。" />
      </h3>
      {games.length === 0 ? (
        <p className="text-sm text-muted tabular-nums">0 Games</p>
      ) : (
        <>
          <p className="flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold">{pct(overall.all)}</span>
            <span className="text-xs text-muted">
              Ban {pct(overall.ban, 0)} · Pick {pct(overall.pick, 0)} · {gamesLabel(games.length)}
            </span>
          </p>
          <ul className="mt-2 space-y-1 text-xs tabular-nums">
            {[...games]
              .reverse()
              .slice(0, 5)
              .map((g) => {
                const r = (g.ban.hit + g.pick.hit) / Math.max(g.ban.total + g.pick.total, 1);
                return (
                  <li key={g.session} className="flex items-center gap-2 text-muted">
                    <span className="min-w-0 flex-1 truncate">{g.label ?? g.session}</span>
                    <MiniBar ratio={r} width="w-12" className="fade-win" />
                    <span className="w-8 text-right text-foreground">{pct(r, 0)}</span>
                  </li>
                );
              })}
          </ul>
        </>
      )}
    </div>
  );
}

function FitTable({ fits }: { fits: SelfEvalReport["fits"] }) {
  return (
    <div>
      <h3 className="mb-1 flex items-center gap-1.5 text-xs text-muted">
        Model Updates
        <InfoTip label="每次重新訓練時，新舊權重在同一批測試比賽的 Top-5 命中率與 Log Loss（機率誤差，越低越好）。只有新權重比較好才替換，否則標 Kept。不同列的測試比賽不同，只能比同一列的新舊。" />
      </h3>
      {fits.length === 0 ? (
        <p className="text-sm text-muted">No updates yet</p>
      ) : (
        <ul className="space-y-3 text-xs tabular-nums">
          {fits.slice(0, 4).map((f) => (
            <li key={f.fittedAt}>
              <Tip
                label={`${f.version}：測試 ${f.testGames} 局（${f.testFrom} 起）。`}
                mode="float"
              >
                <span className="text-muted">{f.fittedAt.slice(0, 10)}</span>
              </Tip>
              {f.note && (
                <span className="ml-1.5 inline-flex align-middle">
                  <NoteTip label={f.note} />
                </span>
              )}
              <dl className="mt-1 space-y-0.5">
                {(
                  [
                    ["pick", "Pick"],
                    ["ban2", "Ban 2"],
                    ["ban1", "Ban 1"],
                  ] as const
                ).map(([key, label]) => {
                  const p = f.phases[key];
                  const lift = p.before ? p.before.logLoss - p.after.logLoss : null;
                  return (
                    <div key={key} className="grid grid-cols-[3rem_minmax(0,1fr)_3.5rem] gap-x-2">
                      <dt className="text-muted">{label}</dt>
                      <dd>
                        {p.before && !p.kept && (
                          <span className="text-muted">{pct(p.before.top5)} → </span>
                        )}
                        {pct(p.after.top5)}
                      </dd>
                      <dd
                        className={`text-right ${p.kept || !lift ? "text-muted" : lift > 0 ? "text-win" : "text-loss"}`}
                      >
                        {p.kept || lift === null
                          ? "Kept"
                          : `${lift > 0 ? "−" : "+"}${Math.abs(lift).toFixed(3)}`}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
