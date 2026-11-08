import Link from "next/link";
import { NoteTip, InfoTip, Tip } from "@/features/common/tip";
import { RoleIcon, roleName } from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import type { PlayerTableRow, TeamTableRow } from "@/lib/stats/entity-table";
import {
  midpointTone,
  outlierMidpointTone,
  outlierPercentileTone,
  percentileIn,
  usageTone,
} from "@/lib/stats/metric-tone";
import { pct } from "@/lib/stats/rates";
import { ScoreRing } from "./champion-stats-table";

/** 一次最多列幾列：全部賽事時選手有上千位，表格會太慢也看不完。 */
export const ENTITY_ROW_LIMIT = 200;

const dash = <span className="text-muted">—</span>;

interface Column<T> {
  label: string;
  tip: string;
  cell: (row: T) => React.ReactNode;
}

const two = (main: React.ReactNode, sub: React.ReactNode) => (
  <span className="flex flex-col items-center gap-1 leading-none">
    <span>{main}</span>
    <span className="text-[11px] text-muted">{sub}</span>
  </span>
);
const percent = (value: number | null, tone = "") =>
  value === null ? dash : <span className={tone}>{pct(value, 0)}</span>;
const fixed = (value: number | null, digits: number, tone = "") =>
  value === null ? dash : <span className={tone}>{value.toFixed(digits)}</span>;
const signed = (value: number | null, digits: number, strong: number, mid = 0) =>
  value === null ? (
    dash
  ) : (
    <span className={outlierMidpointTone(value, mid, strong)}>
      {value > 0 ? "+" : ""}
      {value.toFixed(digits)}
    </span>
  );
const signedPct = (value: number | null, strong: number) =>
  value === null ? (
    dash
  ) : (
    <span className={outlierMidpointTone(value, 0, strong)}>
      {value > 0 ? "+" : ""}
      {Math.round(value * 100)}%
    </span>
  );
/** 同一欄的最高、最低一成才上色（UI_DESIGN §1 第 40 條）。 */
const standout = <T,>(rows: readonly T[], pick: (row: T) => number | null) => {
  const peers = rows.flatMap((r) => pick(r) ?? []);
  return (row: T) => {
    const v = pick(row);
    return v === null ? "" : outlierPercentileTone(percentileIn(v, peers));
  };
};
const usage = <T,>(rows: readonly T[], pick: (row: T) => number) => {
  const peers = rows.map(pick);
  return (row: T) => usageTone(percentileIn(pick(row), peers));
};
const rating = (value: number | null) =>
  value === null ? (
    dash
  ) : (
    <span className={outlierMidpointTone(value, 50, 30)}>{Math.round(value)}</span>
  );
const scoreCell = (row: { score: number | null; attack: number | null; defense: number | null }) =>
  row.score === null ? (
    dash
  ) : (
    <Tip
      label={`ATK ${Math.round(row.attack ?? 0)}×0.7＋DEF ${Math.round(row.defense ?? 0)}×0.3，場次少時往 50 收`}
      mode="float"
      align="right"
    >
      <ScoreRing score={Math.round(row.score)} />
    </Tip>
  );

function Table<T>({
  caption,
  name,
  columns,
  rows,
  rowKey,
  entity,
  note,
}: {
  caption: string;
  name: string;
  columns: ReadonlyArray<Column<T>>;
  rows: readonly T[];
  rowKey: (row: T) => string;
  entity: (row: T) => React.ReactNode;
  note: React.ReactNode;
}) {
  const th = "px-1.5 py-2 font-normal";
  const td = "px-1.5 py-1 text-center tabular-nums whitespace-nowrap";
  return (
    <div className="overflow-x-auto rounded-xl bg-surface">
      <table className="w-full min-w-[80rem] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className={`${th} w-8 text-center`}>
              #
            </th>
            <th scope="col" className={`${th} text-left`}>
              {name}
            </th>
            {columns.map((c) => (
              <th key={c.label} scope="col" className={`${th} text-center whitespace-nowrap`}>
                <Tip label={c.tip} mode="float" side="bottom">
                  <span>{c.label}</span>
                </Tip>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={rowKey(row)} className="border-t border-border/60 hover-glow">
              <td className="px-1.5 py-1 text-center text-xs text-muted tabular-nums">{i + 1}</td>
              <td className="px-1.5 py-1">{entity(row)}</td>
              {columns.map((c) => (
                <td key={c.label} className={td}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex items-center gap-1.5 border-t border-border px-4 py-2 text-xs text-muted">
        {note}
      </p>
    </div>
  );
}

const empty = (
  <div className="rounded-xl bg-surface p-6">
    <NoteTip label="此範圍沒有符合條件的資料。" />
  </div>
);

/** 只列至少 N 場；ATK、DEF、Score 仍和完整名單比較。 */
const footnote = (shown: number, total: number, label: string, tip: string) => (
  <>
    {shown === total ? `${total} ${label}` : `${shown}／${total} ${label}`}
    <InfoTip label={tip} />
  </>
);

export function TeamStatsTable({
  rows,
  total,
  minGames,
}: {
  rows: readonly TeamTableRow[];
  total: number;
  minGames: number | null;
}) {
  const list = rows.filter((r) => !minGames || r.games >= minGames);
  if (list.length === 0) return empty;
  const games = usage(rows, (r) => r.games);
  const pool = usage(rows, (r) => r.pool);
  const time = usage(rows, (r) => r.minutes ?? 0);
  const firstPick = usage(rows, (r) => r.firstPickRate ?? 0);
  const blue = usage(rows, (r) => r.blueRate);
  const gpm = standout(rows, (r) => r.gpm);
  const dpm = standout(rows, (r) => r.dpm);
  const kd = standout(rows, (r) => r.kd);
  const vspm = standout(rows, (r) => r.vspm);
  const dragons = standout(rows, (r) => r.dragons);
  const objective = (pick: (r: TeamTableRow) => number | null) => {
    const tone = standout(rows, pick);
    return (r: TeamTableRow) => percent(pick(r), tone(r));
  };
  const columns: ReadonlyArray<Column<TeamTableRow>> = [
    { label: "Games", tip: "局數。", cell: (r) => <span className={games(r)}>{r.games}</span> },
    {
      label: "Time",
      tip: "場均比賽時間（分鐘）。",
      cell: (r) => fixed(r.minutes, 1, time(r)),
    },
    {
      label: "WR",
      tip: "勝率，下方是系列賽勝敗。",
      cell: (r) =>
        two(
          <span className={midpointTone(r.winRate, 0.5, 0.1)}>{pct(r.winRate, 0)}</span>,
          `(${r.seriesWins}-${r.series - r.seriesWins})`,
        ),
    },
    {
      label: "FP%",
      tip: "先手率：BP 第一手是這隊的比例，只算有 BP 順序的局。",
      cell: (r) => percent(r.firstPickRate, firstPick(r)),
    },
    {
      label: "FP After L",
      tip: "輸掉上一局後，下一局拿先手的比例，下方是局數。來源沒有誰決定選邊或選序，這是實際結果。",
      cell: (r) =>
        r.firstPickAfterLoss === null
          ? dash
          : two(pct(r.firstPickAfterLoss, 0), `(${r.afterLossGames})`),
    },
    { label: "Blue%", tip: "打藍方的比例。", cell: (r) => percent(r.blueRate, blue(r)) },
    {
      label: "B−R WR",
      tip: "藍方勝率減紅方勝率。",
      cell: (r) => signedPct(r.sideDiff, 0.3),
    },
    {
      label: "Pool",
      tip: "用過幾隻不同英雄。",
      cell: (r) => <span className={pool(r)}>{r.pool}</span>,
    },
    {
      label: "FT%",
      tip: "首塔率，下方是拿到首塔時的勝率。",
      cell: (r) =>
        r.firstTower === null
          ? dash
          : two(
              objective((x) => x.firstTower)(r),
              r.firstTowerWin === null ? "—" : `(${pct(r.firstTowerWin, 0)})`,
            ),
    },
    {
      label: "2+ Grubs",
      tip: "拿到 2 隻以上巢蟲的比例。",
      cell: (r) => objective((x) => x.grubs2)(r),
    },
    { label: "FD%", tip: "首龍率。", cell: (r) => objective((x) => x.firstDragon)(r) },
    { label: "HLD%", tip: "拿到預示者的比例。", cell: (r) => objective((x) => x.herald)(r) },
    { label: "DRG", tip: "場均小龍。", cell: (r) => fixed(r.dragons, 1, dragons(r)) },
    { label: "FBN%", tip: "首巴龍率。", cell: (r) => objective((x) => x.firstBaron)(r) },
    { label: "GD@10", tip: "10 分鐘金差的場均。", cell: (r) => signed(r.gd10, 0, 400) },
    {
      label: "Mid GD",
      tip: "中期金差：@25 金差減 @10 金差的場均，下方是中期領先時的勝率。",
      cell: (r) =>
        r.midGold === null
          ? dash
          : two(
              signed(r.midGold, 0, 1500),
              r.midGoldWin === null ? "—" : `(${pct(r.midGoldWin, 0)})`,
            ),
    },
    { label: "GPM", tip: "全隊每分鐘金錢。", cell: (r) => fixed(r.gpm, 0, gpm(r)) },
    { label: "DPM", tip: "全隊每分鐘對英雄傷害。", cell: (r) => fixed(r.dpm, 0, dpm(r)) },
    {
      label: "KD",
      tip: "擊殺 ÷ 死亡，下方是每分鐘擊殺／死亡。",
      cell: (r) =>
        two(
          fixed(r.kd, 2, kd(r)),
          r.killsPerMin === null || r.deathsPerMin === null
            ? "—"
            : `(${r.killsPerMin.toFixed(2)} / ${r.deathsPerMin.toFixed(2)})`,
        ),
    },
    { label: "VSPM", tip: "全隊每分鐘視野分。", cell: (r) => fixed(r.vspm, 1, vspm(r)) },
    {
      label: "ATK",
      tip: "攻擊值：每分鐘擊殺、DPM、GPM、GD@10、Mid GD、FT% 的平均百分位。",
      cell: (r) => rating(r.attack),
    },
    {
      label: "DEF",
      tip: "防禦值：每分鐘死亡（低較好）、FD%、DRG、HLD%、FBN%、VSPM 的平均百分位。",
      cell: (r) => rating(r.defense),
    },
    { label: "Score", tip: "ATK×0.7＋DEF×0.3，場次少時往 50 收。", cell: scoreCell },
  ];
  return (
    <Table
      caption="隊伍職業賽數據"
      name="Team"
      columns={columns}
      rows={list.slice(0, ENTITY_ROW_LIMIT)}
      rowKey={(r) => r.teamId}
      entity={(r) => (
        <Link href={`/teams/${r.teamId}`} className="flex items-center gap-2 hover:text-accent">
          <TeamMark
            team={{ id: r.teamId, name: r.name, code: r.code, aliases: [], logoRef: null }}
            size={22}
          />
          <span className="truncate">{r.code}</span>
        </Link>
      )}
      note={footnote(
        Math.min(list.length, ENTITY_ROW_LIMIT),
        total,
        "支隊伍",
        `只列至少 3 局的隊伍，最多 ${ENTITY_ROW_LIMIT} 支。ATK、DEF 是和同範圍隊伍比較的百分位。主動權（誰決定選邊或選序）來源沒有紀錄，所以只列實際先手與藍方比例。`,
      )}
    />
  );
}

export function PlayerStatsTable({
  rows,
  total,
  minGames,
}: {
  rows: readonly PlayerTableRow[];
  total: number;
  minGames: number | null;
}) {
  const list = rows.filter((r) => !minGames || r.games >= minGames);
  if (list.length === 0) return empty;
  // 同路比較：輔助的 GPM、DPM 天生低，和全部選手比會整排變紅。
  const byRole = (pick: (r: PlayerTableRow) => number | null) => {
    const peers = new Map<string, number[]>();
    for (const r of rows) {
      const v = pick(r);
      if (v === null) continue;
      peers.set(r.role, [...(peers.get(r.role) ?? []), v]);
    }
    return (r: PlayerTableRow) => {
      const v = pick(r);
      return v === null ? "" : outlierPercentileTone(percentileIn(v, peers.get(r.role) ?? []));
    };
  };
  const neutral = (pick: (r: PlayerTableRow) => number | null) => {
    const peers = new Map<string, number[]>();
    for (const r of rows) {
      const v = pick(r);
      if (v === null) continue;
      peers.set(r.role, [...(peers.get(r.role) ?? []), v]);
    }
    return (r: PlayerTableRow) => {
      const v = pick(r);
      return v === null ? "text-muted" : usageTone(percentileIn(v, peers.get(r.role) ?? []));
    };
  };
  const tone = {
    kp: byRole((r) => r.kp),
    kda: byRole((r) => r.kda),
    dmg: byRole((r) => r.damageShare),
    gold: byRole((r) => r.damagePerGold),
    gpm: byRole((r) => r.gpm),
    dpm: byRole((r) => r.dpm),
    vspm: byRole((r) => r.vspm),
    death: byRole((r) => (r.deathShare === null ? null : -r.deathShare)),
    dtpm: neutral((r) => r.dtpm),
    cp: neutral((r) => r.counterRate),
    pool: neutral((r) => r.pool),
    games: neutral((r) => r.games),
  };
  const columns: ReadonlyArray<Column<PlayerTableRow>> = [
    {
      label: "Games",
      tip: "局數。",
      cell: (r) => <span className={tone.games(r)}>{r.games}</span>,
    },
    {
      label: "WR",
      tip: "勝率，下方是勝敗場。",
      cell: (r) =>
        two(
          <span className={midpointTone(r.winRate, 0.5, 0.1)}>{pct(r.winRate, 0)}</span>,
          `(${r.wins}-${r.games - r.wins})`,
        ),
    },
    {
      label: "Pool",
      tip: "用過幾隻不同英雄。",
      cell: (r) => <span className={tone.pool(r)}>{r.pool}</span>,
    },
    {
      label: "KP%",
      tip: "參團率：（擊殺＋助攻）占全隊擊殺。",
      cell: (r) => percent(r.kp, tone.kp(r)),
    },
    {
      label: "CP%",
      tip: "Counter Pick 率：比對位對手晚選的比例，只算有 BP 順序的局。",
      cell: (r) => percent(r.counterRate, tone.cp(r)),
    },
    {
      label: "KDA",
      tip: "（擊殺＋助攻）÷ 死亡，下方是場均擊殺／死亡／助攻。",
      cell: (r) =>
        two(
          fixed(r.kda, 1, tone.kda(r)),
          `(${r.kills.toFixed(1)} / ${r.deaths.toFixed(1)} / ${r.assists.toFixed(1)})`,
        ),
    },
    {
      label: "KDA±@10",
      tip: "10 分鐘時的 KDA 減對位選手的 KDA。",
      cell: (r) => signed(r.kdaDiff10, 1, 3),
    },
    {
      label: "Lane WR",
      tip: "贏線率：10 分鐘對位金錢領先的比例，下方是 GD@10 場均。",
      cell: (r) =>
        r.laneWinRate === null
          ? dash
          : two(
              <span className={outlierMidpointTone(r.laneWinRate, 0.5, 0.15)}>
                {pct(r.laneWinRate, 0)}
              </span>,
              r.gd10 === null ? "—" : `(${r.gd10 > 0 ? "+" : ""}${Math.round(r.gd10)})`,
            ),
    },
    { label: "DMG%", tip: "傷害占全隊的比例。", cell: (r) => percent(r.damageShare, tone.dmg(r)) },
    { label: "DTH%", tip: "死亡占全隊的比例。", cell: (r) => percent(r.deathShare, tone.death(r)) },
    {
      label: "FB±",
      tip: "參與首殺（擊殺或助攻）的比例減被首殺的比例。",
      cell: (r) => signedPct(r.firstBloodDiff, 0.25),
    },
    {
      label: "DMG/G",
      tip: "金轉傷：傷害 ÷ 金錢。",
      cell: (r) => (r.damagePerGold === null ? dash : percent(r.damagePerGold, tone.gold(r))),
    },
    {
      label: "Mid GD",
      tip: "中期金差：@25 對位金差減 @10 對位金差的場均。",
      cell: (r) => signed(r.midGold, 0, 500),
    },
    { label: "GPM", tip: "每分鐘金錢。", cell: (r) => fixed(r.gpm, 0, tone.gpm(r)) },
    { label: "DPM", tip: "每分鐘對英雄傷害。", cell: (r) => fixed(r.dpm, 0, tone.dpm(r)) },
    { label: "DTPM", tip: "每分鐘承受傷害。", cell: (r) => fixed(r.dtpm, 0, tone.dtpm(r)) },
    { label: "VSPM", tip: "每分鐘視野分。", cell: (r) => fixed(r.vspm, 1, tone.vspm(r)) },
    {
      label: "ATK",
      tip: "攻擊值：KDA、KP%、DPM、DMG%、DMG/G、GD@10、Mid GD 和同路比較的平均百分位。",
      cell: (r) => rating(r.attack),
    },
    {
      label: "DEF",
      tip: "防禦值：場均死亡與 DTH%（低較好）、KDA±@10、FB±、VSPM 和同路比較的平均百分位。",
      cell: (r) => rating(r.defense),
    },
    { label: "Score", tip: "ATK×0.7＋DEF×0.3，場次少時往 50 收。", cell: scoreCell },
  ];
  return (
    <Table
      caption="選手職業賽數據"
      name="Player"
      columns={columns}
      rows={list.slice(0, ENTITY_ROW_LIMIT)}
      rowKey={(r) => r.playerId}
      entity={(r) => (
        <span className="flex items-center gap-2">
          <Tip label={roleName(r.role)} mode="float">
            <RoleIcon role={r.role} size={14} className="text-muted" />
          </Tip>
          <TeamMark
            team={{ id: r.teamId, name: r.teamName, code: r.teamCode, aliases: [], logoRef: null }}
            size={20}
          />
          <Link href={`/players/${r.playerId}`} className="truncate hover:text-accent">
            {r.handle}
          </Link>
        </span>
      )}
      note={footnote(
        Math.min(list.length, ENTITY_ROW_LIMIT),
        total,
        "位選手",
        `只列至少 3 局的選手，最多 ${ENTITY_ROW_LIMIT} 位。隊伍是範圍內最後一場的隊伍，路線是最常打的路線。ATK、DEF 和同路比較。沒有 POG／POM 的資料來源，所以沒有這欄。`,
      )}
    />
  );
}
