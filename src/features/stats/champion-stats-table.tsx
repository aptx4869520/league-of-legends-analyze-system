import Link from "next/link";
import { GameImage } from "@/features/catalog/game-image";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { RoleIcon, roleName, gamesLabel } from "@/features/common/viz";
import { championImageUrl } from "@/lib/catalog/images";
import { championTier } from "@/lib/stats/champion-insights";
import {
  midpointTone,
  outlierMidpointTone,
  outlierPercentileTone,
  percentileIn,
  scoreRingTone,
  usageTone,
} from "@/lib/stats/metric-tone";
import { pct } from "@/lib/stats/rates";
import type {
  ChampionPerformance,
  ChampionStat,
  StatsResult,
} from "@/server/services/stats/stats-service";

export type ChampionStatsName = { name: string; slug: string; image: string; version: string };

/** 少於這個場次不分級（UI_DESIGN §1 第 40 條）：幾場的數字會把色階撐歪。 */
const MIN_GRADED_PICKS = 10;
/** 同路比較對象少於這個數就不比（賽事篩選後可能只剩幾隻）。 */
const MIN_ROLE_PEERS = 5;
/** 離中間值多遠算值得注意。 */
const WR_STRONG = 0.06;
const LANE_STRONG = 0.08;
const GD_STRONG = 300;
const CSD_STRONG = 10;

/** 有好壞、和同路比較的欄位。 */
const ROLE_GRADED = ["kda", "kp", "cspm", "gpm", "dpm", "damageShare", "vspm"] as const;
type GradedKey = (typeof ROLE_GRADED)[number];
/** 沒有好壞、和同路比較只用明暗的欄位：坦克承傷高不代表好或壞。 */
const ROLE_NEUTRAL = ["dtpm"] as const;
type NeutralKey = (typeof ROLE_NEUTRAL)[number];
type PerfKey = GradedKey | NeutralKey;

const COLUMNS: ReadonlyArray<{ label: string; tip: string }> = [
  { label: "BP%", tip: "Ban Pick 率：出場加禁用占總局數。" },
  { label: "Ban%", tip: "禁用率。" },
  { label: "Games", tip: "出場局數。" },
  { label: "WR", tip: "勝率與勝敗場。" },
  { label: "Lane WR", tip: "贏線率：15 分鐘對位金錢領先的比例。" },
  { label: "CP%", tip: "Counter Pick 率：比對位對手晚選的比例，只算有 BP 順序的局。" },
  { label: "KP%", tip: "參團率：（擊殺＋助攻）占全隊擊殺。" },
  { label: "KDA", tip: "（擊殺＋助攻）÷ 死亡，括號是場均擊殺／死亡／助攻。" },
  { label: "GD@15", tip: "15 分鐘對位金差的場均。" },
  { label: "CSD@15", tip: "15 分鐘對位補刀差的場均。" },
  { label: "CSM", tip: "每分鐘補刀。" },
  { label: "GPM", tip: "每分鐘金錢（分均金錢）。" },
  { label: "DPM", tip: "每分鐘對英雄傷害（分均輸出）。" },
  { label: "DMG%", tip: "傷害占全隊對英雄傷害的比例。" },
  { label: "DTPM", tip: "每分鐘承受傷害（分均承傷）。" },
  { label: "VSPM", tip: "每分鐘視野分。" },
  {
    label: "Score",
    tip: "同主要位置的百分位：調整後勝率與 BP% 各半。圈越長、顏色越亮分數越高。",
  },
];

const dash = <span className="text-muted">—</span>;

/** Score 專用的圓環：圈的長度是分數，顏色跟著分數區間。 */
export function ScoreRing({ score }: { score: number }) {
  const size = 30;
  const r = 12.5;
  const length = 2 * Math.PI * r;
  return (
    <span
      className={`relative inline-flex items-center justify-center ${scoreRingTone(score)}`}
      style={{ width: size, height: size }}
    >
      <svg aria-hidden="true" width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={2}
          className="stroke-foreground/10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={`${(score / 100) * length} ${length}`}
        />
      </svg>
      <span className="text-xs tabular-nums">{score}</span>
    </span>
  );
}

/**
 * 英雄列表的「職業賽數據」檢視：一列一隻英雄，依 BP% 排序。欄位多，所以數字不配圖形，置中對齊。
 * 顏色只為了好讀（UI_DESIGN §1 第 40 條）：WR 用完整色階、Score 圓環用單色明暗，其他好壞欄只標明顯突出的，
 * 使用量與承傷只用明暗，多數格子維持白色。
 */
export function ChampionStatsTable({
  result,
  performance,
  names,
  versionQuery,
  onlyChampion = null,
  minGames = null,
  hideUnpicked = false,
}: {
  result: StatsResult;
  performance: ReadonlyMap<string, ChampionPerformance>;
  names: Map<string, ChampionStatsName>;
  versionQuery: string;
  /** 只顯示這隻英雄；色階仍和完整名單比較。 */
  onlyChampion?: string | null;
  minGames?: number | null;
  /** 指定路線或選手時，只有禁用、沒有出場的英雄不列。 */
  hideUnpicked?: boolean;
}) {
  if (result.games === 0) {
    return (
      <div className="rounded-xl bg-surface p-6">
        <NoteTip label="此範圍尚無已匯入的比賽資料。" />
      </div>
    );
  }
  const hasBans = result.gamesWithBans > 0;
  const all = result.champions;
  const graded = all.filter((c) => c.picks >= MIN_GRADED_PICKS);
  const usage = {
    presence: all.map((c) => c.presence),
    banRate: all.map((c) => c.banRate),
    picks: all.map((c) => c.picks),
    counter: graded.flatMap((c) => performance.get(c.championId)?.counterRate ?? []),
  };
  // 同路的比較對象：輔助的 GPM、DPM 天生低，和全部英雄比會整排變紅。
  const peersOf = (role: string | undefined, key: PerfKey) => {
    const values = graded
      .filter((c) => c.roles[0]?.role === role)
      .flatMap((c) => performance.get(c.championId)?.[key] ?? []);
    return values.length >= MIN_ROLE_PEERS ? values : null;
  };
  const rows = all
    .map((c, i) => ({ c, rank: i + 1 }))
    .filter(
      ({ c }) =>
        (!onlyChampion || c.championId === onlyChampion) &&
        (!minGames || c.picks >= minGames) &&
        (!hideUnpicked || c.picks > 0),
    );
  if (rows.length === 0) {
    return (
      <div className="rounded-xl bg-surface p-6">
        <NoteTip label="此範圍沒有符合條件的英雄。" />
      </div>
    );
  }
  const th = "px-1.5 py-2 font-normal";
  return (
    <div className="overflow-x-auto rounded-xl bg-surface">
      <table className="w-full min-w-[76rem] text-sm">
        <caption className="sr-only">英雄職業賽數據</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className={`${th} w-8 text-center`}>
              #
            </th>
            <th scope="col" className={`${th} text-left`}>
              Champion
            </th>
            <th scope="col" className={`${th} text-center`}>
              Role
            </th>
            {COLUMNS.map((col) => (
              <th key={col.label} scope="col" className={`${th} text-center whitespace-nowrap`}>
                <Tip label={col.tip} mode="float" side="bottom">
                  <span>{col.label}</span>
                </Tip>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ c, rank }) => {
            const perf = performance.get(c.championId);
            const role = c.roles[0]?.role;
            const eligible = c.picks >= MIN_GRADED_PICKS;
            const tones = {} as Record<PerfKey, string>;
            const toneOf = (key: PerfKey, tone: (p: number) => string) => {
              const peers = peersOf(role, key);
              const value = perf?.[key] ?? null;
              return peers && value !== null && eligible
                ? tone(percentileIn(value, peers))
                : "text-muted";
            };
            for (const key of ROLE_GRADED) tones[key] = toneOf(key, outlierPercentileTone);
            for (const key of ROLE_NEUTRAL) tones[key] = toneOf(key, usageTone);
            return (
              <Row
                key={c.championId}
                rank={rank}
                c={c}
                perf={perf}
                n={names.get(c.championId)}
                hasBans={hasBans}
                versionQuery={versionQuery}
                tones={tones}
                usage={{
                  presence: usageTone(percentileIn(c.presence, usage.presence)),
                  banRate: usageTone(percentileIn(c.banRate, usage.banRate)),
                  picks: usageTone(percentileIn(c.picks, usage.picks)),
                  counter:
                    perf?.counterRate !== null && perf?.counterRate !== undefined && eligible
                      ? usageTone(percentileIn(perf.counterRate, usage.counter))
                      : "text-muted",
                }}
                tier={championTier(c.championId, all, MIN_GRADED_PICKS)}
              />
            );
          })}
        </tbody>
      </table>
      <p className="flex items-center gap-1.5 border-t border-border px-4 py-2 text-xs text-muted">
        {gamesLabel(result.games)}
        <InfoTip
          label={`禁用只來自 BP 看板紀錄與匯入資料（${result.gamesWithBans} 局）。少於 ${MIN_GRADED_PICKS} 場的英雄不分級。WR 用完整色階，Score 用單色明暗；KDA、KP%、CSM、GPM、DPM、DMG%、VSPM 只標同主要位置前後 10%；Lane WR 超過 50%±8%、GD@15 超過 ±${GD_STRONG}、CSD@15 超過 ±${CSD_STRONG} 才上色；BP%、Ban%、Games、CP%、DTPM 沒有好壞，越亮表示越多。`}
        />
      </p>
    </div>
  );
}

function Row({
  rank,
  c,
  perf,
  n,
  hasBans,
  versionQuery,
  tones,
  usage,
  tier,
}: {
  rank: number;
  c: ChampionStat;
  perf: ChampionPerformance | undefined;
  n: ChampionStatsName | undefined;
  hasBans: boolean;
  versionQuery: string;
  tones: Record<PerfKey, string>;
  usage: { presence: string; banRate: string; picks: string; counter: string };
  tier: ReturnType<typeof championTier>;
}) {
  const td = "px-1.5 py-1 text-center tabular-nums whitespace-nowrap";
  const w = c.winRate;
  const roles = c.roles.filter((r) => r.picks / Math.max(1, c.picks) >= 0.1).slice(0, 2);
  const enough = c.picks >= MIN_GRADED_PICKS;
  const fixed = (value: number | null | undefined, digits: number, tone: string) =>
    value === null || value === undefined ? (
      dash
    ) : (
      <span className={tone}>{value.toFixed(digits)}</span>
    );
  const share = (value: number | null | undefined, tone: string) =>
    value === null || value === undefined ? dash : <span className={tone}>{pct(value, 0)}</span>;
  const signed = (value: number | null | undefined, digits: number, strong: number) =>
    value === null || value === undefined ? (
      dash
    ) : (
      <span className={enough ? outlierMidpointTone(value, 0, strong) : "text-muted"}>
        {value > 0 ? "+" : ""}
        {value.toFixed(digits)}
      </span>
    );
  return (
    <tr className="border-t border-border/60 hover-glow">
      <td className="px-1.5 py-1 text-center text-xs text-muted tabular-nums">{rank}</td>
      <td className="px-1.5 py-1">
        {n ? (
          <Link
            href={`/champions/${n.slug}${versionQuery}`}
            className="flex items-center gap-2 hover:text-accent"
          >
            <GameImage src={championImageUrl(n.version, n.image)} alt="" label={n.name} size={26} />
            <span className="truncate">{n.name}</span>
          </Link>
        ) : (
          <span className="text-muted">#{c.championId}</span>
        )}
      </td>
      <td className="px-1.5 py-1">
        <span className="flex items-center justify-center gap-1">
          {roles.map((r) => (
            <Tip
              key={r.role}
              label={`${roleName(r.role)}：${r.picks} 場（${pct(r.picks / Math.max(1, c.picks), 0)}）`}
              mode="float"
            >
              <RoleIcon role={r.role} size={14} className="text-muted" />
            </Tip>
          ))}
        </span>
      </td>
      <td className={td}>
        <span className={usage.presence}>{pct(c.presence)}</span>
      </td>
      <td className={td}>
        {hasBans ? (
          <Tip label={`禁用 ${c.bans} 次`} mode="float">
            <span className={usage.banRate}>{pct(c.banRate)}</span>
          </Tip>
        ) : (
          dash
        )}
      </td>
      <td className={td}>
        <Tip label={`選用率 ${pct(c.pickRate)}`} mode="float">
          <span className={usage.picks}>{c.picks}</span>
        </Tip>
      </td>
      <td className={td}>
        {w.n === 0 ? (
          <NoteTip label="無資料" />
        ) : !w.sufficient ? (
          <NoteTip label={`樣本不足（${w.n} 局，未滿 10 局）`} />
        ) : (
          <span className="flex flex-col items-center gap-1 leading-none">
            <span>
              <Tip
                label={`95% 區間 ${pct(w.interval!.low, 0)}–${pct(w.interval!.high, 0)}`}
                mode="float"
              >
                <span className={midpointTone(w.rate!, 0.5, WR_STRONG)}>{pct(w.rate!)}</span>
              </Tip>
            </span>
            <span className="text-[11px] text-muted">
              ({w.successes}-{w.n - w.successes})
            </span>
          </span>
        )}
      </td>
      <td className={td}>
        {perf?.laneWinRate === null || perf?.laneWinRate === undefined ? (
          dash
        ) : (
          <span
            className={
              enough ? outlierMidpointTone(perf.laneWinRate, 0.5, LANE_STRONG) : "text-muted"
            }
          >
            {pct(perf.laneWinRate, 0)}
          </span>
        )}
      </td>
      <td className={td}>{share(perf?.counterRate, usage.counter)}</td>
      <td className={td}>{share(perf?.kp, tones.kp)}</td>
      <td className={td}>
        <span className="flex flex-col items-center gap-1 leading-none">
          <span>{fixed(perf?.kda, 1, tones.kda)}</span>
          {perf && (
            <span className="text-[11px] text-muted">
              ({perf.kills.toFixed(1)} / {perf.deaths.toFixed(1)} / {perf.assists.toFixed(1)})
            </span>
          )}
        </span>
      </td>
      <td className={td}>{signed(perf?.gd15, 0, GD_STRONG)}</td>
      <td className={td}>{signed(perf?.csd15, 1, CSD_STRONG)}</td>
      <td className={td}>{fixed(perf?.cspm, 1, tones.cspm)}</td>
      <td className={td}>{fixed(perf?.gpm, 0, tones.gpm)}</td>
      <td className={td}>{fixed(perf?.dpm, 0, tones.dpm)}</td>
      <td className={td}>{share(perf?.damageShare, tones.damageShare)}</td>
      <td className={td}>{fixed(perf?.dtpm, 0, tones.dtpm)}</td>
      <td className={td}>{fixed(perf?.vspm, 1, tones.vspm)}</td>
      <td className={td}>
        {tier ? (
          <Tip
            label={`${roleName(tier.role)} ${tier.of} 隻中第 ${tier.rank} 名，Tier ${tier.tier}`}
            mode="float"
            align="right"
          >
            <ScoreRing score={tier.score} />
          </Tip>
        ) : (
          dash
        )}
      </td>
    </tr>
  );
}
