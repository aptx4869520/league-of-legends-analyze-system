import Link from "next/link";
import { Tip } from "@/features/common/tip";
import type { FormEntry } from "@/server/services/esports/team-service";
import { Missing } from "@/features/common/missing";

/**
 * 近期系列賽的 W／L 小方塊（16px，中性底、只有字上色，同 ResultChip 的配色）：
 * 懸停看對手、比分與日期，點了進系列賽頁。排行頁與賽事頁的對戰列共用（使用者 2026-11-08）。
 * mirror：右側隊伍用，最新一場在最左邊（鏡像時兩邊最新一場都靠中線，UI_DESIGN 第 17 條）。
 */
export function FormStrip({
  form,
  mirror = false,
  className = "",
}: {
  /** 由新到舊（TeamService.form）。 */
  form: FormEntry[];
  mirror?: boolean;
  className?: string;
}) {
  if (form.length === 0) return null;
  const list = mirror ? form : [...form].reverse();
  return (
    <span className={`items-center gap-0.5 ${className}`}>
      {list.map((f) => (
        <Tip
          key={f.series.id}
          label={`vs ${f.opponent?.name ?? "TBD"} ${f.score ? `${f.score[0]}–${f.score[1]}` : ""} · ${f.series.scheduledAt.slice(0, 10)}`}
          mode="float"
        >
          <Link
            href={`/series/${f.series.id}`}
            className={`relative z-10 flex size-4 items-center justify-center rounded-[3px] bg-surface-raised text-[0.5625rem] font-semibold hover:brightness-150 ${f.result === "W" ? "text-win" : f.result === "L" ? "text-loss" : "text-muted"}`}
          >
            <span aria-hidden="true">{f.result ?? <Missing />}</span>
            <span className="sr-only">
              {f.result === "W" ? "勝" : f.result === "L" ? "敗" : "未定"}
            </span>
          </Link>
        </Tip>
      ))}
    </span>
  );
}
