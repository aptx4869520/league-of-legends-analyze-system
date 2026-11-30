import Link from "next/link";
import { Skull } from "@/features/common/icons";
import { LogoGlow } from "@/features/common/logo-glow";
import { httpsImage, type LiveScheduleItem } from "@/lib/live/live-game";
import type { LiveGameSummary } from "@/server/services/esports/live-game-service";
import { LiveTeamLogo } from "./team-logo";
import { Missing } from "@/features/common/missing";

/**
 * 系列賽各局擊殺：每局一欄（G1、G2…），勝方白色、敗方灰色；進行中的局欄名紅色、數字放在呼吸發光的淡底方塊。
 * 只列已打完與進行中的局；擊殺數取自 LoL Esports 即時資料，勝方為推斷值（見 inferWinner）。
 * 還沒開打時先列 G1 空欄，表格位置固定，開賽後直接填入。
 */
export function SeriesKills({
  item,
  games: played,
  teamHrefs = {},
  logos = {},
}: {
  item: LiveScheduleItem;
  games: LiveGameSummary[];
  /** 隊伍代碼 → 隊伍頁網址；對不到本機隊伍的就只顯示文字（liveTeamHrefs）。 */
  teamHrefs?: Record<string, string>;
  /** 隊伍代碼 → 本機 Logo（liveLocalLogos）：滑過時的光暈要取色，外部圖片瀏覽器不讓讀像素，對不到就沒有光暈。 */
  logos?: Record<string, string>;
}) {
  const games: LiveGameSummary[] =
    played.length > 0 ? played : [{ number: 1, state: "unstarted", winner: null, kills: {} }];
  return (
    <section aria-label="各局擊殺">
      <h2 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
        <Skull size={14} aria-hidden="true" className="shrink-0" />
        Series Kills<span className="section-sub">各局擊殺</span>
      </h2>
      <div className="rounded-xl bg-surface p-4">
        <div
          className="grid grid-cols-[minmax(0,1fr)_repeat(var(--n),2rem)] items-center gap-x-1 border-b border-border/60 pb-2 text-xs"
          style={{ "--n": games.length } as React.CSSProperties}
        >
          <span>
            <span className="text-muted">
              {item.state === "completed"
                ? "Final"
                : item.state === "unstarted"
                  ? "Not Started"
                  : item.bestOf
                    ? `Bo${item.bestOf}`
                    : "Series"}
            </span>
          </span>
          {games.map((g) => (
            <span
              key={g.number}
              className={`text-center font-semibold ${g.state === "inProgress" ? "text-loss" : "text-muted"}`}
            >
              G{g.number}
            </span>
          ))}
        </div>
        <div className="mt-1 space-y-0.5">
          {item.teams.map((t) => {
            const team = (
              <>
                <LiveTeamLogo src={httpsImage(t.image)} size={20} />
                {/* 長隊名換行顯示，不截斷。 */}
                <span className="text-[13px] leading-tight break-words">{t.name}</span>
              </>
            );
            return (
              <div
                key={t.code}
                className="group/row relative isolate -mx-2 grid grid-cols-[minmax(0,1fr)_repeat(var(--n),2rem)] items-center gap-x-1 overflow-hidden rounded-lg px-2 py-1 text-sm tabular-nums"
                style={{ "--n": games.length } as React.CSSProperties}
              >
                {/* 滑過整列：隊伍 Logo 主色的漸層光淡入並呼吸，比照選手頁隊伍列（使用者 2026-11-06）；外層管淡入，內層管呼吸。 */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 group-hover/row:opacity-100"
                >
                  <LogoGlow
                    src={logos[t.code]}
                    at="6% 50%"
                    strength={30}
                    reach={65}
                    dim="opacity-100"
                    bright=""
                    className="row-breathe"
                  />
                </span>
                {teamHrefs[t.code] ? (
                  <Link
                    href={teamHrefs[t.code]}
                    className="flex w-fit min-w-0 items-center gap-2 hover:opacity-80 focus-visible:opacity-80 focus-visible:outline-none"
                  >
                    {team}
                  </Link>
                ) : (
                  <span className="flex min-w-0 items-center gap-2">{team}</span>
                )}
                {games.map((g) => {
                  const kills = g.kills[t.code];
                  if (g.state === "inProgress")
                    return (
                      <span
                        key={g.number}
                        className="kills-live mx-auto flex h-7 w-7 items-center justify-center rounded-md bg-surface-raised text-foreground"
                      >
                        {kills ?? <Missing />}
                      </span>
                    );
                  const won = g.winner === t.code;
                  return (
                    <span
                      key={g.number}
                      className={`text-center ${g.winner === null ? "" : won ? "font-semibold text-foreground" : "text-muted"}`}
                    >
                      {kills ?? <Missing />}
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
