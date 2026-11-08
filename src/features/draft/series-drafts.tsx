"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { NoteTip } from "@/features/common/tip";
import { useSeriesGame } from "@/features/live/series-game-context";
import { ROLES } from "@/lib/draft/next-pick";
import {
  inferPickRoles,
  mergeSeriesDraft,
  seriesBanOf,
  slotKey,
  SLOT_COUNT,
  type SeriesDraftGame,
  type Slots,
} from "@/lib/draft/simulator";
import { liveKey, type SimChampion, type SimTeam } from "./bp-simulator";
import { BroadcastBoard, MatchInfo, SeriesBan } from "./broadcast-board";
import { DraftAnalysisPanel } from "./draft-analysis-panel";

const noopSubscribe = () => () => {};

/** 瀏覽器裡 LIVE 頁存下的某一局（沒有或讀不到時為 null）。 */
function readSavedGame(eventId: string | null, game: number) {
  if (!eventId) return null;
  try {
    const raw = localStorage.getItem(liveKey(eventId, game));
    return raw ? (JSON.parse(raw) as Parameters<typeof mergeSeriesDraft>[1]) : null;
  } catch {
    return null;
  }
}

/** 局數分頁下方的勝方：有 Logo 用 Logo，沒有才寫隊名（使用者 2026-11-07）。 */
function WinnerMark({ name, logo, on }: { name: string; logo: string | null; on: boolean }) {
  return (
    <span
      className={`mt-0.5 flex h-3.5 items-center text-[10px] leading-tight text-muted ${on ? "" : "opacity-60"}`}
    >
      <span className="sr-only">勝方 </span>
      {logo ? (
        <>
          <span className="sr-only">{name}</span>
          <AdaptiveLogo src={logo} size={14} />
        </>
      ) : (
        name
      )}
    </span>
  );
}

/**
 * 系列賽頁的 BP 紀錄（使用者 2026-11-06）：依局切換，用和轉播模式相同的格子顯示（唯讀）。
 * 資料以本機賽後資料與賽後存檔為主，缺的部分用瀏覽器裡 LIVE 頁存下的辨識結果補。
 */
export function SeriesDrafts(props: {
  eventId: string | null;
  games: SeriesDraftGame[];
  bestOf: number | null;
  champions: SimChampion[];
  teams: SimTeam[];
  /** 賽事 Logo（中間面板用）；沒有同步時為 null。 */
  competitionLogo: string | null;
  competitionId?: string | null;
}) {
  // 瀏覽器存檔只在用戶端讀得到：hydration 前先不顯示，避免兩邊輸出不一致。
  const client = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  if (!client) return null;
  return <Drafts {...props} />;
}

function Drafts({
  eventId,
  games,
  bestOf,
  champions,
  teams,
  competitionLogo,
  competitionId = null,
}: {
  eventId: string | null;
  games: SeriesDraftGame[];
  bestOf: number | null;
  champions: SimChampion[];
  teams: SimTeam[];
  competitionLogo: string | null;
  competitionId?: string | null;
}) {
  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const merged = useMemo(() => {
    const numbers = new Set(games.map((g) => g.number));
    for (let n = 1; n <= (bestOf ?? 5); n++)
      if (Object.keys(readSavedGame(eventId, n)?.slots ?? {}).length > 0) numbers.add(n);
    return [...numbers]
      .sort((a, b) => a - b)
      .map((number) => {
        const server = games.find((g) => g.number === number) ?? null;
        return { number, server, ...mergeSeriesDraft(server, readSavedGame(eventId, number)) };
      });
  }, [games, bestOf, eventId]);
  // 局數也能從系列賽頁的精簡列切換；LIVE 頁沒有 Provider，只用本地狀態。
  const seriesGame = useSeriesGame();
  const [localSelected, setLocalSelected] = useState<number | null>(null);
  const selected = seriesGame ? seriesGame.picked : localSelected;
  const setSelected = seriesGame ? seriesGame.pick : setLocalSelected;
  const index = Math.max(
    merged.findIndex((g) => g.number === selected),
    selected === null ? merged.length - 1 : 0,
  );
  const current = merged[index];

  // 把目前的局數告訴右欄的虎撲卡；離開 BP 分類時交還，虎撲卡回到全場。
  const setSeriesGame = seriesGame?.setGame;
  const currentNumber = current?.number ?? null;
  useEffect(() => {
    setSeriesGame?.(currentNumber);
    return () => setSeriesGame?.(null);
  }, [setSeriesGame, currentNumber]);

  if (!current)
    return (
      <p className="mt-4 flex items-center gap-2 rounded-xl bg-surface p-6 text-sm text-muted">
        No saved BP
        <NoteTip label="這個系列賽還沒有 BP 資料。比賽在 LIVE 頁讀取轉播，或匯入賽後資料後就會出現。" />
      </p>
    );

  const picksOf = (slots: Slots, side: "blue" | "red") =>
    Array.from({ length: SLOT_COUNT }, (_, i) => slots[slotKey(side, "pick", i)]);
  const picksByGame = merged.map((g) =>
    [...picksOf(g.slots, "blue"), ...picksOf(g.slots, "red")].filter((v): v is string => !!v),
  );
  const positionsOf = (id: string) => byId.get(id)?.positions ?? [];
  // 系列內有重複選過就不是 Fearless，沒有 Series Ban（seriesBanOf 判斷）。
  const banTeams =
    seriesBanOf(picksByGame, index).length > 0
      ? merged.slice(0, index).flatMap((g) =>
          (["blue", "red"] as const).map((side) => ({
            picks: picksOf(g.slots, side),
            rolesKnown: g.rolesKnown[side],
          })),
        )
      : [];
  const rolesFor = (side: "blue" | "red") =>
    current.rolesKnown[side]
      ? [...ROLES]
      : inferPickRoles(picksOf(current.slots, side), positionsOf);
  // 這一局結束後的比分（含這一局）。
  const winsOf = (name: string) =>
    merged.slice(0, index + 1).filter((g) => g.server?.winner === name).length;
  const logoOf = (name: string) =>
    teams.find((t) => t.code.toLowerCase() === name.trim().toLowerCase())?.logo ?? null;
  const { names } = current;
  const teamId = (name: string) =>
    teams.find((t) => t.code.toLowerCase() === name.trim().toLowerCase())?.id ?? null;
  const listOf = (side: "blue" | "red", type: "ban" | "pick") =>
    Array.from({ length: SLOT_COUNT }, (_, i) => current.slots[slotKey(side, type, i)]).filter(
      (v): v is string => !!v,
    );

  return (
    <div className="mt-4 space-y-4">
      <div role="tablist" aria-label="局數" className="flex flex-wrap items-start gap-1 text-xs">
        {merged.map((g, i) => (
          <button
            key={g.number}
            type="button"
            role="tab"
            aria-selected={i === index}
            onClick={() => setSelected(g.number)}
            className={`flex flex-col items-center rounded-full px-3 py-1 ${i === index ? "glow-on text-foreground" : "text-muted hover:text-foreground"}`}
          >
            Game {g.number}
            {g.server?.winner && (
              <WinnerMark name={g.server.winner} logo={logoOf(g.server.winner)} on={i === index} />
            )}
          </button>
        ))}
      </div>
      <div key={current.number}>
        <BroadcastBoard
          readOnly
          slots={current.slots}
          byId={byId}
          names={names}
          active={null}
          roles={{ blue: rolesFor("blue"), red: rolesFor("red") }}
          confirmed={current.rolesKnown}
          top={<SeriesBan teams={banTeams} byId={byId} />}
          center={
            <MatchInfo
              game={current.number}
              bestOf={bestOf}
              wins={{ blue: winsOf(names.blue), red: winsOf(names.red) }}
              first={null}
              names={names}
              logos={{ blue: logoOf(names.blue), red: logoOf(names.red) }}
              patch={current.server?.patch ?? null}
              competitionLogo={competitionLogo}
              competitionId={competitionId}
              teamIds={{ blue: teamId(names.blue), red: teamId(names.red) }}
            />
          }
        />
      </div>
      <DraftAnalysisPanel
        key={`analysis-${current.number}`}
        draft={{
          blue: { bans: listOf("blue", "ban"), picks: listOf("blue", "pick") },
          red: { bans: listOf("red", "ban"), picks: listOf("red", "pick") },
        }}
        teams={{ blue: teamId(names.blue), red: teamId(names.red) }}
        names={names}
        byId={byId}
        rolesKnown={current.rolesKnown}
        gameId={current.server?.gameId ?? null}
      />
    </div>
  );
}
