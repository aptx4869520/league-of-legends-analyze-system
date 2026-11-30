/**
 * 排行頁 Players 分頁（使用者 2026-11-25）：依選手評分排序，可依路線、賽區篩選。
 * 版面 P4（使用者 2026-11-25 選）：隊伍 Logo 併進選手欄，空間讓給評分長條；組成評分的賽段分成
 * 「聯賽 S1 S2 S3」與「國際賽 FST MSI WLD」兩組，組間細線，之後是成就加分、場數、勝率。
 * 名次前三暗黃、第一名金色流光（topRankTone）；評分用 Score 色階並附漸層長條；勝率以 50% 為中間值上紅綠。
 * 伺服器元件。
 */
import Link from "next/link";
import { RoleIcon } from "@/features/common/viz";
import { Tip } from "@/features/common/tip";
import { TeamMark } from "@/features/schedule/team-mark";
import { midpointTone, scoreTone, topRankTone } from "@/lib/stats/metric-tone";
import type { PlayerRankingRow } from "@/server/services/esports/player-rankings";
import type { Segment } from "@/server/services/esports/transfer-score";
import { Missing } from "@/features/common/missing";

const HEAD = "px-2.5 py-2 font-normal";
/** 組與組之間的細線（第一欄的左邊）。 */
const GROUP_EDGE = "border-l border-border/60";

/**
 * 賽段分數的顏色（使用者 2026-11-25：整片綠色太花）：依 UI 第 40 條，多數格子白色，
 * 只讓值得注意的跳出來——滿分 100 暗黃、60 以下淡紅、低於 40 紅色加粗；沒打的賽段淡灰。
 */
function segmentTone(v: number | null | undefined): string {
  if (v == null) return "text-muted/50";
  const n = Math.round(v);
  if (n >= 100) return "font-semibold text-accent";
  if (n < 40) return "font-semibold text-loss";
  if (n < 60) return "text-loss/75";
  return "text-foreground/85";
}

type SegmentColumn = { key: Segment; label: string; name: string; weight: number };
/** 組成評分的賽段，權重同 transfer-score 的 SEGMENT_WEIGHTS。 */
const SEGMENT_GROUPS: Array<{ label: string; columns: SegmentColumn[] }> = [
  {
    label: "聯賽",
    columns: [
      { key: "S1", label: "S1", name: "Split 1", weight: 15 },
      { key: "S2", label: "S2", name: "Split 2", weight: 25 },
      { key: "S3", label: "S3", name: "Split 3", weight: 40 },
    ],
  },
  {
    label: "國際賽",
    columns: [
      { key: "F", label: "FST", name: "First Stand", weight: 8 },
      { key: "M", label: "MSI", name: "MSI", weight: 15 },
      { key: "W", label: "WLD", name: "Worlds", weight: 25 },
    ],
  },
];

export function PlayerRatingTable({ rows, year }: { rows: PlayerRankingRow[]; year: number }) {
  return (
    // 寬螢幕不設橫向捲動，表頭才能固定在頂部列下方（使用者 2026-11-26：捲動時表頭捲走、第一列被暗角蓋暗；
    // 頁面的暗角是照「表頭固定」的位置畫的，同 Teams、Pro SoloQ 表格）。
    <div
      data-region
      className="overflow-x-auto rounded-xl bg-surface min-[1280px]:overflow-visible"
    >
      <table className="w-full min-w-[62rem] table-fixed text-sm">
        <caption className="sr-only">{year} 選手評分排行</caption>
        <colgroup>
          <col className="w-12" />
          <col className="w-40" />
          <col className="w-24" />
          <col />
          {SEGMENT_GROUPS.flatMap((g) => g.columns).map((c) => (
            <col key={c.key} className="w-12" />
          ))}
          <col className="w-16" />
          <col className="w-16" />
          <col className="w-16" />
        </colgroup>
        <thead className="sticky top-14 z-20">
          <tr className="h-8 text-xs text-muted [&>th]:bg-[var(--rank-head)] [&>th:first-child]:rounded-tl-xl [&>th:last-child]:rounded-tr-xl">
            <th scope="col" className={`${HEAD} text-right`}>
              {/* 名次欄不放「#」（使用者 2026-11-26，全站留白）。 */}
              <span className="sr-only">名次</span>
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              Player
            </th>
            {/* Team 恢復成獨立的窄欄、緊接在選手後面（使用者 2026-11-25：TEAM 標題不見了）。 */}
            <th scope="col" className={`${HEAD} text-left`}>
              Team
            </th>
            <th scope="col" className={`${HEAD} text-left`}>
              <Tip
                label="選手評分（0～100，跨賽區可比），和選手頁 Rating 卡同一份；出賽 20 局以上才列入"
                mode="float"
              >
                <span>Rating</span>
              </Tip>
            </th>
            {SEGMENT_GROUPS.map((g) =>
              g.columns.map((c, i) => (
                <th
                  key={c.key}
                  scope="col"
                  className={`${HEAD} text-center ${i === 0 ? GROUP_EDGE : ""}`}
                >
                  <Tip
                    label={`${g.label}・${c.name} 表現分（同評分刻度），評分權重 ${c.weight}%；沒打這個賽段的人不計`}
                    mode="float"
                    align="right"
                  >
                    <span>{c.label}</span>
                  </Tip>
                </th>
              )),
            )}
            <th scope="col" className={`${HEAD} text-center ${GROUP_EDGE}`}>
              <Tip
                label="成就加分：近三屆國際賽名次（折舊後），轉會評分用"
                mode="float"
                align="right"
              >
                <span>Bonus</span>
              </Tip>
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              Games
            </th>
            <th scope="col" className={`${HEAD} text-center`}>
              WR
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map((r) => {
            const wr = r.games > 0 ? Math.round((r.wins / r.games) * 100) : null;
            return (
              <tr
                key={r.playerId}
                data-search={`${r.handle} ${r.team?.name ?? ""} ${r.team?.code ?? ""}`.toLowerCase()}
                className="h-10 hover-glow"
              >
                <td className="px-2.5 text-right font-semibold tabular-nums">
                  <span className={topRankTone(r.rank, "text-muted")}>{r.rank}</span>
                </td>
                {/* 選手：路線圖示＋名字；隊伍在下一個窄欄。 */}
                <td className="px-2.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <RoleIcon role={r.role} size={14} />
                    <Link
                      href={`/players/${r.playerId}`}
                      className="truncate font-medium hover:text-accent"
                    >
                      {r.handle}
                    </Link>
                  </span>
                </td>
                <td className="px-2.5">
                  {r.team ? (
                    <Link
                      href={`/teams/${r.team.id}`}
                      className="flex min-w-0 items-center gap-1.5 text-xs text-muted hover:text-foreground"
                    >
                      <TeamMark team={r.team} size={16} />
                      <span className="truncate">{r.team.code}</span>
                    </Link>
                  ) : (
                    <Missing className="text-xs" />
                  )}
                </td>
                <td className="px-2.5">
                  <span className="flex items-center gap-3">
                    <span
                      className={`w-10 shrink-0 text-left font-semibold tabular-nums ${scoreTone(r.base)}`}
                    >
                      {r.base.toFixed(1)}
                    </span>
                    <RatingBar value={r.base} />
                  </span>
                </td>
                {SEGMENT_GROUPS.map((g) =>
                  g.columns.map((c, i) => {
                    const v = r.segments[c.key];
                    return (
                      <td
                        key={c.key}
                        className={`px-2.5 text-center text-xs tabular-nums ${segmentTone(v)} ${i === 0 ? GROUP_EDGE : ""}`}
                      >
                        {v == null ? <Missing /> : Math.round(v)}
                      </td>
                    );
                  }),
                )}
                <td className={`px-2.5 text-center text-xs text-muted tabular-nums ${GROUP_EDGE}`}>
                  {r.intl > 0 ? `+${r.intl.toFixed(1)}` : <Missing />}
                </td>
                <td className="px-2.5 text-center text-muted tabular-nums">{r.games}</td>
                <td
                  className={`px-2.5 text-center tabular-nums ${wr === null ? "text-muted" : midpointTone(wr, 50, 15)}`}
                >
                  {wr === null ? <Missing /> : `${wr}%`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 評分長條（使用者 2026-11-25：刻度以 100 為滿，不是本表最高分；做得精緻一點）：
 * 細軌道上 25／50／75 三道淡刻度，填色是由淡到亮的綠色漸層，尾端一顆帶微光的亮點；
 * 滿分（100）整條改暗黃。
 */
function RatingBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  const full = pct >= 100;
  return (
    <span className="relative h-[5px] flex-1 rounded-full bg-foreground/[0.06]">
      {[25, 50, 75].map((t) => (
        <span
          key={t}
          aria-hidden="true"
          className="absolute top-1/2 h-[9px] w-px -translate-y-1/2 bg-foreground/10"
          style={{ left: `${t}%` }}
        />
      ))}
      <span
        className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${
          full ? "from-accent/25 to-accent" : "from-win/10 via-win/45 to-win/85"
        }`}
        style={{ width: `${pct}%` }}
      >
        <span
          aria-hidden="true"
          className={`absolute top-1/2 right-0 size-[7px] translate-x-1/2 -translate-y-1/2 rounded-full ${
            full
              ? "bg-accent shadow-[0_0_6px_var(--accent)]"
              : "bg-[color-mix(in_oklab,var(--win)_60%,white)] shadow-[0_0_6px_color-mix(in_oklab,var(--win)_70%,transparent)]"
          }`}
        />
      </span>
    </span>
  );
}
