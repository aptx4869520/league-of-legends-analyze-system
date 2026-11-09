import Link from "next/link";
import { GameImage } from "@/features/catalog/game-image";
import { InfoTip, NoteTip, Tip } from "@/features/common/tip";
import { RoleIcon, roleName } from "@/features/common/viz";
import { championImageUrl } from "@/lib/catalog/images";
import { midpointTone, outlierMidpointTone } from "@/lib/stats/metric-tone";
import { pct } from "@/lib/stats/rates";
import type { MatchupRow } from "@/server/services/stats/stats-service";
import type { ChampionStatsName } from "./champion-stats-table";
import { MoveTriangle } from "@/features/rankings/rank-movement";

/** 對位的鍵：路線＋左邊英雄＋對手（一週前的資料用它對照同一組）。 */
export const matchupKey = (r: { role: string; championId: string; opponentId: string }) =>
  `${r.role}|${r.championId}|${r.opponentId}`;

const WR_STRONG = 0.1;
const LANE_STRONG = 0.1;
const GD_STRONG = 300;
const CSD_STRONG = 10;

/** 可排序的欄位（使用者 2026-11-08：比照其他數據表點表頭排序）。 */
export const MATCHUP_SORT_KEYS = [
  "role",
  "champion",
  "opponent",
  "games",
  "wr",
  "lane",
  "gd15",
  "csd15",
  "kda",
  "oppkda",
] as const;
export type MatchupSortKey = (typeof MATCHUP_SORT_KEYS)[number];
/** 一次最多列出幾筆（排序後再截斷，排序才包含整個範圍）。 */
export const MATCHUP_ROW_LIMIT = 300;
const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];

const COLUMNS: ReadonlyArray<{
  key: MatchupSortKey;
  label: string;
  tip: string;
  value: (r: MatchupRow) => number | null;
}> = [
  { key: "games", label: "Games", tip: "這個對位的局數。", value: (r) => r.games },
  { key: "wr", label: "WR", tip: "左邊英雄的勝率與勝敗場。", value: (r) => r.winRate },
  {
    key: "lane",
    label: "Lane WR",
    tip: "左邊英雄 15 分鐘對位金錢領先的比例。",
    value: (r) => r.laneWinRate,
  },
  { key: "gd15", label: "GD@15", tip: "左邊英雄 15 分鐘對位金差的場均。", value: (r) => r.gd15 },
  {
    key: "csd15",
    label: "CSD@15",
    tip: "左邊英雄 15 分鐘對位補刀差的場均。",
    value: (r) => r.csd15,
  },
  { key: "kda", label: "KDA", tip: "左邊英雄的 KDA。", value: (r) => r.kda },
  { key: "oppkda", label: "Opp KDA", tip: "右邊英雄的 KDA。", value: (r) => r.opponentKda },
];

function Champ({
  id,
  names,
  versionQuery,
}: {
  id: string;
  names: Map<string, ChampionStatsName>;
  versionQuery: string;
}) {
  const n = names.get(id);
  if (!n) return <span className="text-muted">#{id}</span>;
  return (
    <Link
      href={`/champions/${n.slug}${versionQuery}`}
      className="flex min-w-0 items-center gap-2 hover:text-accent"
    >
      <GameImage src={championImageUrl(n.version, n.image)} alt="" label={n.name} size={26} />
      <span className="truncate">{n.name}</span>
    </Link>
  );
}

/**
 * Matchups：同路對位的數據。沒指定英雄時每組只列一次（左邊是勝率較高的一方）；
 * 指定英雄時左邊固定是該英雄。顏色只標該注意的（UI_DESIGN §1 第 40 條）。
 */
export function MatchupTable({
  rows,
  total,
  minGames,
  names,
  versionQuery,
  sort = { key: "games", desc: true },
  sortHref,
  previous,
  previousLabel = "Last week",
}: {
  /** 全部符合條件的對位（表格排序後才截斷到 MATCHUP_ROW_LIMIT）。 */
  rows: readonly MatchupRow[];
  total: number;
  minGames: number;
  names: Map<string, ChampionStatsName>;
  versionQuery: string;
  /** 目前排序（網址 sort／dir）；預設 Games 高到低。 */
  sort?: { key: MatchupSortKey; desc: boolean };
  /** 點表頭換排序的網址；沒給時表頭不能點。 */
  sortHref?: (key: MatchupSortKey, desc: boolean) => string;
  /**
   * 一週前同一組對位的勝率與局數（使用者 2026-11-08：WR 旁顯示勝率變化）；只在指定英雄時給，
   * 沒指定時左右可能對調，不比較。
   */
  previous?: ReadonlyMap<string, { winRate: number; games: number }> | null;
  previousLabel?: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl bg-surface p-6">
        <NoteTip label={`此範圍沒有達到 ${minGames} 局的對位。`} />
      </div>
    );
  }
  // 排序：沒有資料的排最後；同值依局數、勝率（原本的預設順序）。
  const column = COLUMNS.find((c) => c.key === sort.key);
  const nameOf = (id: string) => names.get(id)?.name ?? id;
  const valueOf = (r: MatchupRow): number | string | null =>
    sort.key === "role"
      ? ROLE_ORDER.indexOf(r.role)
      : sort.key === "champion"
        ? nameOf(r.championId)
        : sort.key === "opponent"
          ? nameOf(r.opponentId)
          : (column?.value(r) ?? null);
  const shown = [...rows]
    .sort((a, b) => {
      const x = valueOf(a);
      const y = valueOf(b);
      if (x === null || y === null) return x === null ? (y === null ? 0 : 1) : -1;
      const cmp =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y), "zh-Hant");
      return (sort.desc ? -cmp : cmp) || b.games - a.games || b.winRate - a.winRate;
    })
    .slice(0, MATCHUP_ROW_LIMIT);
  const ariaSort = (key: MatchupSortKey) =>
    sort.key === key ? (sort.desc ? "descending" : "ascending") : undefined;
  // 表頭：點同一欄切換高低；換欄時數字預設高到低、名稱與路線預設 A→Z（上→輔）。
  const ascFirst = (key: MatchupSortKey) =>
    key === "role" || key === "champion" || key === "opponent";
  const head = (key: MatchupSortKey, label: string) =>
    sortHref ? (
      <Link
        href={sortHref(key, sort.key === key ? !sort.desc : !ascFirst(key))}
        scroll={false}
        className={`group/sort relative inline-flex items-center ${sort.key === key ? "glow-on" : "hover:text-foreground"}`}
      >
        {label}
        {/* 目前排序的欄位顯示 ↓／↑；其他欄滑過時淡淡顯示 ↕。箭頭浮在文字右側、不佔寬度，表頭仍與數字置中對齊。 */}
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
  const th = "px-2 py-2 font-normal";
  const td = "px-2 py-1.5 text-center tabular-nums whitespace-nowrap";
  return (
    <div data-region className="overflow-x-auto rounded-xl bg-surface">
      {/* 最後一欄右邊多留空間給排序箭頭（箭頭浮在文字右側、不佔寬度；使用者 2026-11-09：最後一欄太擠）。 */}
      <table className="w-full min-w-[56rem] text-sm [&_tr>*:last-child]:pr-5">
        <caption className="sr-only">英雄對位數據</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className={`${th} text-center`} aria-sort={ariaSort("role")}>
              {head("role", "Role")}
            </th>
            <th scope="col" className={`${th} text-left`} aria-sort={ariaSort("champion")}>
              {head("champion", "Champion")}
            </th>
            <th scope="col" className={`${th} text-left`} aria-sort={ariaSort("opponent")}>
              {head("opponent", "Opponent")}
            </th>
            {COLUMNS.map((col) => (
              <th
                key={col.label}
                scope="col"
                className={`${th} text-center whitespace-nowrap`}
                aria-sort={ariaSort(col.key)}
              >
                <Tip label={col.tip} mode="float" side="bottom">
                  {head(col.key, col.label)}
                </Tip>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr
              key={`${r.role}-${r.championId}-${r.opponentId}`}
              // 搜尋比對英雄與對手的名稱、代稱（使用者 2026-11-08）。
              data-team-search={[r.championId, r.opponentId]
                .flatMap((id) => {
                  const n = names.get(id);
                  return n ? [n.name, n.slug] : [];
                })
                .join(" ")
                .toLowerCase()}
              className="border-t border-border/60 hover-glow"
            >
              <td className="px-2 py-1.5">
                <span className="flex justify-center">
                  <Tip label={roleName(r.role)} mode="float">
                    <RoleIcon role={r.role} size={14} className="text-muted" />
                  </Tip>
                </span>
              </td>
              <td className="px-2 py-1.5">
                <Champ id={r.championId} names={names} versionQuery={versionQuery} />
              </td>
              <td className="px-2 py-1.5">
                <Champ id={r.opponentId} names={names} versionQuery={versionQuery} />
              </td>
              <td className={td}>{r.games}</td>
              <td className={td}>
                <span className="flex flex-col items-center gap-1 leading-none">
                  <span className={`relative ${midpointTone(r.winRate, 0.5, WR_STRONG)}`}>
                    {pct(r.winRate, 0)}
                    <WinRateDelta
                      now={r}
                      before={previous?.get(matchupKey(r)) ?? null}
                      label={previousLabel}
                    />
                  </span>
                  <span className="text-[11px] text-muted">
                    ({r.wins}-{r.games - r.wins})
                  </span>
                </span>
              </td>
              <td className={td}>
                {r.laneWinRate === null ? (
                  <span className="text-muted">—</span>
                ) : (
                  <span className={outlierMidpointTone(r.laneWinRate, 0.5, LANE_STRONG)}>
                    {pct(r.laneWinRate, 0)}
                  </span>
                )}
              </td>
              <td className={td}>
                {r.gd15 === null ? (
                  <span className="text-muted">—</span>
                ) : (
                  <span className={outlierMidpointTone(r.gd15, 0, GD_STRONG)}>
                    {r.gd15 > 0 ? "+" : ""}
                    {Math.round(r.gd15)}
                  </span>
                )}
              </td>
              <td className={td}>
                {r.csd15 === null ? (
                  <span className="text-muted">—</span>
                ) : (
                  <span className={outlierMidpointTone(r.csd15, 0, CSD_STRONG)}>
                    {r.csd15 > 0 ? "+" : ""}
                    {r.csd15.toFixed(1)}
                  </span>
                )}
              </td>
              <td className={td}>{r.kda.toFixed(1)}</td>
              <td className={`${td} text-muted`}>{r.opponentKda.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* 表格的說明圖示一律放右下角（使用者 2026-11-08）。 */}
      <p className="flex items-center justify-end gap-1.5 border-t border-border px-4 py-2 text-xs text-muted">
        {shown.length < total ? `${shown.length} / ${total} Matchups` : `${total} Matchups`}
        <InfoTip
          align="right"
          label={`只列 ${minGames} 局以上的同路對位，預設依局數排序，可點表頭換排序（排序看全部對位，再列出前 ${MATCHUP_ROW_LIMIT} 筆）。指定英雄時，WR 旁的 ▲▼ 是和一週前相比的勝率變化（百分點，這週有新比賽才顯示）。沒指定英雄時每組只列一次，左邊是勝率較高的一方；可在更多篩選指定英雄、調整最少場數。`}
        />
      </p>
    </div>
  );
}

/**
 * 勝率變化：這週有新比賽、且變化至少 1 個百分點才顯示（▲綠／▼紅＋百分點）；浮在數字右側、不佔寬度，WR 仍置中。
 */
function WinRateDelta({
  now,
  before,
  label,
}: {
  now: { winRate: number; games: number };
  before: { winRate: number; games: number } | null;
  label: string;
}) {
  if (!before || now.games <= before.games) return null;
  const d = Math.round((now.winRate - before.winRate) * 100);
  if (d === 0) return null;
  return (
    <span className="absolute top-1/2 left-full ml-1.5 -translate-y-1/2">
      <Tip
        label={`${label}: ${pct(before.winRate, 0)}（${before.games} 局）`}
        mode="float"
        align="right"
      >
        <span
          className={`flex items-center gap-0.5 text-[0.6875rem] font-normal ${d > 0 ? "text-win" : "text-loss"}`}
        >
          <MoveTriangle up={d > 0} />
          {Math.abs(d)}
          <span className="sr-only">個百分點（與一週前比）</span>
        </span>
      </Tip>
    </span>
  );
}
