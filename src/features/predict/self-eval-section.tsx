import { Crosshair } from "@/features/common/icons";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { gamesLabel, MiniBar } from "@/features/common/viz";
import { formatDateTime } from "@/lib/format";
import { selfEvalReport, type SelfEvalReport } from "@/server/services/draft/self-eval-service";
import { Missing, orMissing } from "@/features/common/missing";

const pct = (v: number | null, d = 1) => (v === null ? "–" : `${(v * 100).toFixed(d)}%`);
/** Skill vs Meta 帶正負號：+5.9%。 */
const signed = (v: number | null, d = 1) =>
  v === null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(d)}%`;
const skillTone = (v: number | null) =>
  v === null ? "text-muted" : v > 0 ? "text-win" : v < 0 ? "text-loss" : "";
const SKILL_NOTE =
  "Skill vs Meta：系統給「實際選出的英雄」的機率，跟只看版本熱門（同一模型不給隊伍與選手資訊）相比準多少，用 log loss 算（ADR-238）。正值＝比只看版本熱門準；跟基準比可以抵銷不同賽事、版本本身好不好猜的差異，跨時期才能比。";
const LINES = [
  { key: "pick", label: "Pick", color: "var(--win)" },
  { key: "ban", label: "Ban", color: "var(--accent)" },
] as const;

/**
 * 選角自評（使用者 2026-11-07，ADR-139）：預測的英雄有沒有被選到，用來看模型有沒有學到東西，不是勝率。
 * 回測看不同時期準不準，擬合紀錄才看得出進步，比賽紀錄是實際讀轉播時的表現；三種分開標示，不混在一起算。
 * 主指標是 Skill vs Meta（ADR-238）；Top-5 命中率留作參考。Progress 每個模型版本一筆，用來看系統有沒有越來越好。
 */
export function SelfEvalSection() {
  const report = selfEvalReport();
  const { backtest, live, fits, window, progress } = report;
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
        <InfoTip label="主數字是 Skill vs Meta：系統比只看版本熱門準多少（log loss），正值越大越好。Pick／Ban／All 是實際禁選落在預測前 5 名的比例，留作參考，不是勝率。Backtest 用目前的權重重播歷史比賽（這些比賽沒有拿來訓練權重），看得出不同時期準不準；Model Updates 是每次重新訓練時，新舊權重在同一批比賽的比較，這才代表模型有沒有進步；Live 是實際讀轉播時的表現。" />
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
          <ProgressBlock progress={progress} />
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
      <div className="flex flex-col gap-0.5">
        <dt className="flex items-center gap-1.5 text-xs text-muted">
          <span aria-hidden="true" className="h-0.5 w-3 rounded-full bg-warn" />
          Skill vs Meta
          <InfoTip label={SKILL_NOTE} />
        </dt>
        <dd className={`text-2xl font-bold tabular-nums ${skillTone(recent.skill)}`}>
          {orMissing(signed(recent.skill))}
        </dd>
      </div>
      {LINES.map((l) => (
        <div key={l.key} className="flex flex-col gap-0.5">
          <dt className="flex items-center gap-1.5 text-xs text-muted">{l.label}</dt>
          <dd className="text-lg tabular-nums">{orMissing(pct(recent[l.key]))}</dd>
        </div>
      ))}
      <div className="flex flex-col gap-0.5">
        <dt className="text-xs text-muted">All</dt>
        <dd className="text-lg tabular-nums text-muted">{orMissing(pct(recent.all))}</dd>
      </div>
      <dd className="pb-1 text-xs text-muted">Last {recent.games} Games</dd>
    </dl>
  );
}

/**
 * Skill vs Meta 的滾動走勢（ADR-238）：0 的位置畫一條較明顯的線（以上＝比只看版本熱門準）。
 * 全部是同一版權重重播，看的是不同時期好不好猜；進步看右側 Progress。
 */
function TrendChart({ series }: { series: NonNullable<SelfEvalReport["backtest"]>["series"] }) {
  const values = series.map((s) => s.skill).filter((v): v is number => v !== null);
  if (values.length < 2)
    return (
      <NoteTip label="局數還不夠畫走勢（或回測檔是舊版、沒有機率紀錄，重跑 npm run backtest:draft-hits）。" />
    );
  const W = 720;
  const H = 180;
  const PAD = { l: 38, r: 8, t: 8, b: 20 };
  const STEP = 0.05;
  const low = Math.min(0, Math.floor(Math.min(...values) / STEP) * STEP);
  const high = Math.max(STEP, Math.ceil(Math.max(...values) / STEP) * STEP);
  const x = (i: number) => PAD.l + (i / (series.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + ((high - v) / (high - low || 1)) * (H - PAD.t - PAD.b);
  const ticks: number[] = [];
  for (let v = low; v <= high + 1e-9; v += STEP) ticks.push(Math.round(v * 100) / 100);
  const dates = [0, Math.floor((series.length - 1) / 2), series.length - 1];
  const last = series.at(-1)!.skill;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Skill vs Meta 走勢，最近一點 ${signed(last)}`}
      className="block h-auto w-full"
    >
      <defs>
        <linearGradient id="self-eval-skill" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="var(--warn)" stopOpacity="0.3" />
          <stop offset="1" stopColor="var(--warn)" />
        </linearGradient>
      </defs>
      {ticks.map((v) => (
        <g key={v}>
          <line
            x1={PAD.l}
            x2={W - PAD.r}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--border)"
            strokeOpacity={v === 0 ? 1 : 0.5}
            strokeWidth="1"
          />
          <text x={PAD.l - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="var(--muted)">
            {signed(v, 0)}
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
      <polyline
        fill="none"
        stroke="url(#self-eval-skill)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        points={series
          .flatMap((s, i) =>
            s.skill === null ? [] : [`${x(i).toFixed(1)},${y(s.skill).toFixed(1)}`],
          )
          .join(" ")}
      />
    </svg>
  );
}

/** 每個模型版本一筆 Skill vs Meta（新到舊）：這一欄才看得出系統有沒有越來越好。 */
function ProgressBlock({ progress }: { progress: SelfEvalReport["progress"] }) {
  return (
    <div>
      <h3 className="mb-1 flex items-center gap-1.5 text-xs text-muted">
        Progress<span className="section-sub">進步趨勢</span>
        <InfoTip label="每個模型版本一筆 Skill vs Meta（每天回測時更新目前版本，模型重新訓練換版後多一筆）。往上代表系統越來越準。跟只看版本熱門比，所以不同時期的測試比賽也能比較；只有一筆時還看不出趨勢。" />
      </h3>
      {progress.length === 0 ? (
        <p className="text-sm text-muted">No records yet</p>
      ) : (
        <ul className="space-y-1 text-xs tabular-nums">
          {progress.slice(0, 6).map((p, i) => {
            const prev = progress[i + 1]?.skill ?? null;
            const delta = p.skill !== null && prev !== null ? p.skill - prev : null;
            return (
              <li key={p.modelVersion} className="flex items-center gap-2">
                <Tip
                  label={`模型 ${p.modelVersion}：回測 ${p.games} 局（${p.testFrom} 起），Top-5 命中 ${pct(p.top5)}。`}
                  mode="float"
                >
                  <span className="text-muted">{p.generatedAt.slice(0, 10)}</span>
                </Tip>
                <span className={`ml-auto text-sm font-semibold ${skillTone(p.skill)}`}>
                  {orMissing(signed(p.skill))}
                </span>
                <span
                  className={`w-12 text-right ${delta === null ? "text-muted" : skillTone(delta)}`}
                >
                  {delta === null ? <Missing /> : signed(delta)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function LiveBlock({ live }: { live: SelfEvalReport["live"] }) {
  const { overall, games } = live;
  return (
    <div>
      <h3 className="mb-1 flex items-center gap-1.5 text-xs text-muted">
        Live<span className="section-sub">實戰自評</span>
        <InfoTip label="實際分享轉播時，選完角存下的自評（data/captures 的 summary.json）。資料模式：手動（畫面辨識），讀錯的格子也會算進來，所以和回測不完全能比。" />
      </h3>
      {games.length === 0 ? (
        <p className="text-sm text-muted tabular-nums">0 Games</p>
      ) : (
        <>
          <p className="flex items-baseline gap-2 tabular-nums">
            <span className={`text-2xl font-bold ${skillTone(overall.skill)}`}>
              {overall.skill === null ? pct(overall.all) : signed(overall.skill)}
            </span>
            <span className="text-xs text-muted">
              {overall.skill !== null && <>Top-5 {orMissing(pct(overall.all, 0), true)} · </>}
              Ban {orMissing(pct(overall.ban, 0), true)} · Pick{" "}
              {orMissing(pct(overall.pick, 0), true)} · {gamesLabel(games.length)}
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
                    <span className="w-8 text-right text-foreground">{orMissing(pct(r, 0))}</span>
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
        Model Updates<span className="section-sub">模型更新</span>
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
                          <span className="text-muted">
                            {orMissing(pct(p.before.top5), true)} →{" "}
                          </span>
                        )}
                        {orMissing(pct(p.after.top5), true)}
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
