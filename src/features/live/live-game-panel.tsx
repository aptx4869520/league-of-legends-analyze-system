"use client";

import { Presence } from "@/features/common/presence";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DragonSoulIcon, DragonStrip, SOUL_IN_ROW, soulInRow } from "@/features/common/dragon-icon";
import { DRAGON_LABELS, DRAGON_TYPES, type DragonType } from "@/lib/match/events";
import {
  Clock,
  Sword,
  Flame,
  PlayingCards,
  Scale,
  TrendingUp,
  Handshake,
} from "@/features/common/icons";
import type { GameScoreScale } from "@/lib/live/game-score";
import { GoldStackIcon } from "@/features/common/currency-icons";
import { GoldDiffChart } from "@/features/match/gold-diff-chart";
import { LaneRadars } from "./lane-radar";
import { useSeriesGame } from "./series-game-context";
import { LiveTeamLogo } from "./team-logo";
import { ObjectiveIcon, RoleIcon } from "@/features/common/viz";
import { NoteTip, Tip } from "@/features/common/tip";
import type { LiveDraft, SimChampion, SimTeam } from "@/features/draft/bp-simulator";
import { DraftStage, STAGE_EXIT_MS, type DraftFinal } from "@/features/draft/draft-stage";
import { StartCountdown } from "./start-countdown";
import { ChampionIcon } from "@/features/catalog/champion-icon";
import { ItemIcon } from "@/features/catalog/item-icon";
import { GoldCoinsIcon } from "@/features/common/currency-icons";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { LogoGlow } from "@/features/common/logo-glow";
import { LiveTeamLink, TeamHrefsProvider } from "./team-links";
import { BP_STORAGE_KEY, picksToSlots } from "@/lib/draft/simulator";
import {
  ChampionDamage,
  DamageTaken,
  LiveSection,
  ObjectiveTimeline,
  PlayerDetails,
  BanSlots,
  LeadBar,
  leadTone,
  TeamText,
  PostGamePanel,
  goldTone,
  TeamCompare,
  type RuneRef,
} from "./live-detail-panels";
import {
  httpsImage,
  ROLE_LABEL,
  ROLE_ORDER,
  teamConversion,
  type LiveGameView,
  type LiveNote,
  type LivePlayerState,
  type LiveTeamState,
  type LivePostGameExtra,
  type LiveScheduleItem,
} from "@/lib/live/live-game";
import { Missing } from "@/features/common/missing";

export interface ChampionRef {
  /** BP 頁用的英雄 ID。 */
  id: string;
  /** Data Dragon 代稱（例如 "Aatrox"），懸停卡片查詢用。 */
  slug: string;
  /** 圖示與資料的 Data Dragon 版本。 */
  version: string;
  name: string;
  image: string;
}

const POLL_MS = 15_000;
/** 等局內數據準備好（剛開局）時加快更新。 */
const WARMING_POLL_MS = 5_000;
/** 比賽結束時局內區塊退場的總時間（與 CSS live-exit 的延遲加動畫時間一致）。 */
const FINISH_EXIT_MS = 1300;
/** 局內資料到了之後 BP 區再留多久才退場（使用者 2026-11-07：太快，晚 3 分鐘）。 */
const STAGE_HOLD_MS = 180_000;

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const k = (n: number) => `${(n / 1000).toFixed(1)}k`;
/**
 * 經濟領先：一律寫 +，哪一方領先由藍、紅色表示（使用者 2026-11-15：紅方領先顯示成 − 不對，ADR-473）。
 */
const signedK = (n: number) => `${n !== 0 ? "+" : ""}${(Math.abs(n) / 1000).toFixed(1)}k`;
const ROLE_ICON: Record<string, string> = { bottom: "bot" };
/** 遠古龍也在小龍清單裡（`elder`），另外計數。 */
const elders = (t: { dragons: string[] }) => t.dragons.filter((d) => d === "elder").length;

const STATE_LABEL: Record<LiveGameView["state"], string> = {
  unstarted: "Not Started",
  in_game: "In Game",
  paused: "Paused",
  finished: "Finished",
};

/**
 * 即時分析：選定賽事某一局的延遲資料（ADR-035）。比賽進行中每 15 秒向本機 API 取一次；
 * 本機伺服器有快取，不會讓每個分頁直接打外部來源。
 */
export function LiveGamePanel({
  item,
  initial,
  champions,
  runes,
  spells,
  extras,
  scoreScale = null,
  winners = {},
  winnerLogos = {},
  itemVersion,
  teamHrefs = {},
  bp,
}: {
  item: LiveScheduleItem;
  initial: LiveGameView | null;
  champions: Record<string, ChampionRef>;
  /** 符文 ID → 名稱與圖示（Data Dragon）；取不到時為空物件。 */
  runes: Record<number, RuneRef>;
  /** 召喚師技能數字 key → 名稱與圖示（Data Dragon）。 */
  spells: Record<string, RuneRef>;
  /** 本機已匯入賽後資料的局（補預示者、虛空幼蟲、禁用、傷害總量）。 */
  extras: LivePostGameExtra[];
  /** 賽後表的單局 Score 比較基準。 */
  scoreScale?: GameScoreScale | null;
  /** 已打完各局的勝方隊伍代碼（推斷不出的局不列）。 */
  winners?: Record<number, string>;
  /** 小寫隊伍代碼 → 本機 Logo：選中局數分頁的勝方光暈要取色（外部圖片瀏覽器不讓讀像素）。 */
  winnerLogos?: Record<string, string>;
  itemVersion: string | null;
  /** lolesports 隊伍代碼 → 本機隊伍頁網址（隊伍 Logo 與隊名的連結）。 */
  teamHrefs?: Record<string, string>;
  /** BP 區資料（只有 LIVE 頁傳入）。 */
  bp?: {
    draft: LiveDraft | null;
    final: DraftFinal | null;
    champions: SimChampion[];
    teams: SimTeam[];
    version: string | null;
    /** 一小時內開賽或系列賽進行中（這時才收起左欄賽程）。 */
    imminent: boolean;
  };
}) {
  const [view, setView] = useState(initial);
  // null＝自動：跟著進行中的局（打完換下一局時自動切換）；點選分頁後固定在那一局。
  const [selected, setSelected] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [countdownGone, setCountdownGone] = useState(false);
  /** 這個面板是在開賽前掛載的（只在掛載時決定一次）。 */
  const [openedBeforeStart] = useState(item.state === "unstarted");
  const waitCountdown = item.state === "unstarted" && !countdownGone;
  const live = view ? view.state === "in_game" || view.state === "paused" : false;

  // 系列賽頁：把目前看的局數告訴右欄的盤口與虎撲卡（使用者 2026-11-06）；LIVE 頁沒有 Provider，不做事。
  const setSeriesGame = useSeriesGame()?.setGame;
  const shownGame = view?.gameNumber ?? selected;
  useEffect(() => {
    setSeriesGame?.(shownGame);
    return () => setSeriesGame?.(null);
  }, [setSeriesGame, shownGame]);

  async function load(game: number | null) {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/live/${item.eventId}${game ? `?game=${game}` : ""}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      setView(json.data);
      setError(null);
    } catch (e) {
      // 保留上一次的資料，只顯示錯誤。
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  // 伺服器端逾時沒有帶入資料，或帶入的是舊資料、開局空資料時，掛載後立即載入（使用者 2026-11-08：開頁要等 15 秒才有數字）。
  useEffect(() => {
    if (item.state === "unstarted") return;
    if (initial && !stale(initial) && !warmingUp(initial)) return;
    const id = setTimeout(() => void load(null), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在掛載時執行
  }, []);

  // 賽程從未開賽變成進行中：立刻抓一次局內資料，不等下一輪輪詢（使用者 2026-11-09）。
  useEffect(() => {
    if (!openedBeforeStart || item.state !== "inProgress") return;
    const id = setTimeout(() => void load(null), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在狀態改變時執行
  }, [item.state]);

  const warming = !!view && warmingUp(view);
  useEffect(() => {
    if (!live && item.state !== "inProgress") return;
    const id = setInterval(() => void load(selected), warming ? WARMING_POLL_MS : POLL_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在局數或狀態改變時重設計時器
  }, [live, item.state, selected, item.eventId, warming]);

  // BP 區與局內數據由這裡統一決定先後（使用者 2026-11-06：原本被擠到下方、消失又出現）：這一局有資料後再留 STAGE_HOLD_MS，
  // BP 區先分區塊退場，播完才讓數據逐一進場；同一局有過資料就不再顯示 BP（來源或伺服器暫時回空也不會跑回來）。
  const draft = bp?.draft ?? null;
  const draftKey = draft ? `${draft.eventId}-${draft.gameNumber}` : null;
  const dataReady =
    !!draft &&
    view?.gameNumber === draft.gameNumber &&
    view.state !== "unstarted" &&
    !!view.blue &&
    !!view.red;
  const [doneKeys, setDoneKeys] = useState<readonly string[]>(() =>
    dataReady && draftKey ? [draftKey] : [],
  );
  const [exitKey, setExitKey] = useState<string | null>(null);
  const [enterBody, setEnterBody] = useState(false);
  // 同一局從進行中變成已結束（使用者 2026-11-07：板面一下就跳掉）：先留著上一筆讓局內區塊逐步退場，播完才換賽後版面逐步進場。
  const [prevView, setPrevView] = useState(view);
  const [leaving, setLeaving] = useState<typeof view>(null);
  const [bodyKey, setBodyKey] = useState(0);
  if (view !== prevView) {
    setPrevView(view);
    if (
      prevView?.blue &&
      prevView.red &&
      (prevView.state === "in_game" || prevView.state === "paused") &&
      view?.state === "finished" &&
      view.eventId === prevView.eventId &&
      view.gameNumber === prevView.gameNumber
    )
      setLeaving(prevView);
  }
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => {
      setLeaving(null);
      setEnterBody(true);
      setBodyKey((k) => k + 1);
    }, FINISH_EXIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);
  // 等待中到有資料也逐一進場（使用者 2026-11-07：開賽資料突然出現）；打完的局不播。回到等待（下一局）時重置。
  const bodyReady = !!view && view.state !== "unstarted" && !!view.blue && !!view.red;
  const [bodySeen, setBodySeen] = useState(bodyReady);
  if (bodyReady !== bodySeen && (bodyReady || view)) {
    setBodySeen(bodyReady);
    if (bodyReady) setEnterBody(view.state !== "finished");
  }
  const holdKey = dataReady && draftKey && !doneKeys.includes(draftKey) ? draftKey : null;
  useEffect(() => {
    if (!holdKey) return;
    const t = setTimeout(() => setExitKey(holdKey), STAGE_HOLD_MS);
    return () => clearTimeout(t);
  }, [holdKey]);
  useEffect(() => {
    if (!exitKey) return;
    const t = setTimeout(() => {
      setDoneKeys((d) => [...d, exitKey]);
      setExitKey(null);
      setEnterBody(true);
    }, STAGE_EXIT_MS);
    return () => clearTimeout(t);
  }, [exitKey]);
  const stageActive = !!draftKey && !doneKeys.includes(draftKey);
  const exiting = stageActive && exitKey === draftKey;
  // 還不知道這一局有沒有資料時先不顯示，重新整理比賽中的頁面才不會閃一下 BP 區。
  // 開賽前就開著的頁面例外（使用者 2026-11-09：變成 LIVE 時 BP 面板消失一下又出現）：BP 區原本就在顯示，
  // 不因賽程狀態變成進行中而重新等局內資料。
  const known = !!view || !!error || item.state === "unstarted" || openedBeforeStart;
  // 正在看要 BP 的這一局：退場播完才顯示數據。自己點選其他局時照常顯示。
  const holdBody = stageActive && selected === null && view?.gameNumber === draft?.gameNumber;

  // 未開始的系列賽不顯示局數分頁。
  const playable =
    item.state === "unstarted" ? [] : item.games.filter((g) => g.hasId && g.state !== "unneeded");

  return (
    <TeamHrefsProvider hrefs={teamHrefs}>
      <div className="space-y-4">
        {playable.length > 1 && (
          <div
            role="tablist"
            aria-label="局數"
            className="flex flex-wrap items-start gap-1 text-xs"
          >
            {playable.map((g) => {
              const on = g.number === (view?.gameNumber ?? selected);
              const disabled = g.state === "unstarted";
              const winner = winners[g.number];
              const winnerTeam = item.teams.find(
                (t) => t.code.toLowerCase() === winner?.toLowerCase(),
              );
              const winnerLocal = winner ? winnerLogos[winner.toLowerCase()] : undefined;
              // 選中已打完的局：勝方 Logo 主色的光暈（使用者 2026-11-07）；沒有勝方或取不到本機 Logo 才用金色文字光。
              const glow = on && !!winnerLocal;
              return (
                <button
                  key={g.number}
                  type="button"
                  role="tab"
                  aria-label={`Game ${g.number}`}
                  aria-selected={on}
                  disabled={disabled}
                  onClick={() => {
                    setSelected(g.number);
                    void load(g.number);
                  }}
                  className={`relative isolate flex flex-col items-center rounded-full px-3 py-1 ${glow ? "text-foreground" : on ? "glow-on text-foreground" : "text-muted hover:text-foreground"} disabled:opacity-40`}
                >
                  {glow && (
                    // 外層用圓形遮罩淡出：光暈的雜訊層是整塊方形，不遮會露出方框。
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-x-3 -inset-y-2 -z-10 [mask-image:radial-gradient(ellipse_closest-side,#000_25%,transparent)]"
                    >
                      <LogoGlow
                        src={winnerLocal}
                        strength={34}
                        reach={80}
                        dim="opacity-100"
                        bright=""
                      />
                    </span>
                  )}
                  <span className="flex items-center">
                    {/* 只有正在打的那局寫全名（使用者 2026-11-07），其他局縮成 G1。 */}
                    {/* 金屬白只套在文字本身：用背景填字時，裡面的隱藏文字（進行中）字形也會被畫出來。 */}
                    <span className={g.state === "inProgress" ? "game-live" : undefined}>
                      {g.state === "inProgress" ? `Game ${g.number}` : `G${g.number}`}
                    </span>
                    {g.state === "inProgress" && <span className="sr-only">進行中</span>}
                  </span>
                  {winner && (
                    <span
                      className={`mt-0.5 flex h-3.5 items-center text-[10px] leading-tight text-muted ${on ? "" : "opacity-60"}`}
                    >
                      <span className="sr-only">勝方 {winner}</span>
                      {winnerLocal ? (
                        <AdaptiveLogo src={winnerLocal} size={14} />
                      ) : winnerTeam?.image ? (
                        <LiveTeamLogo src={httpsImage(winnerTeam.image)} size={14} />
                      ) : (
                        <span aria-hidden="true">{winner}</span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        <Presence show={!!error}>
          <p role="alert" className="text-xs text-loss">
            更新失敗，顯示上一次的資料：{error}
          </p>
        </Presence>

        {item.state === "unstarted" ? (
          // 尚未開賽：大字倒數（使用者 2026-11-05），開賽後自動切換成局內數據。
          <StartCountdown at={item.startTime} onGone={() => setCountdownGone(true)} />
        ) : holdBody && (exiting || dataReady) ? null : view && warmingUp(view) ? (
          // 剛開局來源只有開頭影格（金錢都是 0）：不顯示整排 0，等數據進來（使用者 2026-11-08）。
          // 不用卡片，文字呼吸（使用者 2026-11-09）：等待時不佔一塊版面。
          <p className="flex items-center gap-2 py-2 text-sm text-muted">
            <span className="live-wait">Waiting for live stats…</span>
            <NoteTip label="剛開局時 LoL Esports 的局內數據還沒準備好，通常 1～2 分鐘內出現，這裡每 5 秒重試一次。" />
          </p>
        ) : !view || view.state === "unstarted" || !view.blue || !view.red ? (
          // 第一次載入才顯示；已查過但還沒有局內資料時不佔版面（使用者 2026-11-07：等待訊息拿掉）。
          !view && !error ? (
            <p className="flex items-center gap-2 py-2 text-sm text-muted">
              <span className="live-wait">Loading game data…</span>
              <NoteTip label="第一次查看要補齊經濟走勢，約需數秒。" />
            </p>
          ) : null
        ) : (
          // BP 區退場後，數據逐一進場（只播一次）。
          <div
            key={bodyKey}
            className={`space-y-4 ${leaving ? "live-exit" : enterBody ? "live-enter" : ""}`}
          >
            <GameBody
              view={leaving ?? view}
              champions={champions}
              runes={runes}
              spells={spells}
              extra={extras.find((e) => e.gameNumber === view.gameNumber) ?? null}
              scoreScale={scoreScale}
              winnerCode={winners[view.gameNumber] ?? null}
              itemVersion={itemVersion}
              loading={loading}
            />
          </div>
        )}
        {/* 系列賽進行中（或一小時內開賽）整段都收起左欄賽程，不只 BP 期間：BP 換成數據時欄寬不變，版面不會被推一下（使用者 2026-11-08）。 */}
        {bp?.imminent && <span data-bp-stage hidden />}
        {bp && (
          <DraftStage
            draft={draft}
            final={bp.final}
            champions={bp.champions}
            teams={bp.teams}
            version={bp.version}
            // 倒數期間不顯示 BP 區，倒數結束動畫播完才緩慢進場（使用者 2026-11-09：倒數還在跑時 BP 面板已經出現）。
            hidden={waitCountdown || !stageActive || !known}
            slowEnter={item.state === "unstarted" && countdownGone}
            exiting={exiting}
            imminent={bp.imminent}
          />
        )}
      </div>
    </TeamHrefsProvider>
  );
}

function GameBody({
  view,
  champions,
  runes,
  spells,
  extra,
  winnerCode,
  itemVersion,
  loading,
  scoreScale,
}: {
  view: LiveGameView;
  scoreScale: GameScoreScale | null;
  champions: Record<string, ChampionRef>;
  runes: Record<number, RuneRef>;
  spells: Record<string, RuneRef>;
  extra: LivePostGameExtra | null;
  /** 由即時資料推斷的勝方隊伍代碼（沒有匯入賽後資料時使用）。 */
  winnerCode: string | null;
  itemVersion: string | null;
  loading: boolean;
}) {
  const blue = view.blue!;
  const red = view.red!;
  const diff = blue.gold - red.gold;
  return (
    <>
      {view.state === "finished" && (
        <PostGamePanel
          view={view}
          extra={extra}
          winnerCode={winnerCode}
          champions={champions}
          itemVersion={itemVersion}
          runes={runes}
          spells={spells}
          scoreScale={scoreScale}
        />
      )}

      {/* 比分 → 局勢分析 → 選手對位 → 經濟與物件 → 細項 → 選角（使用者 2026-11-08）；由局勢到個人再到固定資料（使用者 2026-11-07）。賽後統計已含比分、Stats 與 Build，這三塊比賽結束後不再重複。 */}

      {view.state !== "finished" && (
        <LiveSection fixed title="Game Score" sub="局內比分" className="p-4">
          {/* 第一行是狀態列：左局數與狀態、中間遊戲時間、右延遲說明（使用者 2026-11-08）。 */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center text-xs text-muted">
            {/* 局數淡、狀態掃光；時間在比分正上方，冒號隨秒閃動；同一頁的紅點只留賽程與比賽卡（使用者 2026-11-07）。 */}
            <span className="flex items-center gap-2.5">
              <span className="text-[0.625rem] tracking-[0.18em] uppercase">
                Game {view.gameNumber}
              </span>
              <span aria-hidden="true" className="h-3 v-rule" />
              <span
                className={`flex items-center gap-2 text-[0.625rem] font-semibold tracking-[0.18em] uppercase ${
                  view.state === "in_game"
                    ? "live-sweep"
                    : view.state === "paused"
                      ? "text-accent"
                      : ""
                }`}
              >
                {view.state === "paused" && (
                  <span aria-hidden="true" className="size-[5px] rounded-full bg-accent" />
                )}
                {STATE_LABEL[view.state]}
              </span>
            </span>
            <span className="text-base font-semibold text-foreground tabular-nums">
              {clock(view.elapsedMs)
                .split(":")
                .map((part, i) =>
                  i === 0 ? (
                    part
                  ) : (
                    <span key={i}>
                      <span className={view.state === "in_game" ? "clock-tick" : ""}>:</span>
                      {part}
                    </span>
                  ),
                )}
            </span>
            <span className="flex justify-end">
              <Tip
                label={`LoL Esports 網站，約 1 分鐘延遲；資料時間 ${view.frameAt ? new Date(view.frameAt).toLocaleTimeString("zh-TW", { hour12: false }) : "–"}${stale(view) ? "；目前連不上，顯示上次取得的畫面" : ""}`}
                mode="float"
                align="right"
              >
                <span className={`flex items-center text-muted ${loading ? "opacity-60" : ""}`}>
                  <Clock size={14} aria-hidden="true" />
                  <span className="sr-only">Delayed</span>
                </span>
              </Tip>
            </span>
          </div>
          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            <div>
              <LiveTeamLink
                code={blue.code}
                className="flex items-center gap-2 text-lg font-semibold"
              >
                <LiveTeamLogo src={blue.image} size={22} />
                {blue.code}
              </LiveTeamLink>
              <p className="text-xs text-muted tabular-nums">
                <span className={goldTone(blue.gold, red.gold)}>{k(blue.gold)}</span> Gold
              </p>
            </div>
            <p className="text-3xl font-bold tabular-nums">
              <span className={leadTone(blue.kills, red.kills)}>{blue.kills}</span>
              <span className="mx-2 text-muted">:</span>
              <span className={leadTone(red.kills, blue.kills)}>{red.kills}</span>
            </p>
            <div className="text-right">
              <LiveTeamLink
                code={red.code}
                className="flex items-center justify-end gap-2 text-lg font-semibold"
              >
                {red.code}
                <LiveTeamLogo src={red.image} size={22} />
              </LiveTeamLink>
              <p className="text-xs text-muted tabular-nums">
                <span className={goldTone(red.gold, blue.gold)}>{k(red.gold)}</span> Gold
              </p>
            </div>
          </div>
          <div className="mt-3">
            <LeadBar left={blue.gold} right={red.gold} />
            {/* 只顯示數字；「經濟差」說明懸停才出現（原則 11）。 */}
            <p className="mt-2 text-center text-xs tabular-nums">
              <Tip label="經濟領先，藍色＝藍方領先、紅色＝紅方領先" mode="float">
                <span
                  className={
                    diff > 0 ? "text-blue-side" : diff < 0 ? "text-red-side" : "text-muted"
                  }
                >
                  {signedK(diff)}
                </span>
              </Tip>
            </p>
          </div>
          {/* 順序：推塔、兵營、小龍，其餘野怪物件依生成時間（虛空幼蟲、預示者、巴龍、遠古龍）。 */}
          <dl className="mt-4 grid grid-cols-[1fr_auto_1fr] gap-x-4 gap-y-1.5 text-sm tabular-nums">
            <Row
              label="推塔"
              b={blue.towers}
              r={red.towers}
              icon={<ObjectiveIcon kind="tower" size={20} />}
            />
            <Row
              label="兵營"
              b={blue.inhibitors}
              r={red.inhibitors}
              icon={<ObjectiveIcon kind="inhibitor" size={20} />}
            />
            <dd>
              <DragonStrip dragons={blue.dragons} />
            </dd>
            <dt className="flex h-6 items-center justify-center">
              <Tip label="小龍" mode="float">
                <ObjectiveIcon kind="dragon" size={20} />
              </Tip>
            </dt>
            <dd className="flex justify-end">
              <DragonStrip dragons={red.dragons} reverse />
            </dd>
            {(
              [
                // 即時來源沒有虛空幼蟲與預示者：只在本機匯入這一局的賽後資料後顯示數字。
                [
                  "grubs",
                  extra
                    ? "虛空幼蟲"
                    : "虛空幼蟲（即時來源沒有這項資料，賽後匯入 Leaguepedia 後顯示）",
                  extra?.blue.grubs ?? null,
                  extra?.red.grubs ?? null,
                ],
                [
                  "herald",
                  extra ? "預示者" : "預示者（即時來源沒有這項資料，賽後匯入 Leaguepedia 後顯示）",
                  extra?.blue.heralds ?? null,
                  extra?.red.heralds ?? null,
                ],
                ["baron", "巴龍", blue.barons, red.barons],
                ["elder", "遠古龍", elders(blue), elders(red)],
              ] as const
            ).map(([kind, label, b, r]) => (
              <Row
                key={kind}
                label={label}
                b={b}
                r={r}
                icon={<ObjectiveIcon kind={kind} size={20} />}
              />
            ))}
          </dl>
        </LiveSection>
      )}
      {view.notes.length > 0 && (
        <LiveSection title="Insights" sub="局勢分析" className="px-4 py-3">
          {/* 一排「圖示＋隊伍 Logo＋數值」，完整句子懸停出現（使用者 2026-11-04：省空間、圖示優先）。 */}
          {/* 每項三個元素，靠細線分開（使用者 2026-11-06）。overflow-hidden 讓換行後位於行首的細線被裁掉。 */}
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 overflow-hidden text-sm">
            {view.notes.map((n, i) => (
              <li
                key={i}
                className="relative before:absolute before:top-1/2 before:-left-3 before:h-3.5 before:w-px before:-translate-y-1/2 before:bg-foreground/20"
              >
                <NoteChip note={n} blue={blue} red={red} />
              </li>
            ))}
          </ul>
        </LiveSection>
      )}

      {view.state !== "finished" && (
        <LiveSection title="Scoreboard" sub="選手對位" className="@container p-2">
          {/* 隊名和欄位圖示同一行（使用者 2026-11-07）：隊名疊在 KDA 欄的位置，KDA 不放圖示；單位只在這裡出現一次，名稱懸停，左右鏡像。 */}
          {/* 往下貼近第一列（使用者 2026-11-07：圖示離數字太遠）；z-10 讓懸停不被下一列的內距擋住。 */}
          <div className="relative z-10 -mb-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 pt-3.5">
            <div className="relative">
              <span className="absolute -top-1.5 left-0 flex -translate-y-1/2 items-center gap-1.5 text-xs font-semibold">
                <LiveTeamLogo src={view.blue?.image} size={16} />
                {view.blue?.code}
              </span>
              <StatColumns header />
            </div>
            <span className="w-14" />
            <div className="relative">
              <span className="absolute -top-1.5 right-0 flex -translate-y-1/2 flex-row-reverse items-center gap-1.5 text-xs font-semibold">
                <LiveTeamLogo src={view.red?.image} size={16} />
                {view.red?.code}
              </span>
              <StatColumns header mirror />
            </div>
          </div>
          {/* 隔列淡底色分隔，左右兩邊鏡像對稱（KDA 都在外側、靠近頭像）。 */}
          {/* 各數據在同一隊五人中最高者標暗黃色（兩隊分別計算）。 */}
          {ROLE_ORDER.map((role) => {
            const b = view.players.find((p) => p.side === "blue" && p.role === role);
            const r = view.players.find((p) => p.side === "red" && p.role === role);
            const d = (b?.gold ?? 0) - (r?.gold ?? 0);
            return (
              <div
                key={role}
                className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-lg px-2 py-2 odd:bg-foreground/[0.03]"
              >
                {b ? (
                  <PlayerCell
                    p={b}
                    champions={champions}
                    itemVersion={itemVersion}
                    best={teamBest(view.players, "blue")}
                    conversion={teamConversion(b, view.players)}
                  />
                ) : (
                  <span />
                )}
                <span className="flex w-14 flex-col items-center text-xs tabular-nums">
                  <Tip label={ROLE_LABEL[role]} mode="float">
                    <RoleIcon role={ROLE_ICON[role] ?? role} size={14} />
                  </Tip>
                  {b && r && (
                    <span
                      className={d > 0 ? "text-blue-side" : d < 0 ? "text-red-side" : "text-muted"}
                    >
                      {signedK(d)}
                    </span>
                  )}
                </span>
                {r ? (
                  <PlayerCell
                    p={r}
                    champions={champions}
                    itemVersion={itemVersion}
                    best={teamBest(view.players, "red")}
                    conversion={teamConversion(r, view.players)}
                    mirror
                  />
                ) : (
                  <span />
                )}
              </div>
            );
          })}
        </LiveSection>
      )}

      <LiveSection title="Gold Diff" sub="經濟差走勢" className="p-4">
        <GoldDiffChart
          points={view.gold}
          blueName={blue.code}
          redName={red.code}
          blueLogo={blue.image}
          redLogo={red.image}
        />
      </LiveSection>

      <ObjectiveTimeline view={view} />

      <ChampionDamage view={view} extra={extra} champions={champions} />

      <DamageTaken view={view} extra={extra} champions={champions} />

      <TeamCompare view={view} />

      <LaneRadars view={view} />

      {view.state !== "finished" && (
        <PlayerDetails
          view={view}
          champions={champions}
          runes={runes}
          spells={spells}
          extra={extra}
        />
      )}

      {/* 開打後英雄已在選手對位裡、即時來源也沒有禁用，選角放最後（使用者 2026-11-08）。 */}
      <DraftStrip view={view} champions={champions} extra={extra} />
    </>
  );
}

/**
 * 本局選角：依位置排列雙方英雄。來源（livestats）只有選用、沒有禁用與選角順序，
 * 開局後約 1 分鐘才出現。「帶進 BP」把選用放進 BP 頁的選用格，禁用留給使用者補。
 */
function DraftStrip({
  view,
  champions,
  extra,
}: {
  view: LiveGameView;
  champions: Record<string, ChampionRef>;
  /** 匯入後的禁用；即時來源沒有禁用，未匯入時顯示空位。 */
  extra: LivePostGameExtra | null;
}) {
  const router = useRouter();
  const picks = (side: "blue" | "red") =>
    ROLE_ORDER.map((role) => view.players.find((p) => p.side === side && p.role === role));
  const blue = picks("blue");
  const red = picks("red");
  const ids = (list: typeof blue) => list.map((p) => (p ? (champions[p.champion]?.id ?? "") : ""));

  function toBp() {
    try {
      const raw = localStorage.getItem(BP_STORAGE_KEY);
      const had = raw ? Object.keys((JSON.parse(raw) as { slots?: object }).slots ?? {}).length : 0;
      if (had > 0 && !window.confirm("會取代 BP 頁目前的排列，要繼續嗎？")) return;
      localStorage.setItem(
        BP_STORAGE_KEY,
        JSON.stringify({
          mode: "pro",
          slots: picksToSlots(ids(blue), ids(red)),
          blueName: view.blue!.code,
          redName: view.red!.code,
        }),
      );
    } catch {
      // 私密瀏覽等情況寫不進去：仍然前往 BP 頁。
    }
    router.push("/bp");
  }

  const cell = (p: (typeof blue)[number], key: string, side: "blue" | "red") => {
    const c = p ? champions[p.champion] : undefined;
    return (
      // 上緣細線依陣營上色（使用者 2026-11-06）。有英雄資料時用懸停卡片（含選手名稱），沒有時保留文字提示。
      <span key={key} className={`pick-edge pick-edge-${side}`}>
        {c ? (
          <ChampionIcon
            slug={c.slug}
            version={c.version}
            src={c.image}
            name={c.name}
            note={p!.name}
            size={32}
            className="rounded-md"
          />
        ) : (
          <Tip label={p?.champion ?? "–"} mode="float">
            <span className="flex size-8 items-center justify-center rounded-md bg-surface-raised text-[10px]">
              {p?.champion.slice(0, 3) ?? ""}
            </span>
          </Tip>
        )}
      </span>
    );
  };
  // 英雄下方的路線圖示（使用者 2026-11-06）：選用已依 ROLE_ORDER 排好，一格對一隻。
  const roleIcons = ROLE_ORDER.map((role) => (
    <span key={role} className="flex w-8 justify-center">
      <Tip label={ROLE_LABEL[role]} mode="float">
        <span className="bp-role-white">
          <RoleIcon role={ROLE_ICON[role] ?? role} size={12} />
        </span>
      </Tip>
    </span>
  ));

  return (
    <LiveSection title="Draft" sub="本局選角" className="overflow-x-auto p-3">
      {/*
        五欄同一組格線（使用者 2026-11-06）：隊伍跨禁用與選用兩列置中，同時對應上下兩排；
        中間欄上面是 Bans、下面是劍，每列各有自己的標示，左右完全對稱。
      */}
      <div className="mx-auto grid w-fit grid-cols-[3.5rem_auto_2rem_auto_3.5rem] items-center gap-x-3 gap-y-2">
        <span className="row-span-2 flex items-center gap-1 text-xs font-semibold">
          <LiveTeamLogo src={view.blue!.image} size={16} />
          {view.blue!.code}
        </span>
        <BanSlots bans={extra?.blue.bans ?? []} size={32} />
        <span className="justify-self-center text-[10px] text-muted">Bans</span>
        <BanSlots bans={extra?.red.bans ?? []} size={32} reverse />
        <span className="row-span-2 flex items-center justify-end gap-1 text-xs font-semibold">
          {view.red!.code}
          <LiveTeamLogo src={view.red!.image} size={16} />
        </span>
        <div className="flex items-center gap-1">
          {blue.map((p, i) => cell(p, `b${i}`, "blue"))}
        </div>
        <Tip label="帶進 BP（禁用需自行補上：來源沒有禁用資料）" mode="float" align="right">
          <button
            type="button"
            onClick={toBp}
            aria-label="帶進 BP"
            className="flex size-8 items-center justify-center text-muted hover:text-foreground"
          >
            <CrossedSwords size={28} />
          </button>
        </Tip>
        <div className="flex flex-row-reverse items-center gap-1">
          {red.map((p, i) => cell(p, `r${i}`, "red"))}
        </div>
        <span />
        <div className="-mt-0.5 flex items-center gap-1">{roleIcons}</div>
        <span />
        <div className="-mt-0.5 flex flex-row-reverse items-center gap-1">{roleIcons}</div>
      </div>
    </LiveSection>
  );
}

/** 細緻的交叉雙劍（使用者 2026-11-06）：錐形劍身＋中央血槽＋護手＋劍柄；劍身填底色，上面那把會遮住下面那把。 */
function CrossedSwords({ size }: { size: number }) {
  const sword = (
    <>
      <path
        d="M27.5 4.5 25 5.2 10.6 19.6 12.4 21.4 26.8 7Z"
        fill="var(--surface)"
        strokeLinejoin="round"
      />
      <path d="M26.4 5.6 11.5 20.5" opacity={0.45} strokeWidth={0.6} />
      <path d="M8 18 14 24" />
      <path d="M11 21 6.8 25.2" />
      <circle cx={5.8} cy={26.2} r={1.1} fill="var(--surface)" />
    </>
  );
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <g transform="matrix(-1 0 0 1 32 0)">{sword}</g>
      {sword}
    </svg>
  );
}

function Row({
  label,
  b,
  r,
  icon,
}: {
  label: string;
  /** null＝來源沒有這項資料，顯示「–」。 */
  b: number | null;
  r: number | null;
  icon: React.ReactNode;
}) {
  return (
    <>
      <dd className={`flex h-6 items-center ${leadTone(b, r)}`}>
        <span className="inline-block w-[18px] text-center">{b ?? <Missing />}</span>
      </dd>
      <dt className="flex h-6 items-center justify-center">
        <Tip label={label} mode="float">
          {icon}
        </Tip>
      </dt>
      <dd className={`flex h-6 items-center justify-end ${leadTone(r, b)}`}>
        <span className="inline-block w-[18px] text-center">{r ?? <Missing />}</span>
      </dd>
    </>
  );
}

type BestKey = "cs" | "gold" | "killParticipation" | "damageShare" | "conversion";
type ColumnKey = "kda" | BestKey;

/**
 * 選手對位的數據欄（固定欄寬，表頭與每一列對齊）。
 * 版面依「選手對位」區塊的寬度切換（容器查詢）：784px 以上數據與裝備同一行（道具放路線圖示左右的原位）；不足時裝備移到下一行，
 * KDA、補刀、經濟三欄也收窄（百分比與傷轉不收，數字才不會黏在一起）。784 = 兩側各 336（頭像 42＋數據 224＋裝備兩行 70）＋中欄與內距 112；900 以上裝備排成一行（7 件 18px，138）。
 */
const STAT_COLUMNS: ReadonlyArray<{
  key: ColumnKey;
  label: string;
  icon: React.ReactNode;
  width: string;
}> = [
  {
    key: "kda",
    label: "擊殺／死亡／助攻",
    // 比分格式一看就懂，表頭這格讓給隊名。
    icon: null,
    width: "w-11 @min-[784px]:w-12",
  },
  { key: "cs", label: "補刀", icon: <Sword size={13} />, width: "w-7 @min-[784px]:w-8" },
  { key: "gold", label: "經濟", icon: <GoldCoinsIcon size={14} />, width: "w-9 @min-[784px]:w-10" },
  // 比其他百分比欄寬：參團率常到 100%（四個字元），w-8 會和右邊的傷害佔比黏在一起。
  { key: "killParticipation", label: "參團率", icon: <Handshake size={13} />, width: "w-10" },
  { key: "damageShare", label: "隊內傷害佔比", icon: <Flame size={13} />, width: "w-8" },
  {
    key: "conversion",
    label: "隊內傷轉比：隊內傷害佔比 ÷ 隊內經濟佔比，只適合同隊互相比較",
    icon: <Scale size={13} />,
    width: "w-8",
  },
];

/**
 * 一列數據欄或表頭（header）：右側（mirror）反向排列，與左側鏡像。
 * 同隊最高值暗黃色（UI_DESIGN 原則 16）；KDA 白色，其他一般亮度；來源沒有的資料顯示「–」。
 */
function StatColumns({
  values,
  isBest,
  header = false,
  mirror = false,
}: {
  values?: Record<ColumnKey, string | null>;
  isBest?: (key: BestKey) => boolean;
  header?: boolean;
  mirror?: boolean;
}) {
  return (
    <span
      // 面板寬時欄位之間拉開（使用者 2026-11-08：空間很大卻擠在一起）；表頭與數字用同一組間距，上下才對齊。
      // 表頭往內推「頭像 36px＋頭像與數據的間距」，間距跟選手列一樣隨面板寬度變（6／16／24px），圖示才對準數字（使用者 2026-11-09）。
      className={`flex text-xs tabular-nums @min-[1000px]:gap-x-3 @min-[1300px]:gap-x-5 ${mirror ? "flex-row-reverse" : ""} ${header ? `translate-y-0.5 ${mirror ? "pr-[42px] @min-[1000px]:pr-[52px] @min-[1300px]:pr-[60px]" : "pl-[42px] @min-[1000px]:pl-[52px] @min-[1300px]:pl-[60px]"}` : "mt-0.5"}`}
    >
      {STAT_COLUMNS.map((c) => {
        if (header)
          return (
            <span key={c.key} className={`flex ${c.width} shrink-0 justify-center text-muted`}>
              {c.icon && (
                <Tip label={c.label} mode="float" align={mirror ? "right" : "left"}>
                  {c.icon}
                </Tip>
              )}
            </span>
          );
        const v = values?.[c.key] ?? null;
        const best = c.key !== "kda" && isBest?.(c.key);
        return (
          <span
            key={c.key}
            className={`${c.width} shrink-0 text-center whitespace-nowrap ${
              v === null
                ? "text-muted"
                : c.key === "kda"
                  ? "font-medium text-foreground"
                  : best
                    ? "font-medium text-warn/85"
                    : "text-foreground/75"
            }`}
          >
            {v ?? <Missing />}
          </span>
        );
      })}
    </span>
  );
}

/** 各數據的取值；傷轉為隊內傷轉比（傷害佔比 ÷ 經濟佔比）。 */
const statOf = (p: LivePlayerState, key: BestKey, players: readonly LivePlayerState[]) =>
  key === "conversion" ? teamConversion(p, players) : p[key];

/** 同一隊五人中各數據的最高值（並列時都標示；沒有資料或全為 0 不標示）。 */
function teamBest(players: LivePlayerState[], side: LivePlayerState["side"]) {
  const team = players.filter((p) => p.side === side);
  const max = (key: BestKey) => Math.max(0, ...team.map((p) => statOf(p, key, players) ?? 0));
  return {
    cs: max("cs"),
    gold: max("gold"),
    killParticipation: max("killParticipation"),
    damageShare: max("damageShare"),
    conversion: max("conversion"),
  };
}

function PlayerCell({
  p,
  champions,
  itemVersion,
  best,
  conversion,
  mirror = false,
}: {
  p: LivePlayerState;
  champions: Record<string, ChampionRef>;
  itemVersion: string | null;
  /** 同隊各數據最高值；與本人相同時標暗黃色。 */
  best: Record<BestKey, number>;
  /** 隊內傷轉比；沒有傷害佔比時為 null。 */
  conversion: number | null;
  mirror?: boolean;
}) {
  const valueOf = (key: BestKey) => (key === "conversion" ? conversion : p[key]);
  const isBest = (key: BestKey) => best[key] > 0 && (valueOf(key) ?? 0) === best[key];
  const c = champions[p.champion];
  const hp = p.maxHealth > 0 ? p.health / p.maxHealth : 0;
  const items = p.items.filter((id) => id > 0 && !String(id).startsWith("33")).slice(0, 7);
  return (
    <div
      className={`grid min-w-0 gap-x-1.5 gap-y-1 @min-[784px]:flex @min-[784px]:items-center @min-[1000px]:gap-x-4 @min-[1300px]:gap-x-6 ${
        mirror
          ? "grid-cols-[minmax(0,1fr)_auto] text-right @min-[784px]:flex-row-reverse"
          : "grid-cols-[auto_minmax(0,1fr)]"
      }`}
    >
      <span className={`relative block size-9 shrink-0 ${mirror ? "col-start-2 row-start-1" : ""}`}>
        {c ? (
          <ChampionIcon
            slug={c.slug}
            version={c.version}
            src={c.image}
            name={c.name}
            note={p.name}
            size={36}
            className="rounded-md"
          />
        ) : (
          <span className="flex size-9 items-center justify-center rounded-md bg-surface-raised text-[10px]">
            {p.champion.slice(0, 3)}
          </span>
        )}
        <span className="absolute -bottom-[3px] left-0 h-0.5 w-full rounded-full bg-surface-raised">
          <span
            className={`block h-full rounded-full ${hp > 0.5 ? "bg-win" : hp > 0.2 ? "bg-warn" : "bg-loss"}`}
            style={{ width: `${hp * 100}%` }}
          />
        </span>
        {/* 等級疊在頭像靠中線的下角上、血條上方，血條才不會被蓋住（使用者 2026-11-07）。比照遊戲內與轉播：白色粗體疊在頭像靠中線的下角、無底色，靠陰影襯出；不攔截頭像的懸停與點擊。 */}
        <span
          className={`pointer-events-none absolute bottom-0.5 z-10 ${mirror ? "left-0 -translate-x-1/4" : "right-0 translate-x-1/4"} text-[11px] leading-none font-bold text-white tabular-nums [text-shadow:0_0_2px_#000,0_1px_2px_#000,0_0_4px_#000]`}
        >
          {p.level}
        </span>
      </span>
      {/* 名字一行、數據一行（對齊表頭）。出裝：寬版獨立一欄、兩行四格放靠中線那側；窄版移到數據下一行、單行排列。 */}
      <span className={`min-w-0 flex-1 ${mirror ? "col-start-1 row-start-1" : ""}`}>
        <span className="block truncate text-sm">{p.name}</span>
        <StatColumns
          mirror={mirror}
          values={{
            kda: `${p.kills}/${p.deaths}/${p.assists}`,
            cs: String(p.cs),
            gold: k(p.gold),
            killParticipation:
              p.killParticipation === null ? null : `${Math.round(p.killParticipation * 100)}%`,
            damageShare: p.damageShare === null ? null : `${Math.round(p.damageShare * 100)}%`,
            conversion: conversion === null ? null : conversion.toFixed(2),
          }}
          isBest={isBest}
        />
      </span>
      {itemVersion && items.length > 0 && (
        <span
          className={`grid shrink-0 grid-cols-7 gap-0.5 @min-[784px]:grid-cols-4 @min-[900px]:grid-cols-7 @min-[1300px]:gap-1 ${
            mirror
              ? "col-start-1 row-start-2 justify-self-end [direction:rtl]"
              : "col-start-2 justify-self-start"
          }`}
        >
          {items.map((id, i) => (
            <ItemIcon key={`${id}-${i}`} id={id} version={itemVersion} size={18} />
          ))}
        </span>
      )}
    </div>
  );
}

/**
 * 剛開局：來源只給得出開頭影格（帶時間的查詢還查不到），雙方金錢都是 0，數字沒有意義。
 */
function warmingUp(view: {
  state: string;
  statsFrozen?: boolean;
  blue: { gold: number } | null;
  red: { gold: number } | null;
}) {
  return (
    view.state === "in_game" &&
    !!view.statsFrozen &&
    !!view.blue &&
    !!view.red &&
    view.blue.gold === 0 &&
    view.red.gold === 0
  );
}

/**
 * 進行中的局，資料時間比現在落後超過 3 分鐘（正常約 1 分鐘延遲）：伺服器連不上、沿用上次的畫面（ADR-043）。
 */
function stale(view: { state: string; frameAt: string | null; statsFrozen?: boolean }) {
  // 來源只給開頭影格（ADR-126）：陣容可信，局內數字不是即時的。
  if (view.statsFrozen) return true;
  return (
    view.state === "in_game" &&
    view.frameAt !== null &&
    Date.now() - Date.parse(view.frameAt) > 3 * 60_000
  );
}

const DRAGON_SOUL_TYPES = new Set<string>(DRAGON_TYPES.filter((t) => t !== "elder"));

const NOTE_LABEL: Record<LiveNote["kind"], string> = {
  gold: "經濟",
  swing: "近 5 分鐘經濟",
  towers: "推塔",
  soul: "龍魂",
  baron: "巴龍",
  lane: "對位",
};

/** 局勢分析的一項：類型圖示＋有利方 Logo＋暗黃數值；中性項目灰色、不放 Logo。 */
function NoteChip({
  note: n,
  blue,
  red,
}: {
  note: LiveNote;
  blue: LiveTeamState;
  red: LiveTeamState;
}) {
  // 舊快取沒有 kind 時退回原本的句子。
  if (!n.kind)
    return <TeamText text={n.text} blue={blue.code} red={red.code} emphasis={n.emphasis} />;
  const team = n.favors === "blue" ? blue : n.favors === "red" ? red : null;
  // 龍魂元素：優先用分析結果；伺服器記憶體裡的舊結果沒有時，由該隊的小龍推算（第 3 條起同元素，遠古龍不算）。
  const dragons = team?.dragons.filter((d) => d !== "elder") ?? [];
  const soulRaw = n.element ?? dragons[3] ?? dragons[2];
  const soul = soulRaw && DRAGON_SOUL_TYPES.has(soulRaw) ? (soulRaw as DragonType) : null;
  const value =
    n.kind === "soul" && n.value === "龍魂" && soul ? `${DRAGON_LABELS[soul]}魂` : n.value;
  const icon =
    n.kind === "gold" ? (
      <GoldStackIcon size={16} />
    ) : n.kind === "swing" ? (
      <TrendingUp size={16} className="text-muted" aria-hidden="true" />
    ) : n.kind === "towers" ? (
      <ObjectiveIcon kind="tower" size={18} />
    ) : n.kind === "soul" ? (
      <ObjectiveIcon kind="dragon" size={18} />
    ) : n.kind === "baron" ? (
      <ObjectiveIcon kind="baron" size={18} />
    ) : (
      <RoleIcon role={ROLE_ICON[n.role ?? ""] ?? n.role ?? ""} size={16} />
    );
  return (
    <Tip label={n.text} mode="float">
      <span className={`inline-flex items-center gap-1.5 ${team ? "" : "text-muted"}`}>
        {icon}
        <span className="sr-only">{NOTE_LABEL[n.kind]}</span>
        {/* 13px：橫寬的隊伍 Logo 會撐滿寬度，16px 看起來比旁邊有留白的圖示大（使用者 2026-11-09）。 */}
        {team && <LiveTeamLogo src={team.image} size={13} />}
        {n.player && <span className="text-foreground/85">{n.player}</span>}
        {/* 數值白色加粗（UI_DESIGN 原則 16：領先數字白色加粗，顏色只留給 Logo 與圖示）。 */}
        {/* 龍魂：數值位置直接放該元素的龍魂圖示（使用者 2026-11-04）；聽牌改用撲克牌圖示（使用者 2026-11-05），
            「再一條龍拿 X 龍魂」在懸停說明裡。 */}
        {n.kind === "soul" && n.value === "聽牌" ? (
          <PlayingCards size={18} aria-hidden="true" className="text-foreground" />
        ) : n.kind === "soul" && soul ? (
          <DragonSoulIcon element={soul} size={soulInRow(18)} className={SOUL_IN_ROW} />
        ) : (
          <span
            className={`tabular-nums ${
              team
                ? // 跟錢有關的數字（經濟、經濟變化、對位經濟差）用金幣色，與路線圖示的暗黃區分。
                  `font-semibold ${n.kind === "gold" || n.kind === "swing" || n.kind === "lane" ? "text-kw-gold" : "text-foreground"}`
                : ""
            }`}
          >
            {value}
          </span>
        )}
      </span>
    </Tip>
  );
}
