import Link from "next/link";
import { LOSS_TINT, WIN_TINT } from "@/features/common/record-text";
import type { StandingRow } from "@/server/services/esports/schedule-service";
import { TeamMark } from "./team-mark";
import { NoteTip, Tip } from "@/features/common/tip";
import { MedalTrophy } from "./placement";
import { RankRow } from "@/features/rankings/rank-row";
import { teamLogoSrc } from "@/server/services/media/media-service";

/**
 * 淘汰賽的並列名次（使用者 2026-11-26：同一輪出局的隊伍沒有先後，1～8 連號會誤導）：
 * 勝敗相同的隊伍並列，名次寫成區間（3-4、5-8）。單淘汰時剛好是冠軍、亞軍、四強、八強。名次欄置中（獎盃與區間同一條中線）。
 */
function tiedPlaces(rows: StandingRow[]): Array<{ start: number; label: string }> {
  const out: Array<{ start: number; label: string }> = [];
  let i = 0;
  while (i < rows.length) {
    let j = i;
    while (
      j + 1 < rows.length &&
      rows[j + 1].wins === rows[i].wins &&
      rows[j + 1].losses === rows[i].losses
    )
      j++;
    const label = i === j ? `${i + 1}` : `${i + 1}-${j + 1}`;
    for (let k = i; k <= j; k++) out.push({ start: i + 1, label });
    i = j + 1;
  }
  return out;
}

export function StandingsTable({
  rows,
  highlightTeamId,
  knockout = false,
  competitionId,
}: {
  rows: StandingRow[];
  highlightTeamId?: string;
  /** 淘汰賽：名次改並列區間；打完時（只剩一隊全勝）前三名換成該賽事的金銀銅獎盃。 */
  knockout?: boolean;
  /** 獎盃輪廓用的賽事 ID。 */
  competitionId?: string;
}) {
  if (rows.length === 0) return <NoteTip label="尚無已結束的系列賽。" />;
  const places = knockout ? tiedPlaces(rows) : null;
  // 打完了才給獎盃：第一名是唯一全勝的隊伍，其他隊都至少輸一場（還在打時不提前發獎盃）。
  const finished =
    knockout && rows.length > 1 && rows[0].losses === 0 && rows.slice(1).every((r) => r.losses > 0);
  return (
    <table className="w-full text-sm">
      <thead>
        {/* 表頭帶底色（全站 thead），上下內距對稱、兩端圓角，文字才置中（使用者 2026-11-08）。 */}
        <tr className="text-xs text-muted [&>th:first-child]:rounded-l-md [&>th:last-child]:rounded-r-md">
          <th scope="col" className="w-10 py-1.5 pl-1.5 text-center font-normal">
            {/* 名次欄不放標題（使用者 2026-11-26 選留白）：獎盃與數字本身就看得出是名次。 */}
            <span className="sr-only">名次</span>
          </th>
          {/* 使用者 2026-11-26：名次欄所有階段都固定 w-10 置中，
              切換入圍賽／小組／淘汰賽時隊名不跳動；W 標籤亮、L 灰，和下面欄位的顏色一致（UI 第 37 條）。 */}
          {/* Team 靠左、和 Logo 左緣對齊（使用者 2026-11-26）：表頭與儲存格同為 pl-3。 */}
          <th scope="col" className="py-1.5 pl-3 text-left font-normal">
            Team
          </th>
          <th scope="col" className="w-8 py-1.5 text-right font-normal text-foreground/80">
            W
          </th>
          <th scope="col" className="w-8 py-1.5 pr-1.5 text-right font-normal">
            L
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <RankRow
            key={r.team.id}
            logo={r.team.id === highlightTeamId ? teamLogoSrc(r.team.id) : null}
            pinned={r.team.id === highlightTeamId}
            glowAt="3.75rem"
            className={r.team.id === highlightTeamId ? "font-semibold" : ""}
          >
            <td className="py-2 pl-1.5 text-center tabular-nums whitespace-nowrap text-muted">
              {places ? (
                finished && places[i].start <= 3 ? (
                  <Tip
                    label={
                      places[i].start === 1
                        ? "Champion"
                        : places[i].start === 2
                          ? "Runner-up"
                          : `#${places[i].label}`
                    }
                    mode="float"
                    nowrap
                    className="inline-flex justify-center align-middle"
                  >
                    <MedalTrophy
                      place={places[i].start as 1 | 2 | 3}
                      size={14}
                      competitionId={competitionId}
                    />
                  </Tip>
                ) : (
                  places[i].label
                )
              ) : (
                i + 1
              )}
            </td>
            <td className="py-2 pl-3">
              <Link
                href={`/teams/${r.team.id}`}
                className="flex items-center gap-2 text-[13px] transition-colors hover:text-warn"
              >
                <TeamMark team={r.team} size={16} />
                {r.team.code}
              </Link>
            </td>
            <td className={`py-2 text-right tabular-nums ${WIN_TINT}`}>{r.wins}</td>
            <td className={`py-2 pr-1.5 text-right tabular-nums ${LOSS_TINT}`}>{r.losses}</td>
          </RankRow>
        ))}
      </tbody>
    </table>
  );
}
