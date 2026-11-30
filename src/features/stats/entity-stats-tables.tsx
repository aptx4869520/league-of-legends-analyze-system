import Link from "next/link";
import { topRankTone } from "@/lib/stats/metric-tone";
import { NoteTip, InfoTip, Tip } from "@/features/common/tip";
import { CompareToggle } from "@/features/compare/compare-select";
import { RankRow } from "@/features/rankings/rank-row";
import { RankMovement } from "@/features/rankings/rank-movement";
import { teamLogoSrc } from "@/server/services/media/media-service";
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
import { Missing } from "@/features/common/missing";

/** 一次最多列幾列：全部賽事時選手有上千位，表格會太慢也看不完。 */
export const ENTITY_ROW_LIMIT = 200;

const dash = <Missing />;

interface Column<T> {
  label: string;
  tip: string;
  cell: (row: T) => React.ReactNode;
  /** 排序用的值（使用者 2026-11-08：點表頭排序）；沒有資料時為 null，一律排最後。 */
  value: (row: T) => number | null;
}

/** 欄位的網址排序鍵：表頭文字轉小寫、非英數改成「-」（FP After L → fp-after-l）。 */
export const sortKeyOf = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** 網址的排序狀態；key 為 null 時維持預設順序。 */
export interface EntitySort {
  key: string | null;
  desc: boolean;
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
  teamOf,
  glowAt,
  searchOf,
  note,
  nameOf,
  sort = { key: null, desc: true },
  sortHref,
  previous,
  previousLabel = "Last week",
}: {
  caption: string;
  name: string;
  columns: ReadonlyArray<Column<T>>;
  rows: readonly T[];
  rowKey: (row: T) => string;
  entity: (row: T) => React.ReactNode;
  /** 這一列的隊伍：滑過時從 Logo 暈開隊伍色光暈（同排行頁，使用者 2026-11-08）。 */
  teamOf: (row: T) => string;
  /** 光暈中心（Logo 的位置）。 */
  glowAt: string;
  /** 搜尋比對用的小寫文字（篩選列的搜尋，使用者 2026-11-08）。 */
  searchOf: (row: T) => string;
  note: React.ReactNode;
  /** 名稱欄排序用的文字。 */
  nameOf: (row: T) => string;
  sort?: EntitySort;
  /** 點表頭換排序的網址；沒給時表頭不能點。 */
  sortHref?: (key: string, desc: boolean) => string;
  /** 上一期（一週前）的列：名次升降用，套用同樣的排序；沒給時不顯示升降欄。 */
  previous?: readonly T[] | null;
  previousLabel?: string;
}) {
  // 先排序再取前 ENTITY_ROW_LIMIT 列，排序才會包含整個範圍（沒有資料的排最後）。
  const column = columns.find((c) => sortKeyOf(c.label) === sort.key);
  const order = (list: readonly T[]) =>
    sort.key === "name"
      ? [...list].sort((a, b) => {
          const cmp = nameOf(a).localeCompare(nameOf(b));
          return sort.desc ? -cmp : cmp;
        })
      : column
        ? [...list].sort((a, b) => {
            const x = column.value(a);
            const y = column.value(b);
            if (x === null || y === null) return x === null ? (y === null ? 0 : 1) : -1;
            return sort.desc ? y - x : x - y;
          })
        : list;
  const sorted = order(rows);
  const shown = sorted.slice(0, ENTITY_ROW_LIMIT);
  // 名次升降（比照排行頁，使用者 2026-11-08）：一週前同樣的篩選與排序下的名次；依名稱排序時沒有意義，不顯示。
  const movement = previous && sort.key !== "name";
  const previousRank = new Map(
    movement ? order(previous).map((r, i) => [rowKey(r), i + 1] as const) : [],
  );
  const ariaSort = (key: string) =>
    sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined;
  // 表頭：點同一欄切換高低；換欄時數字預設高到低、名稱預設 A→Z。
  const head = (key: string, label: string) =>
    sortHref ? (
      <Link
        href={sortHref(key, sort.key === key ? !sort.desc : key !== "name")}
        scroll={false}
        className={`group/sort relative inline-flex items-center ${sort.key === key ? "glow-on" : "hover:text-foreground"}`}
      >
        {label}
        {/* 目前排序的欄位顯示 ↓／↑；其他欄滑過時淡淡顯示 ↕，提示可以點（使用者 2026-11-08）。箭頭浮在文字右側、不佔寬度，表頭文字仍與下方數字置中對齊。 */}
        <span
          aria-hidden="true"
          className={`absolute left-full ml-0.5 ${sort.key === key ? "" : "opacity-0 transition-opacity group-hover/sort:opacity-50"}`}
        >
          {sort.key === key ? (sort.desc ? "↓" : "↑") : "↕"}
        </span>
      </Link>
    ) : (
      <span>{label}</span>
    );
  const th = "px-1.5 py-2 font-normal";
  const td = "px-1.5 py-1 text-center tabular-nums whitespace-nowrap";
  return (
    <div data-region className="overflow-x-auto rounded-xl bg-surface">
      {/* 最後一欄右邊多留空間給排序箭頭（箭頭浮在文字右側、不佔寬度；使用者 2026-11-09：最後一欄太擠）。 */}
      <table className="w-full min-w-[80rem] text-sm [&_tr>*:last-child]:pr-5">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className={`${th} w-8 text-center`}>
              {/* 名次欄不放「#」（使用者 2026-11-26，全站留白）。 */}
              <span className="sr-only">名次</span>
            </th>
            {movement && (
              <th scope="col" className={`${th} w-9`}>
                <span className="sr-only">Rank change</span>
              </th>
            )}
            <th scope="col" className={`${th} text-left`} aria-sort={ariaSort("name")}>
              {head("name", name)}
            </th>
            {columns.map((c) => (
              <th
                key={c.label}
                scope="col"
                className={`${th} text-center whitespace-nowrap`}
                aria-sort={ariaSort(sortKeyOf(c.label))}
              >
                <Tip label={c.tip} mode="float" side="bottom">
                  {head(sortKeyOf(c.label), c.label)}
                </Tip>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row, i) => (
            <RankRow
              key={rowKey(row)}
              logo={teamLogoSrc(teamOf(row))}
              glowAt={glowAt}
              search={searchOf(row)}
            >
              <td className="px-1.5 py-1 text-center text-xs tabular-nums">
                <span className={topRankTone(i + 1, "text-muted")}>{i + 1}</span>
              </td>
              {movement && (
                <td className="px-0 py-1">
                  <RankMovement
                    rank={i + 1}
                    previous={previousRank.get(rowKey(row)) ?? null}
                    label={previousLabel}
                  />
                </td>
              )}
              <td className="px-1.5 py-1">{entity(row)}</td>
              {columns.map((c) => (
                <td key={c.label} className={td}>
                  {c.cell(row)}
                </td>
              ))}
            </RankRow>
          ))}
        </tbody>
      </table>
      {/* 表格的說明圖示一律放右下角（使用者 2026-11-08）。 */}
      <p className="flex items-center justify-end gap-1.5 border-t border-border px-4 py-2 text-xs text-muted">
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
    <InfoTip label={tip} align="right" />
  </>
);

export function TeamStatsTable({
  rows,
  total,
  minGames,
  sort,
  sortHref,
  previous,
  previousLabel,
}: {
  rows: readonly TeamTableRow[];
  total: number;
  minGames: number | null;
  sort?: EntitySort;
  sortHref?: (key: string, desc: boolean) => string;
  /** 一週前同樣篩選的列（名次升降用）。 */
  previous?: readonly TeamTableRow[] | null;
  previousLabel?: string;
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
    {
      label: "Games",
      value: (r) => r.games,
      tip: "局數。",
      cell: (r) => <span className={games(r)}>{r.games}</span>,
    },
    {
      label: "Time",
      value: (r) => r.minutes,
      tip: "場均比賽時間（分鐘）。",
      cell: (r) => fixed(r.minutes, 1, time(r)),
    },
    {
      label: "WR",
      value: (r) => r.winRate,
      tip: "勝率，下方是系列賽勝敗。",
      cell: (r) =>
        two(
          <span className={midpointTone(r.winRate, 0.5, 0.1)}>{pct(r.winRate, 0)}</span>,
          `(${r.seriesWins}-${r.series - r.seriesWins})`,
        ),
    },
    {
      label: "FP%",
      value: (r) => r.firstPickRate,
      tip: "先手率：BP 第一手是這隊的比例，只算有 BP 順序的局。",
      cell: (r) => percent(r.firstPickRate, firstPick(r)),
    },
    {
      label: "FP After L",
      value: (r) => r.firstPickAfterLoss,
      tip: "輸掉上一局後，下一局拿先手的比例，下方是局數。來源沒有誰決定選邊或選序，這是實際結果。",
      cell: (r) =>
        r.firstPickAfterLoss === null
          ? dash
          : two(pct(r.firstPickAfterLoss, 0), `(${r.afterLossGames})`),
    },
    {
      label: "Blue%",
      value: (r) => r.blueRate,
      tip: "打藍方的比例。",
      cell: (r) => percent(r.blueRate, blue(r)),
    },
    {
      label: "B−R WR",
      value: (r) => r.sideDiff,
      tip: "藍方勝率減紅方勝率。",
      cell: (r) => signedPct(r.sideDiff, 0.3),
    },
    {
      label: "Pool",
      value: (r) => r.pool,
      tip: "用過幾隻不同英雄。",
      cell: (r) => <span className={pool(r)}>{r.pool}</span>,
    },
    {
      label: "FT%",
      value: (r) => r.firstTower,
      tip: "首塔率，下方是拿到首塔時的勝率。",
      cell: (r) =>
        r.firstTower === null
          ? dash
          : two(
              objective((x) => x.firstTower)(r),
              r.firstTowerWin === null ? "–" : `(${pct(r.firstTowerWin, 0)})`,
            ),
    },
    {
      label: "2+ Grubs",
      value: (r) => r.grubs2,
      tip: "拿到 2 隻以上巢蟲的比例。",
      cell: (r) => objective((x) => x.grubs2)(r),
    },
    {
      label: "FD%",
      value: (r) => r.firstDragon,
      tip: "首龍率。",
      cell: (r) => objective((x) => x.firstDragon)(r),
    },
    {
      label: "HLD%",
      value: (r) => r.herald,
      tip: "拿到預示者的比例。",
      cell: (r) => objective((x) => x.herald)(r),
    },
    {
      label: "DRG",
      value: (r) => r.dragons,
      tip: "場均小龍。",
      cell: (r) => fixed(r.dragons, 1, dragons(r)),
    },
    {
      label: "FBN%",
      value: (r) => r.firstBaron,
      tip: "首巴龍率。",
      cell: (r) => objective((x) => x.firstBaron)(r),
    },
    {
      label: "GD@10",
      value: (r) => r.gd10,
      tip: "10 分鐘金差的場均。",
      cell: (r) => signed(r.gd10, 0, 400),
    },
    {
      label: "Mid GD",
      value: (r) => r.midGold,
      tip: "中期金差：@25 金差減 @10 金差的場均，下方是中期領先時的勝率。",
      cell: (r) =>
        r.midGold === null
          ? dash
          : two(
              signed(r.midGold, 0, 1500),
              r.midGoldWin === null ? "–" : `(${pct(r.midGoldWin, 0)})`,
            ),
    },
    {
      label: "GPM",
      value: (r) => r.gpm,
      tip: "全隊每分鐘金錢。",
      cell: (r) => fixed(r.gpm, 0, gpm(r)),
    },
    {
      label: "DPM",
      value: (r) => r.dpm,
      tip: "全隊每分鐘對英雄傷害。",
      cell: (r) => fixed(r.dpm, 0, dpm(r)),
    },
    {
      label: "KD",
      value: (r) => r.kd,
      tip: "擊殺 ÷ 死亡，下方是每分鐘擊殺／死亡。",
      cell: (r) =>
        two(
          fixed(r.kd, 2, kd(r)),
          r.killsPerMin === null || r.deathsPerMin === null
            ? "–"
            : `(${r.killsPerMin.toFixed(2)} / ${r.deathsPerMin.toFixed(2)})`,
        ),
    },
    {
      label: "VSPM",
      value: (r) => r.vspm,
      tip: "全隊每分鐘視野分。",
      cell: (r) => fixed(r.vspm, 1, vspm(r)),
    },
    {
      label: "ATK",
      value: (r) => r.attack,
      tip: "攻擊值：每分鐘擊殺、DPM、GPM、GD@10、Mid GD、FT% 的平均百分位。",
      cell: (r) => rating(r.attack),
    },
    {
      label: "DEF",
      value: (r) => r.defense,
      tip: "防禦值：每分鐘死亡（低較好）、FD%、DRG、HLD%、FBN%、VSPM 的平均百分位。",
      cell: (r) => rating(r.defense),
    },
    {
      label: "Score",
      value: (r) => r.score,
      tip: "ATK×0.7＋DEF×0.3，場次少時往 50 收。",
      cell: scoreCell,
    },
  ];
  return (
    <Table
      caption="隊伍職業賽數據"
      name="Team"
      columns={columns}
      rows={list}
      nameOf={(r) => r.code}
      sort={sort}
      sortHref={sortHref}
      previous={previous?.filter((r) => !minGames || r.games >= minGames)}
      previousLabel={previousLabel}
      rowKey={(r) => r.teamId}
      teamOf={(r) => r.teamId}
      glowAt="3.25rem"
      searchOf={(r) => [r.name, r.code].join(" ").toLowerCase()}
      entity={(r) => (
        // 名稱旁的天平按鈕：勾兩隊進比對頁（ADR-188）。
        <span className="flex items-center gap-1">
          <Link
            href={`/teams/${r.teamId}`}
            className="flex min-w-0 flex-1 items-center gap-2 hover:text-accent"
          >
            <TeamMark
              team={{ id: r.teamId, name: r.name, code: r.code, aliases: [], logoRef: null }}
              size={22}
            />
            <span className="truncate">{r.code}</span>
          </Link>
          <CompareToggle kind="team" id={r.teamId} label={r.name} />
        </span>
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
  sort,
  sortHref,
  previous,
  previousLabel,
}: {
  rows: readonly PlayerTableRow[];
  total: number;
  minGames: number | null;
  sort?: EntitySort;
  sortHref?: (key: string, desc: boolean) => string;
  /** 一週前同樣篩選的列（名次升降用）。 */
  previous?: readonly PlayerTableRow[] | null;
  previousLabel?: string;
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
      value: (r) => r.games,
      tip: "局數。",
      cell: (r) => <span className={tone.games(r)}>{r.games}</span>,
    },
    {
      label: "WR",
      value: (r) => r.winRate,
      tip: "勝率，下方是勝敗場。",
      cell: (r) =>
        two(
          <span className={midpointTone(r.winRate, 0.5, 0.1)}>{pct(r.winRate, 0)}</span>,
          `(${r.wins}-${r.games - r.wins})`,
        ),
    },
    {
      label: "Pool",
      value: (r) => r.pool,
      tip: "用過幾隻不同英雄。",
      cell: (r) => <span className={tone.pool(r)}>{r.pool}</span>,
    },
    {
      label: "KP%",
      value: (r) => r.kp,
      tip: "參團率：（擊殺＋助攻）占全隊擊殺。",
      cell: (r) => percent(r.kp, tone.kp(r)),
    },
    {
      label: "CP%",
      value: (r) => r.counterRate,
      tip: "Counter Pick 率：比對位對手晚選的比例，只算有 BP 順序的局。",
      cell: (r) => percent(r.counterRate, tone.cp(r)),
    },
    {
      label: "KDA",
      value: (r) => r.kda,
      tip: "（擊殺＋助攻）÷ 死亡，下方是場均擊殺／死亡／助攻。",
      cell: (r) =>
        two(
          fixed(r.kda, 1, tone.kda(r)),
          `(${r.kills.toFixed(1)} / ${r.deaths.toFixed(1)} / ${r.assists.toFixed(1)})`,
        ),
    },
    {
      label: "KDA±@10",
      value: (r) => r.kdaDiff10,
      tip: "10 分鐘時的 KDA 減對位選手的 KDA。",
      cell: (r) => signed(r.kdaDiff10, 1, 3),
    },
    {
      label: "Lane WR",
      value: (r) => r.laneWinRate,
      tip: "贏線率：10 分鐘對位金錢領先的比例，下方是 GD@10 場均。",
      cell: (r) =>
        r.laneWinRate === null
          ? dash
          : two(
              <span className={outlierMidpointTone(r.laneWinRate, 0.5, 0.15)}>
                {pct(r.laneWinRate, 0)}
              </span>,
              r.gd10 === null ? "–" : `(${r.gd10 > 0 ? "+" : ""}${Math.round(r.gd10)})`,
            ),
    },
    {
      label: "DMG%",
      value: (r) => r.damageShare,
      tip: "傷害占全隊的比例。",
      cell: (r) => percent(r.damageShare, tone.dmg(r)),
    },
    {
      label: "DTH%",
      value: (r) => r.deathShare,
      tip: "死亡占全隊的比例。",
      cell: (r) => percent(r.deathShare, tone.death(r)),
    },
    {
      label: "FB±",
      value: (r) => r.firstBloodDiff,
      tip: "參與首殺（擊殺或助攻）的比例減被首殺的比例。",
      cell: (r) => signedPct(r.firstBloodDiff, 0.25),
    },
    {
      label: "DMG/G",
      value: (r) => r.damagePerGold,
      tip: "金轉傷：傷害 ÷ 金錢。",
      cell: (r) => (r.damagePerGold === null ? dash : percent(r.damagePerGold, tone.gold(r))),
    },
    {
      label: "Mid GD",
      value: (r) => r.midGold,
      tip: "中期金差：@25 對位金差減 @10 對位金差的場均。",
      cell: (r) => signed(r.midGold, 0, 500),
    },
    {
      label: "GPM",
      value: (r) => r.gpm,
      tip: "每分鐘金錢。",
      cell: (r) => fixed(r.gpm, 0, tone.gpm(r)),
    },
    {
      label: "DPM",
      value: (r) => r.dpm,
      tip: "每分鐘對英雄傷害。",
      cell: (r) => fixed(r.dpm, 0, tone.dpm(r)),
    },
    {
      label: "DTPM",
      value: (r) => r.dtpm,
      tip: "每分鐘承受傷害。",
      cell: (r) => fixed(r.dtpm, 0, tone.dtpm(r)),
    },
    {
      label: "VSPM",
      value: (r) => r.vspm,
      tip: "每分鐘視野分。",
      cell: (r) => fixed(r.vspm, 1, tone.vspm(r)),
    },
    {
      label: "ATK",
      value: (r) => r.attack,
      tip: "攻擊值：KDA、KP%、DPM、DMG%、DMG/G、GD@10、Mid GD 和同路比較的平均百分位。",
      cell: (r) => rating(r.attack),
    },
    {
      label: "DEF",
      value: (r) => r.defense,
      tip: "防禦值：場均死亡與 DTH%（低較好）、KDA±@10、FB±、VSPM 和同路比較的平均百分位。",
      cell: (r) => rating(r.defense),
    },
    {
      label: "Score",
      value: (r) => r.score,
      tip: "ATK×0.7＋DEF×0.3，場次少時往 50 收。",
      cell: scoreCell,
    },
  ];
  return (
    <Table
      caption="選手職業賽數據"
      name="Player"
      columns={columns}
      rows={list}
      nameOf={(r) => r.handle}
      sort={sort}
      sortHref={sortHref}
      previous={previous?.filter((r) => !minGames || r.games >= minGames)}
      previousLabel={previousLabel}
      rowKey={(r) => r.playerId}
      teamOf={(r) => r.teamId}
      glowAt="4.25rem"
      searchOf={(r) => [r.handle, r.teamName, r.teamCode].join(" ").toLowerCase()}
      entity={(r) => (
        <span className="flex items-center gap-2">
          <Tip label={roleName(r.role)} mode="float">
            <RoleIcon role={r.role} size={14} className="text-muted" />
          </Tip>
          <TeamMark
            team={{ id: r.teamId, name: r.teamName, code: r.teamCode, aliases: [], logoRef: null }}
            size={20}
          />
          <Link
            href={`/players/${r.playerId}`}
            className="min-w-0 flex-1 truncate hover:text-accent"
          >
            {r.handle}
          </Link>
          <CompareToggle kind="player" id={r.playerId} label={r.handle} />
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
