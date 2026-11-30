"use client";

import { SearchToggle } from "@/features/common/search-toggle";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowRight,
  ArrowLeftRight,
  Tags,
  Eraser,
  ScreenShare,
  Undo2,
  X,
} from "@/features/common/icons";
import { ScrollArea } from "@/features/common/scroll-area";
import { DraftProgress, StepBadge } from "./step-badge";
import { ChampionHover } from "@/features/catalog/champion-icon";
import { Tip, InfoTip } from "@/features/common/tip";
import { probabilityTone, RoleIcon } from "@/features/common/viz";
import {
  clear,
  nextProSlot,
  parseSlot,
  place,
  sanitizeSlots,
  slotKey,
  SLOT_COUNT,
  slotOf,
  swap,
  swapSides,
  inferFirstSide,
  BP_STORAGE_KEY,
  inferPickRoles,
  isPickReorder,
  unreliablePickSides,
  nextLastPicks,
  lineupFromLive,
  seriesBanByRole,
  type SimMode,
  type SlotKey,
  type Slots,
} from "@/lib/draft/simulator";
import { COUNTDOWN_TEST_DELAY_MS } from "@/lib/live/countdown-glitch";
import { createTimerBarStore } from "@/lib/draft/timer-bar";
import type { BroadcastTurn } from "@/lib/draft/screen-recognition";
import {
  BroadcastBoard,
  BroadcastTimerBar,
  MatchInfo,
  PredictionHits,
  SeriesBan,
  TeamNameInput,
} from "./broadcast-board";
import { DraftAnalysisPanel, type PickTournamentStat } from "./draft-analysis-panel";
import type { DraftAnalysis } from "@/server/services/draft/draft-analysis";
import { ROLES } from "@/lib/draft/next-pick";
import type { LiveGameView } from "@/lib/live/live-game";
import { pct1 } from "@/lib/draft/tournament-stats";
import type { TournamentStats } from "@/server/services/draft/tournament-stats";
import { CompForecastSlot } from "./comp-forecast-panel";
import { compsSideSlotId } from "./comps-slot";
import { NextPickPanel } from "./next-pick-panel";
import { PoolPanel } from "./pool-panel";
import {
  READ_BROADCAST_INFO,
  ScreenDraftReader,
  type RecognizedDraft,
} from "./screen-draft-reader";
import { Missing } from "@/features/common/missing";

export interface SimChampion {
  id: string;
  name: string;
  slug: string;
  image: string;
  /** 直式原畫（轉播樣式的選用卡片）。 */
  loading: string;
  /** 直式原畫的裁切位置，讓臉留在卡片裡。 */
  loadingPosition?: string;
  /** 卡片放大裁切（transform 與 transform-origin），見 championCardZoom。 */
  loadingZoom?: { transform: string; transformOrigin: string };
  /** Wiki 位置：TOP／JUNGLE／MIDDLE／BOTTOM／SUPPORT。 */
  positions: string[];
  /** 今年職業賽數據；今年沒出場也沒被禁時為 null。 */
  stats: {
    presence: number;
    /** 第一輪（前 12 手）被禁、被選的比例；沒有禁選順序資料時為 null。 */
    firstBan: number | null;
    firstPick: number | null;
    picks: number;
    bans: number;
    wins: number;
    /** 樣本不足時為 null，改顯示勝敗場。 */
    winRate: number | null;
  } | null;
}

const STORAGE_KEY = BP_STORAGE_KEY;
/** 直播中的比賽（/api/v1/draft/live-teams）。 */
interface LiveMatch {
  eventId: string;
  league: string;
  gameNumber: number | null;
  bestOf: number | null;
  patch: string | null;
  sidesKnown: boolean;
  blue: { code: string; name: string; linked: boolean; wins: number };
  red: { code: string; name: string; linked: boolean; wins: number };
}
const isDefaultNames = (n: { blue: string; red: string }) =>
  ["", "blue"].includes(n.blue.trim().toLowerCase()) &&
  ["", "red"].includes(n.red.trim().toLowerCase());

/** 切換讀取轉播時舊介面的退場時間（與 CSS bp-exit 一致）。 */
const EXIT_MS = 260;
const POSITIONS = [
  { key: "TOP", role: "top", label: "Top" },
  { key: "JUNGLE", role: "jungle", label: "Jungle" },
  { key: "MIDDLE", role: "mid", label: "Mid" },
  { key: "BOTTOM", role: "bot", label: "Bot" },
  // Wiki 的輔助代碼是 SUPPORT（原本寫 UTILITY，Support 篩選篩不出任何英雄，2026-11-06 修正）。
  { key: "SUPPORT", role: "support", label: "Support" },
] as const;

interface Saved {
  mode: SimMode;
  slots: Slots;
  blueName: string;
  redName: string;
  /** 先手方（先禁、先選），預設藍方。 */
  first: "blue" | "red";
  /** Fearless：系列賽前幾局選過的英雄（本局不可再選）與目前第幾局。 */
  fearless: string[];
  /**
   * Fearless 依隊、依局的紀錄（使用者 2026-11-08：系列賽禁用放到兩側、依路線分）：
   * picks 照格子順序（上、野、中、下、輔）；team 是當局隊名，沒有時（舊存檔、API 推回）為 null。
   */
  fearlessLog: FearlessEntry[];
  game: number;
  /** 雙方選用的位置已由換位確認（格子順序＝上、野、中、下、輔）；未確認時依英雄推測。 */
  confirmed: { blue: boolean; red: boolean };
  /** LIVE：使用者改過隊名或按過 Swap；之後不再跟著直播資料更新。 */
  namesEdited: boolean;
}

interface FearlessEntry {
  team: string | null;
  picks: Array<string | null>;
  /** 位置已確認（手動模式格子順序就是路線）；否則依英雄推算。 */
  rolesKnown: boolean;
}

/** 讀回上次的排列；讀不到（私密瀏覽、資料損毀）就從空白開始。 */
/** 符合選完條件後，連續多久沒有格子亮著才算真的選完（最後一手鎖定前可能短暫符合，ADR-128）。 */
const FINISH_SETTLE_MS = 8000;
/** 選用還沒認滿 10 隻就符合選完條件時多等一下：尾選可能在換位時才認到，最近一手要來得及更新（使用者 2026-11-07）。 */
const FINISH_UNREAD_SETTLE_MS = 45_000;
/** 選完之後最近一手與預測那一列再留多久才退場（使用者 2026-11-07：BP 一結束就退太快，晚 3 分鐘）；預測分數選完就顯示。 */
const FINISH_ROW_HOLD_MS = 180_000;
/** 判定選完後，預測名單再留多久才換成命中率（使用者 2026-11-08：晚 15 秒）。 */
const PREDICTION_HOLD_MS = 15_000;

function readSaved(known: (id: string) => boolean, key = STORAGE_KEY): Saved {
  const empty: Saved = {
    mode: "pro",
    slots: {},
    blueName: "Blue",
    redName: "Red",
    first: "blue",
    fearless: [],
    fearlessLog: [],
    game: 1,
    confirmed: { blue: false, red: false },
    namesEdited: false,
  };
  // 舊版預設隊名是中文（藍方／紅方），存在瀏覽器裡的舊值換成英文（使用者 2026-11-06）；自訂隊名不動。
  const legacy = (name: string, fallback: string) =>
    /^(藍|紅)(方|隊)?$/.test(name.trim()) ? fallback : name;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return empty;
    const v = JSON.parse(raw) as Partial<Saved>;
    return {
      mode: v.mode === "free" ? "free" : "pro",
      slots: sanitizeSlots(v.slots, known),
      blueName:
        typeof v.blueName === "string" ? legacy(v.blueName.slice(0, 20), "Blue") : empty.blueName,
      redName:
        typeof v.redName === "string" ? legacy(v.redName.slice(0, 20), "Red") : empty.redName,
      first: v.first === "red" ? "red" : "blue",
      fearless: Array.isArray(v.fearless)
        ? v.fearless.filter((id) => typeof id === "string" && known(id))
        : [],
      fearlessLog: Array.isArray(v.fearlessLog)
        ? v.fearlessLog
            .filter((e) => e && Array.isArray(e.picks))
            .map((e) => ({
              team: typeof e.team === "string" ? e.team.slice(0, 20) : null,
              picks: e.picks
                .slice(0, SLOT_COUNT)
                .map((id) => (typeof id === "string" && known(id) ? id : null)),
              rolesKnown: e.rolesKnown === true,
            }))
        : [],
      game: typeof v.game === "number" && v.game >= 1 && v.game <= 5 ? Math.floor(v.game) : 1,
      confirmed: { blue: v.confirmed?.blue === true, red: v.confirmed?.red === true },
      namesEdited: v.namesEdited === true,
    };
  } catch {
    return empty;
  }
}

/**
 * BP 模擬（ADR-035）：點英雄填入目前格子（職業賽順序或自選格子），拖曳英雄到格子、
 * 拖曳格子互換；狀態只存在這個瀏覽器（localStorage）。
 */
export interface SimTeam {
  id: string;
  code: string;
  name: string;
  /** 本機快取的隊伍 Logo（轉播模式中間資訊板用）。 */
  logo?: string | null;
}

/**
 * LIVE 頁的 BP 區（使用者 2026-11-06）：比賽開始到有局內資料之間，LIVE 頁下方顯示和 BP 頁轉播模式
 * 一樣的介面；隊伍、局數、比分、版本由直播資料帶入。每局各存一份（不影響 BP 頁），前幾局的選用自動成為 Series Ban。
 */
export interface LiveDraft {
  eventId: string;
  gameNumber: number;
  bestOf: number | null;
  patch: string | null;
  /** 藍紅方取自這一局的即時資料；false＝依賽程順序，可能相反（可按 Swap）。 */
  sidesKnown: boolean;
  /** 賽事 Logo（中間面板用）；沒有同步時為 null。 */
  competitionLogo?: string | null;
  /** 賽事 ID（賽事 Logo 連結用）。 */
  competitionId?: string | null;
  /** 預定開賽時間：倒數結束前第一格不呼吸，否則離比賽還很久就一直閃（使用者 2026-11-06）。 */
  startsAt?: string | null;
  blue: { code: string; name: string; wins: number };
  red: { code: string; name: string; wins: number };
}

/** setTimeout 太長會溢位，分段等。 */
const LONGEST_WAIT_MS = 3_600_000;

/** 預定開賽時間到了沒；沒有時間（手動模式）視為已開始。開發環境網址加 ?cdtest=1 時與倒數特效同步。 */
function useStartReached(at: string | null | undefined): boolean {
  const [target, setTarget] = useState(() => (at ? Date.parse(at) : Number.NaN));
  const [reached, setReached] = useState(() => !(Date.now() < target));
  useEffect(() => {
    if (process.env.NODE_ENV === "production" || !at) return;
    if (!new URLSearchParams(window.location.search).has("cdtest")) return;
    const id = window.setTimeout(() => {
      setTarget(Date.now() + COUNTDOWN_TEST_DELAY_MS);
      setReached(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [at]);
  useEffect(() => {
    if (reached) return;
    let id = 0;
    const check = () => {
      const wait = target - Date.now();
      if (wait <= 0) setReached(true);
      else id = window.setTimeout(check, Math.min(wait, LONGEST_WAIT_MS));
    };
    id = window.setTimeout(check, 0);
    return () => window.clearTimeout(id);
  }, [reached, target]);
  return reached;
}

export const liveKey = (eventId: string, game: number) => `lolas.live-draft.${eventId}.g${game}`;

export function BpSimulator({
  champions,
  teams = [],
  version = null,
  live = null,
}: {
  champions: SimChampion[];
  teams?: SimTeam[];
  /** 比賽版本（`bpPlayedPatch`）：沒有直播版本時顯示。 */
  version?: string | null;
  /** 有值＝LIVE 頁的 BP 區（固定轉播版面、資料由直播帶入）。 */
  live?: LiveDraft | null;
}) {
  // 排列存在 localStorage：伺服器端與第一次 hydration 先顯示載入中，避免兩邊輸出不一致。
  const client = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  if (!client) return <p className="text-sm text-muted">Loading…</p>;
  return <Simulator champions={champions} teams={teams} version={version} live={live} />;
}

/**
 * 隊名（代碼或全名，不分大小寫）對應到資料庫隊伍；對不到時預測只看版本。
 * 預設隊名 Blue／Red 不對應（使用者 2026-11-06 回報：「Red」被當成 RED Canids）。
 */
function teamIdOf(teams: readonly SimTeam[], name: string): string | null {
  const n = name.trim().toLowerCase();
  if (!n || n === "blue" || n === "red") return null;
  return teams.find((t) => t.code.toLowerCase() === n || t.name.toLowerCase() === n)?.id ?? null;
}

/** 隊名對到的隊伍 Logo。 */
function logoOf(teams: readonly SimTeam[], name: string): string | null {
  const id = teamIdOf(teams, name);
  return (id && teams.find((t) => t.id === id)?.logo) || null;
}

/** 直播比賽中這個隊名（依代碼或全名）已贏的局數；對不到為 0。 */
function winsOf(m: { blue: LiveTeamRef; red: LiveTeamRef }, name: string): number {
  const n = name.trim().toLowerCase();
  const side = [m.blue, m.red].find(
    (t) => t.code.toLowerCase() === n || t.name.toLowerCase() === n,
  );
  return side?.wins ?? 0;
}
type LiveTeamRef = { code: string; name: string; wins: number };

/** 目前排列整理成雙方的禁用、選用清單（依格子順序，略過空格）。 */
function draftOf(slots: Slots, first: "blue" | "red"): RecognizedDraft {
  const list = (side: "blue" | "red", type: "ban" | "pick") =>
    Array.from({ length: SLOT_COUNT }, (_, i) => slots[slotKey(side, type, i)]).filter(
      (v): v is string => !!v,
    );
  return {
    blue: { bans: list("blue", "ban"), picks: list("blue", "pick") },
    red: { bans: list("red", "ban"), picks: list("red", "pick") },
    first,
  };
}

function Simulator({
  champions,
  teams,
  version,
  live,
}: {
  champions: SimChampion[];
  teams: SimTeam[];
  version: string | null;
  live: LiveDraft | null;
}) {
  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const started = useStartReached(live?.startsAt);
  const storageKey = live ? liveKey(live.eventId, live.gameNumber) : STORAGE_KEY;
  // 只在瀏覽器端渲染（見 BpSimulator），可直接讀回上次的排列。
  const [saved] = useState(() => {
    const known = (id: string) => byId.has(id);
    const s = readSaved(known, storageKey);
    if (!live) return s;
    // LIVE：Series Ban＝前幾局存下的雙方選用。
    const previous: string[] = [];
    const log: FearlessEntry[] = [];
    for (let g = 1; g < live.gameNumber; g++) {
      const prev = readSaved(known, liveKey(live.eventId, g));
      for (const [k, v] of Object.entries(prev.slots))
        if (k.includes("-pick-") && v) previous.push(v);
      for (const side of ["blue", "red"] as const)
        log.push({
          team: side === "blue" ? prev.blueName : prev.redName,
          picks: Array.from(
            { length: SLOT_COUNT },
            (_, i) => prev.slots[slotKey(side, "pick", i)] ?? null,
          ),
          rolesKnown: prev.confirmed[side],
        });
    }
    return {
      ...s,
      mode: "pro" as SimMode,
      game: live.gameNumber,
      fearless: [...new Set(previous)],
      fearlessLog: log,
    };
  });
  const [mode, setMode] = useState<SimMode>(saved.mode);
  const [first, setFirst] = useState<"blue" | "red">(saved.first);
  const firstManual = useRef(false);
  const firstFromLabel = useRef(false);
  const [clearSignal, setClearSignal] = useState(0);
  const [turn, setTurn] = useState<BroadcastTurn | null>(null);
  const [turnSeen, setTurnSeen] = useState(false);
  // 計時條每張畫面都更新：放在獨立 store，只有讀取條自己重繪。
  const [timerBar] = useState(createTimerBarStore);
  /** 轉播上雙方 5 張選用卡片都有畫面（含認不出來的）；判斷 BP 結束用。 */
  const [picksOccupied, setPicksOccupied] = useState(false);
  /** 剛鎖定、正在顯示資訊卡的英雄（ADR-124）。 */
  const [tournament, setTournament] = useState<TournamentStats | null>(null);
  const [analysis, setAnalysis] = useState<DraftAnalysis | null>(null);
  const [finishSettled, setFinishSettled] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** 已用開賽資料校正的那一局（ADR-126）：之後畫面辨識不再改選用，換位結果也以它為準。 */
  const [lineupGame, setLineupGame] = useState<string | null>(null);
  const [fearless, setFearless] = useState<string[]>(saved.fearless);
  const [fearlessLog, setFearlessLog] = useState<FearlessEntry[]>(saved.fearlessLog);
  const [game, setGame] = useState(saved.game);
  const [slots, setSlots] = useState<Slots>(saved.slots);
  const [history, setHistory] = useState<Slots[]>([]);
  const [storedNames, setNames] = useState({ blue: saved.blueName, red: saved.redName });
  const [namesEdited, setNamesEdited] = useState(saved.namesEdited);
  // LIVE：沒手動改過時隊名一律跟著直播資料（使用者 2026-11-06：存檔留著舊順序，藍紅方標反）。
  const names = live && !namesEdited ? { blue: live.blue.code, red: live.red.code } : storedNames;
  const [confirmed, setConfirmed] = useState(saved.confirmed);
  const [selected, setSelected] = useState<SlotKey | null>(null);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<string | null>(null);
  const [reading, setReading] = useState(!!live);
  // 離開讀轉播就清掉計時條，下次開始不會先閃舊的長度。
  useEffect(() => {
    if (!reading) timerBar.clear();
  }, [reading, timerBar]);
  /** LIVE：讀取面板按 X 時重設（重新掛載），BP 區本身不關閉。 */
  const [readerKey, setReaderKey] = useState(0);
  // 讀取轉播 ⇄ 手動排列（使用者 2026-11-06）：讀轉播時 BP 由畫面辨識自動填入，手動用的英雄池、編輯工具、
  // Pro／Free 先退場（bp-exit），再換成轉播樣式的格子＋即時預測進場（bp-enter）；關閉時倒過來。
  const [leaving, setLeaving] = useState(false);
  const [switched, setSwitched] = useState(false);
  const [liveMatches, setLiveMatches] = useState<LiveMatch[]>([]);
  /** 目前套用的直播比賽（中間資訊板的比分、BO、版本）。 */
  const [pickedMatch, setApplied] = useState<LiveMatch | null>(null);
  const applied: LiveMatch | null = live
    ? {
        eventId: live.eventId,
        league: "",
        gameNumber: live.gameNumber,
        bestOf: live.bestOf,
        patch: live.patch,
        sidesKnown: live.sidesKnown,
        blue: { ...live.blue, linked: true },
        red: { ...live.red, linked: true },
      }
    : pickedMatch;
  function applyLive(m: LiveMatch) {
    setApplied(m);
    setNames({ blue: m.blue.code, red: m.red.code });
  }
  /**
   * 轉播模式自動帶入隊名（使用者 2026-11-06）：查直播中的比賽；只有一場且隊名還是預設值時直接填入，
   * 不覆蓋自己輸入的隊名。多場時由轉播格子上方的 LIVE 按鈕選擇。
   */
  function loadLive() {
    fetch("/api/v1/draft/live-teams")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { data: LiveMatch[] }) => {
        setLiveMatches(j.data);
        if (j.data.length === 1) {
          const m = j.data[0];
          setApplied(m);
          setNames((cur) => (isDefaultNames(cur) ? { blue: m.blue.code, red: m.red.code } : cur));
        }
      })
      .catch(() => setLiveMatches([]));
  }
  function toggleReading() {
    if (leaving) return;
    const on = !reading;
    setLeaving(true);
    window.setTimeout(() => {
      setReading(on);
      if (on) {
        setMode("pro");
        setSelected(null);
        setQuery("");
        loadLive();
      }
      setLeaving(false);
      setSwitched(true);
    }, EXIT_MS);
  }
  /** 會隨模式切換出現／消失的區塊：退場中淡出下沉；切換過後新出現的進場（第一次載入不播）。 */
  const motion = leaving ? "bp-exit" : switched ? "bp-enter" : "";

  useEffect(() => {
    try {
      const data: Saved = {
        mode,
        slots,
        blueName: names.blue,
        redName: names.red,
        first,
        fearless,
        fearlessLog,
        game,
        confirmed,
        namesEdited,
      };
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch {
      // 無法儲存時仍可使用，只是重新整理後不保留。
    }
  }, [
    storageKey,
    mode,
    slots,
    names.blue,
    names.red,
    first,
    fearless,
    fearlessLog,
    game,
    confirmed,
    namesEdited,
  ]);

  const next = mode === "pro" ? nextProSlot(slots, first) : null;
  const blueLogo = logoOf(teams, names.blue);
  const redLogo = logoOf(teams, names.red);
  const sideTeams =
    blueLogo && redLogo
      ? { a: { code: names.blue, logo: blueLogo }, b: { code: names.red, logo: redLogo } }
      : null;
  // 選用格的位置：換位確認後照格子順序，之前依英雄推測（BP 結束前英雄依選的順序排）。
  const picksOf = (side: "blue" | "red") =>
    Array.from({ length: SLOT_COUNT }, (_, i) => slots[slotKey(side, "pick", i)]);
  const positionsOf = (id: string) => byId.get(id)?.positions ?? [];
  const rolesOf = {
    blue: confirmed.blue ? [...ROLES] : inferPickRoles(picksOf("blue"), positionsOf),
    red: confirmed.red ? [...ROLES] : inferPickRoles(picksOf("red"), positionsOf),
  };
  // 下方分析（Lanes、對位表）的位置跟上方顯示一致（使用者 2026-11-12：手動 BP 拖移位置後下方對位沒有跟著變）：
  // 某方選滿 5 格時，選用依畫面顯示的位置排成 上野中下輔 並標為位置已知，伺服器就不再自己推測。
  // 手動面板的位置圖示固定照格子順序（POSITIONS），拖到第 1 格就是上路；轉播看板則顯示 rolesOf 推測的位置。
  // 未選滿時格子是依選角先後填入、還不代表位置，伺服器仍自行推測（它只在 5 隻都確定時接受指定位置）。
  const analysisDraft = (() => {
    const base = draftOf(slots, first);
    const ordered = (side: "blue" | "red") => {
      const picks = picksOf(side);
      if (!picks.every(Boolean)) return base[side].picks;
      if (!live) return picks as string[];
      return ROLES.map((r) => picks[rolesOf[side].indexOf(r)]!).filter(Boolean);
    };
    return {
      ...base,
      blue: { ...base.blue, picks: ordered("blue") },
      red: { ...base.red, picks: ordered("red") },
    };
  })();
  const analysisRolesKnown = {
    blue: confirmed.blue || picksOf("blue").every(Boolean),
    red: confirmed.red || picksOf("red").every(Boolean),
  };
  // 猜中數要用選角先後（使用者 2026-11-15：BP 結束沒有跳預測分數，ADR-472）：上面選滿後依位置重排並標 rolesKnown，
  // 伺服器就不算猜中數。雙方都還沒真正換位確認時，格子仍是選角先後，另外送這份順序給伺服器算。
  const analysisPickOrder =
    !confirmed.blue && !confirmed.red
      ? { blue: draftOf(slots, first).blue.picks, red: draftOf(slots, first).red.picks }
      : null;
  // 讀轉播時黃光照轉播走（ADR-118）：亮起的格子，或輪到那方下一個空格；沒看過計時條才依數量推算。
  const broadcastTarget = (() => {
    if (!reading || !turnSeen || !turn) return null;
    if (turn.pick !== null) return slotKey(turn.side, "pick", turn.pick);
    const count = (side: "blue" | "red", type: "ban" | "pick") =>
      Array.from({ length: SLOT_COUNT }, (_, i) => slots[slotKey(side, type, i)]).filter(Boolean)
        .length;
    const bans = count("blue", "ban") + count("red", "ban");
    const picks = count("blue", "pick") + count("red", "pick");
    const banPhase = bans < 6 || (picks >= 6 && bans < 10);
    const type = banPhase && count(turn.side, "ban") < SLOT_COUNT ? "ban" : "pick";
    const free = Array.from({ length: SLOT_COUNT }, (_, i) => slotKey(turn.side, type, i)).find(
      (k) => !slots[k],
    );
    return free ?? null;
  })();
  const target = selected ?? (reading && turnSeen ? broadcastTarget : (next?.key ?? null));
  // 呼吸的格子：開賽前（倒數結束前）不閃，除非使用者自己點選了格子。
  const glowing = started || selected ? target : null;

  function commit(nextSlots: Slots) {
    setHistory((h) => [...h.slice(-49), slots]);
    setSlots(nextSlots);
  }

  /** 上一次套用的辨識結果：只有辨識結果改變的格子才更新。 */
  const lastRecognized = useRef<RecognizedDraft | null>(null);

  /**
   * 套用畫面辨識結果（可復原）。只更新「這次辨識和上次不同、而且認得出英雄」的格子，
   * 使用者手動清掉或改過的格子不會被同一個辨識結果反覆蓋回去（使用者 2026-11-05 回報）。
   */
  const liveEventId = reading ? (applied?.eventId ?? null) : null;
  const lineupConfirmed = !!liveEventId && lineupGame?.startsWith(`${liveEventId}:`) === true;
  function applyRecognized(d: RecognizedDraft) {
    const prev = lastRecognized.current;
    lastRecognized.current = d;
    setPicksOccupied(
      (["blue", "red"] as const).every((s) => d.pickSlots?.[s]?.every((v) => v !== null) === true),
    );
    // 雙方選用卡片都確定是空的，棋盤上卻有選用：是上一局或上次留下的（BP 中途才開始讀也是），整個換掉。
    const staleBoard =
      !lineupConfirmed &&
      (["blue", "red"] as const).every(
        (s) => d.pickSlots?.[s]?.every((v) => v === null) === true,
      ) &&
      Object.keys(slots).some((k) => k.includes("-pick-") && slots[k as SlotKey]);
    if (staleBoard) {
      firstManual.current = false;
      firstFromLabel.current = false;
    }
    // 先手：手動 > 畫面上的 1ST PICK > 依雙方數量推算。換下一局（畫面清空）才恢復自動。
    const blank = d.blue.bans.length + d.red.bans.length + d.blue.picks.length + d.red.picks.length;
    if (blank === 0) {
      firstManual.current = false;
      firstFromLabel.current = false;
    }
    if (!firstManual.current && !firstFromLabel.current) {
      const inferred = inferFirstSide({
        blue: { bans: d.blue.bans.length, picks: d.blue.picks.length },
        red: { bans: d.red.bans.length, picks: d.red.picks.length },
      });
      if (inferred) setFirst(inferred);
    }
    let out: Slots = staleBoard ? {} : slots;
    const knownBans = staleBoard ? null : prev;
    // 換位動畫中同一隻英雄被認到好幾格：那一隊這一張的選用格不採用（ADR-297，尾選維克特被洗掉）。
    const unreliable = new Set([
      ...unreliablePickSides({ blue: d.blue.picks, red: d.red.picks }),
      ...(d.pickSlots ? unreliablePickSides(d.pickSlots) : []),
    ]);
    // BP 結束後的換位（使用者 2026-11-06）：同一組英雄只換順序＝換到選手的格子，新順序就是真正的位置。
    const reordered = { blue: false, red: false };
    for (const s of ["blue", "red"] as const) {
      const current = Array.from({ length: SLOT_COUNT }, (_, i) => slots[slotKey(s, "pick", i)]);
      if (lineupConfirmed || unreliable.has(s) || !isPickReorder(current, d[s].picks)) continue;
      d[s].picks.forEach((id, i) => (out = { ...out, [slotKey(s, "pick", i)]: id }));
      reordered[s] = true;
    }
    if (reordered.blue || reordered.red)
      setConfirmed((c) => ({ blue: c.blue || reordered.blue, red: c.red || reordered.red }));
    // LIVE：20 格都填滿＝BP 結束，留住最後畫面，只接受換位（使用者 2026-11-06）。
    const frozen = live && Object.values(slots).filter(Boolean).length >= 20;
    if (!frozen)
      for (const s of ["blue", "red"] as const) {
        d[s].bans.forEach((id, i) => {
          if (id && byId.has(id) && id !== knownBans?.[s].bans[i])
            out = place(out, slotKey(s, "ban", i), id);
        });
        if (reordered[s] || lineupConfirmed || unreliable.has(s)) continue;
        // 選用依實際格子填，認不出來的格子留空，不把後面的往前擠（ADR-115）。
        const at = d.pickSlots?.[s];
        if (!at) continue;
        at.forEach((id, i) => {
          const key = slotKey(s, "pick", i);
          if (id && byId.has(id)) {
            if (out[key] !== id) out = place(out, key, id);
          } else if (id === null && out[key]) {
            // 畫面上確定是空格卻有英雄：選用前滑過的英雄留下的，清掉。
            out = clear(out, key);
          }
        });
      }
    if (out !== slots) {
      commit(out);
    }
  }

  // BP 結束：20 格都有英雄；或最多兩格認不出來，但畫面上選用卡片都有內容（轉播切到別的畫面時後者可能短暫成立，
  // 所以要求已經填了 18 格）。最後一手可能還沒鎖定就符合條件（使用者 2026-11-07），所以要連續一段時間沒有選用格亮著才算；
  // 只看亮著的選用格，不看計時條：選完後的換位階段計時條還在跑（ADR-129）。算完就留著，亮光閃一下不會讓預測跑回來。
  // 官方陣容已確認時不用等（ADR-128）。
  const filledCount = Object.values(slots).filter(Boolean).length;
  const filledRef = useRef(filledCount);
  useEffect(() => {
    filledRef.current = filledCount;
    if (filledCount >= 20) timerBar.clear();
  }, [filledCount, timerBar]);
  const pickLists = {
    blue: draftOf(slots, first).blue.picks,
    red: draftOf(slots, first).red.picks,
  };
  const [lastPicks, setLastPicks] = useState(() => nextLastPicks(null, pickLists));
  const updatedLastPicks = nextLastPicks(lastPicks, pickLists);
  if (updatedLastPicks !== lastPicks) setLastPicks(updatedLastPicks);
  const settleMs =
    pickLists.blue.length + pickLists.red.length >= 10 ? FINISH_SETTLE_MS : FINISH_UNREAD_SETTLE_MS;
  const finishCandidate =
    reading &&
    !lineupConfirmed &&
    turn?.pick == null &&
    (filledCount >= 20 || (filledCount >= 18 && picksOccupied));
  if (finishSettled && (!reading || filledCount < 18)) setFinishSettled(false);
  useEffect(() => {
    if (!finishCandidate) return;
    const id = window.setTimeout(() => setFinishSettled(true), settleMs);
    return () => window.clearTimeout(id);
  }, [finishCandidate, settleMs]);
  const draftFinished = reading && (lineupConfirmed || finishSettled);
  const [rowLeft, setRowLeft] = useState(false);
  if (rowLeft && !draftFinished) setRowLeft(false);
  useEffect(() => {
    if (!draftFinished) return;
    const id = window.setTimeout(() => setRowLeft(true), FINISH_ROW_HOLD_MS);
    return () => window.clearTimeout(id);
  }, [draftFinished]);
  const [predictionLeft, setPredictionLeft] = useState(false);
  // 換上命中率後就固定住：官方陣容狀態每 15 秒查一次，會在確認與未確認之間跳，跟著跳會讓預測名單一直回來、
  // 命中率永遠等不到（使用者 2026-11-08）。開新的一局（格子清空）才重置。
  if (predictionLeft && !draftFinished && filledCount < 18) setPredictionLeft(false);
  useEffect(() => {
    if (!draftFinished) return;
    // 官方陣容已確認＝已經開打，BP 區很快就退場，等 15 秒會看不到命中率（使用者 2026-11-08）。
    const id = window.setTimeout(
      () => setPredictionLeft(true),
      lineupConfirmed ? 0 : PREDICTION_HOLD_MS,
    );
    return () => window.clearTimeout(id);
  }, [draftFinished, lineupConfirmed]);
  // 選完才顯示系統自評（ADR-138）：這局的預測準不準，不是誰會贏。
  const finalHits = draftFinished || predictionLeft ? (analysis?.hits ?? null) : null;
  // 自動存畫面的場次（ADR-138）：直播用賽事與局數；手動貼的畫面用當天日期與隊名。
  const [captureDay] = useState(() => new Date().toISOString().slice(0, 10));
  const captureKey = live
    ? `${live.eventId}-g${game}`
    : `bp-${captureDay}-${names.blue}-${names.red}-g${game}`;
  // 選完後把結果和自評存進同一個場次，之後才比得出模型有沒有進步。讀轉播才存，只能在本機，失敗不影響畫面。
  const captureSummary =
    sharing && finalHits
      ? JSON.stringify({
          game,
          names,
          first,
          slots,
          hits: finalHits,
          lineupConfirmed,
          model: analysis?.model ?? null,
        })
      : null;
  useEffect(() => {
    if (!captureSummary) return;
    const body = new FormData();
    body.set("session", captureKey);
    body.set("summary", captureSummary);
    void fetch("/api/v1/draft/captures", { method: "POST", body }).catch(() => {});
  }, [captureKey, captureSummary]);
  // 這段賽事的英雄數據先載好，最近一手直接顯示（AGENTS 第 11 條）；取不到時沿用上一筆，再沒有就不顯示。
  const statTeams = [teamIdOf(teams, names.blue), teamIdOf(teams, names.red)]
    .filter((v): v is string => !!v)
    .sort()
    .join(",");
  useEffect(() => {
    if (!reading || !statTeams) return;
    const ctrl = new AbortController();
    const query = statTeams
      .split(",")
      .map((t) => `team=${encodeURIComponent(t)}`)
      .join("&");
    fetch(`/api/v1/draft/tournament-stats?${query}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { data: TournamentStats | null }) => setTournament(j.data))
      .catch(() => {});
    return () => ctrl.abort();
  }, [reading, statTeams]);
  const tournamentStatOf = (id: string): PickTournamentStat | undefined => {
    if (!tournament || tournament.games === 0) return undefined;
    const c = tournament.champions[id] ?? { wins: 0, losses: 0, presence: 0 };
    const { games, competition } = tournament;
    return {
      fearlessPb: pct1(c.presence, games),
      pick: pct1(c.wins + c.losses, games),
      wins: c.wins,
      losses: c.losses,
      ratio: c.presence / games,
      note: `${competition.name} ${competition.to.slice(0, 4)}，已匯入 ${games} 局。Fearless PB：被選、被禁或被 Fearless 鎖定 ${c.presence} 局；Pick：選用 ${c.wins + c.losses} 局`,
    };
  };
  // 開賽後自動校正（ADR-126）：來源開賽才有陣容，BP 期間只回空，所以輪詢很便宜（伺服器也有快取）。
  useEffect(() => {
    if (!liveEventId || lineupConfirmed) return;
    let alive = true;
    const check = () =>
      fetch(`/api/v1/live/${liveEventId}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j: { data: LiveGameView }) => {
          const v = j.data;
          // 只用進行中的局：上一局的結果不能蓋掉正在 BP 的這一局。
          if (!alive || (v.state !== "in_game" && v.state !== "paused")) return;
          const lineup = lineupFromLive(
            v.players,
            (slug) => champions.find((c) => c.slug.toLowerCase() === slug.toLowerCase())?.id,
          );
          if (!lineup) return;
          setSlots((cur) => {
            const out: Slots = { ...cur };
            for (const side of ["blue", "red"] as const)
              lineup[side].forEach((id, i) => (out[slotKey(side, "pick", i)] = id));
            return out;
          });
          setConfirmed({ blue: true, red: true });
          if (v.blue && v.red) {
            setNames({ blue: v.blue.code, red: v.red.code });
            setNamesEdited(true);
          }
          setLineupGame(`${liveEventId}:${v.gameNumber}`);
        })
        .catch(() => {});
    void check();
    const timer = window.setInterval(() => void check(), 15_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [liveEventId, lineupConfirmed, champions]);
  // 看重播：沒有直播資料，用已讀到的英雄比對資料庫，認出是哪一局再帶入 Series Ban（使用者 2026-11-07）。
  const replayTeams = [teamIdOf(teams, names.blue), teamIdOf(teams, names.red)];
  const replaySeen = Object.values(slots)
    .filter((v): v is string => !!v)
    .sort()
    .join(",");
  const replayKey =
    reading && !live && !applied && replayTeams[0] && replayTeams[1]
      ? JSON.stringify({ teams: replayTeams, seen: replaySeen.split(",") })
      : null;
  useEffect(() => {
    if (!replayKey) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      fetch("/api/v1/draft/series-ban", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: replayKey,
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j: { data: { game: number; fearless: string[] } | null }) => {
          // 認不出來就維持原樣：可能是資料庫還沒有這場，或還分不出來。
          if (!j.data) return;
          setFearless(j.data.fearless);
          // 來源沒有隊名：每 5 隻一隊一局，依藍、紅交替推算放哪一側。
          setFearlessLog(
            Array.from({ length: Math.ceil(j.data.fearless.length / SLOT_COUNT) }, (_, i) => ({
              team: null,
              picks: j.data!.fearless.slice(i * SLOT_COUNT, (i + 1) * SLOT_COUNT),
              rolesKnown: false,
            })),
          );
          setGame(j.data.game);
        })
        .catch(() => {});
    }, 300);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [replayKey]);
  const locked = new Set(fearless);
  // Series Ban 存成一維清單，依序每 5 隻是一隊一局（位置未確認，由 seriesBanByRole 推算）。
  const fearlessTeams = Array.from({ length: Math.ceil(fearless.length / SLOT_COUNT) }, (_, i) => ({
    picks: fearless.slice(i * SLOT_COUNT, (i + 1) * SLOT_COUNT),
  }));
  /**
   * 兩側的 Series Ban：隊名對得到目前兩側之一的紀錄跟著隊伍走（換邊也正確）；
   * 沒有隊名或對不到的，依紀錄順序藍、紅交替推算。
   */
  const seriesBanOfSide = (s: "blue" | "red") => {
    const norm = (n: string) => n.trim().toLowerCase();
    const current = [norm(names.blue), norm(names.red)];
    // 舊存檔只有扁平清單：每 5 隻一組，位置推算。
    const log: FearlessEntry[] = fearlessLog.length
      ? fearlessLog
      : Array.from({ length: Math.ceil(fearless.length / SLOT_COUNT) }, (_, i) => ({
          team: null,
          picks: fearless.slice(i * SLOT_COUNT, (i + 1) * SLOT_COUNT),
          rolesKnown: false,
        }));
    const entries = log.filter((e, i) =>
      e.team !== null && current.includes(norm(e.team))
        ? norm(e.team) === norm(names[s])
        : i % 2 === (s === "blue" ? 0 : 1),
    );
    return seriesBanByRole(entries, (id) => byId.get(id)?.positions ?? []);
  };
  /** 目前要填的是選用格時，Fearless 已用的英雄不能選（禁用不受限）。 */
  const targetIsPick = target !== null && parseSlot(target).type === "pick";

  function pick(championId: string) {
    if (!target) return;
    if (targetIsPick && locked.has(championId)) return;
    commit(place(slots, target, championId));
    setSelected(null);
    setQuery("");
  }

  const used = new Set(Object.values(slots));
  const q = query.trim().toLowerCase();
  const list = champions.filter(
    (c) =>
      (!q || c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q)) &&
      (!position || c.positions.includes(position)),
  );

  // 步驟標示（StepBadge）：陣營色隊名＋BAN／PICK，手數在旁邊的進度條；自由排列與完成時另外顯示（使用者 2026-11-06 美化）。
  const stepView = (() => {
    if (selected) {
      const s = parseSlot(selected);
      return (
        <span className="inline-flex items-baseline gap-2">
          <span className="text-[0.625rem] tracking-[0.18em] text-muted uppercase">Selected</span>
          <StepBadge
            step={mode === "free" ? s.index + 1 : undefined}
            side={s.side}
            sideName={s.side === "blue" ? names.blue : names.red}
            type={s.type}
          />
        </span>
      );
    }
    if (mode === "free") return <span className="text-muted">點選一格，再點英雄</span>;
    if (!next)
      return (
        <span className="text-xs font-semibold tracking-[0.18em] text-win uppercase">
          BP Complete
        </span>
      );
    const s = parseSlot(next.key);
    return (
      <StepBadge
        side={s.side}
        sideName={s.side === "blue" ? names.blue : names.red}
        type={s.type}
      />
    );
  })();

  const slotProps = (key: SlotKey) => ({
    slotKey: key,
    champion: slots[key] ? byId.get(slots[key]!) : undefined,
    active: key === target,
    onSelect: () => setSelected((cur) => (cur === key ? null : key)),
    onClear: () => commit(clear(slots, key)),
    onDrop: (data: string) => {
      if (data.startsWith("slot:")) commit(swap(slots, data.slice(5) as SlotKey, key));
      else if (data.startsWith("champ:") && byId.has(data.slice(6)))
        commit(place(slots, key, data.slice(6)));
      setSelected(null);
    },
  });

  const side = (s: "blue" | "red") => (
    <section aria-label={s === "blue" ? "藍方" : "紅方"} className="min-w-0 space-y-3">
      <div className={`flex ${s === "red" ? "justify-end" : ""}`}>
        <TeamNameInput
          side={s}
          value={names[s]}
          onChange={(name) => setNames((n) => ({ ...n, [s]: name }))}
        />
      </div>
      <div className={`flex gap-1 ${s === "red" ? "justify-end" : ""}`}>
        {Array.from({ length: SLOT_COUNT }, (_, i) => (
          <SlotView key={i} {...slotProps(slotKey(s, "ban", i))} variant="ban" />
        ))}
      </div>
      <div className="space-y-1">
        {Array.from({ length: SLOT_COUNT }, (_, i) => (
          <SlotView
            key={i}
            {...slotProps(slotKey(s, "pick", i))}
            variant="pick"
            mirror={s === "red"}
            role={POSITIONS[i].role}
          />
        ))}
      </div>
      <SideSeriesBan side={s} groups={seriesBanOfSide(s)} byId={byId} game={game} />
      {/* 手動模式：這一隊的陣容預測放在隊伍面板下方（使用者 2026-11-10，ADR-296：中欄已經很長）。 */}
      {mode === "pro" && <div id={compsSideSlotId(s)} className="empty:hidden" />}
    </section>
  );

  const turnProgress = (
    <>
      <span aria-live="polite">{stepView}</span>
      {mode === "pro" && (
        <DraftProgress slots={slots} first={first} current={target} pulse={glowing !== null} />
      )}
    </>
  );

  return (
    <div className="space-y-4">
      <div data-exit="down" className="flex flex-wrap items-center gap-3">
        {/* 讀轉播時這裡只放標題，輪到誰的進度移到讀取列的 Bans 上面（使用者 2026-11-07）。 */}
        {reading ? (
          <p className="bp-heading min-w-0 flex-1">
            {/* 真的在讀才寫 Reading：這裡就是讀取狀態，右邊只留圖示（使用者 2026-11-07）。 */}
            <span className="bp-label">{sharing ? "Reading" : "Broadcast"}</span>
            <span className="section-sub">讀取轉播</span>
            <InfoTip label={READ_BROADCAST_INFO} />
            {/* 正在讀轉播一定是在看 BP：離開賽還久也收起 LIVE 頁左欄（globals.css 的 .live-shell）。 */}
            {sharing && <span data-bp-stage hidden />}
          </p>
        ) : (
          <p className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            {turnProgress}
            {/* 操作說明用三角驚嘆號圖示，懸停才出現（UI_DESIGN 原則 19），不另起一行。 */}
            <InfoTip label="點英雄填入發光的格子；點格子可指定要填哪一格；拖曳英雄到格子，或拖曳格子互換位置。排列只存在這個瀏覽器。" />
          </p>
        )}
        {/* 工具列依用途分組，組間細直線（使用者 2026-11-06：圖示太像、順序不順）：
            設定（Pro／Free、先手）｜輸入（讀轉播畫面）｜編輯（復原、對調、清空）｜系列賽（下一局）。
            圖示按鈕懸停時名稱從右側展開（expand，名稱用簡寫：Read＝讀轉播、Swap＝藍紅對調）；文字按鈕本身已有名稱，維持浮出說明「點了會怎樣」（使用者 2026-11-06）。 */}
        <div className="flex items-center gap-1 text-muted">
          {!reading && (
            <span className={`flex ${motion}`}>
              <Tip
                mode="float"
                align="right"
                label={
                  mode === "pro"
                    ? "Pro：職業賽 20 步順序（點擊切換為自由排列）"
                    : "Free：自由排列（點擊切換為職業賽順序）"
                }
              >
                <button
                  type="button"
                  onClick={() => {
                    setMode((m) => (m === "pro" ? "free" : "pro"));
                    setSelected(null);
                  }}
                  className="rounded-full px-2 py-1 text-xs font-semibold tracking-wide hover:text-foreground"
                  aria-label="切換模式"
                >
                  {mode === "pro" ? "Pro" : "Free"}
                </button>
              </Tip>
            </span>
          )}
          {mode === "pro" && (
            <Tip
              mode="float"
              align="right"
              label={`先手（先禁、先選）：${first === "blue" ? names.blue : names.red}。2026 年起先後選與藍紅方分開決定，紅方也可能先手。讀轉播時會自動判斷；點這裡手動切換先手，隊伍位置不變（要對調藍紅方用 Swap）`}
            >
              <button
                type="button"
                onClick={() => {
                  firstManual.current = true;
                  setFirst((f) => (f === "blue" ? "red" : "blue"));
                  setSelected(null);
                }}
                className={`rounded-full px-2 py-1 text-xs font-semibold hover:brightness-125 ${first === "blue" ? "text-blue-side" : "text-red-side"}`}
                aria-label="切換先手方"
              >
                1st
              </button>
            </Tip>
          )}
          {/* LIVE 頁一直在讀轉播，不需要開關。 */}
          {!live && (
            <>
              <span aria-hidden="true" className="mx-1 h-4 v-rule" />
              <Tip label="Read">
                <button
                  type="button"
                  aria-pressed={reading}
                  onClick={toggleReading}
                  className={`p-1.5 hover:text-foreground ${reading ? "glow-on text-foreground" : ""}`}
                  aria-label="讀取轉播畫面的 BP"
                >
                  <ScreenShare size={16} />
                </button>
              </Tip>
            </>
          )}
          {/* 編輯：手動模式與 LIVE 都有（辨識錯誤時修正）；BP 頁轉播模式保留 Swap（藍紅方可能相反）與 Clear。 */}
          <span className="flex items-center gap-1">
            <span aria-hidden="true" className="mx-1 h-4 v-rule" />
            {(!reading || live) && (
              <Tip label="Undo">
                <button
                  type="button"
                  disabled={history.length === 0}
                  onClick={() => {
                    setSlots(history.at(-1)!);
                    setHistory((h) => h.slice(0, -1));
                  }}
                  className="p-1.5 hover:text-foreground disabled:opacity-30"
                  aria-label="復原"
                >
                  <Undo2 size={16} />
                </button>
              </Tip>
            )}
            <Tip label="Swap sides">
              <button
                type="button"
                onClick={() => {
                  // LIVE：格子依畫面位置辨識（左邊就是藍方），錯的只會是隊名，只換隊名。
                  if (live) {
                    setNames({ blue: names.red, red: names.blue });
                    setNamesEdited(true);
                    return;
                  }
                  commit(swapSides(slots));
                  setNames((n) => ({ blue: n.red, red: n.blue }));
                  setConfirmed((c) => ({ blue: c.red, red: c.blue }));
                }}
                className="p-1.5 hover:text-foreground"
                aria-label="藍紅對調"
              >
                {/* 上藍下紅的對調箭頭，和復原、清空一眼分得開。 */}
                <ArrowLeftRight
                  size={16}
                  className="[&>path:nth-child(-n+2)]:text-blue-side [&>path:nth-child(n+3)]:text-red-side"
                />
              </button>
            </Tip>
            {/* Swap 是連英雄一起換邊；這顆只換隊伍（隊名、Logo、比分），格子不動。圖示用隊伍，和箭頭分得開。 */}
            <Tip label="Swap teams">
              <button
                type="button"
                onClick={() => {
                  setNames({ blue: names.red, red: names.blue });
                  setNamesEdited(true);
                }}
                className="p-1.5 hover:text-foreground"
                aria-label="只對調隊名，英雄不動"
              >
                <Tags size={16} />
              </button>
            </Tip>
            {/* 清除一律保留（使用者 2026-11-07：讀轉播時沒有這顆，關閉後英雄清不掉）。 */}
            <Tip label="Clear">
              <button
                type="button"
                disabled={used.size === 0}
                onClick={() => {
                  commit({});
                  setSelected(null);
                  setConfirmed({ blue: false, red: false });
                  setLineupGame(null);
                  // 重新判斷先手；還在讀轉播時，讀取面板也從頭比對，畫面上有的英雄會重新填回。
                  firstManual.current = false;
                  firstFromLabel.current = false;
                  lastRecognized.current = null;
                  if (!reading) setFirst("blue");
                  setClearSignal((v) => v + 1);
                  setTurn(null);
                  setTurnSeen(false);
                  timerBar.clear();
                }}
                className="p-1.5 hover:text-loss disabled:opacity-30"
                aria-label="清空"
              >
                <Eraser size={16} />
              </button>
            </Tip>
          </span>
          {/* 局數由直播決定，LIVE 不需要下一局按鈕。 */}
          {!live && (
            <>
              <span aria-hidden="true" className="mx-1 h-4 v-rule" />
              <Tip
                mode="float"
                align="right"
                label={`Next Game：進入第 ${game + 1} 局。Fearless：本局雙方選用的英雄列為已用；之後不能再選`}
              >
                <button
                  type="button"
                  disabled={!Object.keys(slots).some((k) => k.includes("-pick-")) || game >= 5}
                  onClick={() => {
                    // 照路線順序記下雙方各 5 隻與隊名（兩側的 Series Ban 依此分配）。
                    const sidePicks = (s: "blue" | "red") =>
                      Array.from(
                        { length: SLOT_COUNT },
                        (_, i) => slots[slotKey(s, "pick", i)] ?? null,
                      );
                    const picks = [...sidePicks("blue"), ...sidePicks("red")].filter(
                      (v): v is string => !!v,
                    );
                    setFearless((f) => [...new Set([...f, ...picks])]);
                    setFearlessLog((l) => [
                      ...l,
                      ...(["blue", "red"] as const).map((s) => ({
                        team: names[s],
                        picks: sidePicks(s),
                        rolesKnown: true,
                      })),
                    ]);
                    setGame((g) => g + 1);
                    commit({});
                    setConfirmed({ blue: false, red: false });
                    setLineupGame(null);
                    setSelected(null);
                  }}
                  className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold tabular-nums hover:text-foreground disabled:opacity-30"
                  aria-label="下一局"
                >
                  G{game}
                  <ArrowRight size={12} aria-hidden="true" />G{Math.min(game + 1, 5)}
                </button>
              </Tip>
              {/* 重設系列賽：原本在上方 Fearless 列，那一列移到兩側後放這裡（使用者 2026-11-08）。 */}
              {fearless.length > 0 && (
                <Tip mode="float" align="right" label="重設系列賽（清空已用英雄，回到第 1 局）">
                  <button
                    type="button"
                    onClick={() => {
                      setFearless([]);
                      setFearlessLog([]);
                      setGame(1);
                    }}
                    className="rounded-full p-1 hover:text-foreground"
                    aria-label="重設系列賽"
                  >
                    <X size={14} />
                  </button>
                </Tip>
              )}
            </>
          )}
        </div>
      </div>

      {reading && (
        <div data-exit="down">
          <ScreenDraftReader
            key={readerKey}
            champions={champions}
            onActiveChange={setSharing}
            captureKey={captureKey}
            turnProgress={turnProgress}
            boardProgress={{
              bans: [draftOf(slots, first).blue.bans.length, draftOf(slots, first).red.bans.length],
              picks: [pickLists.blue.length, pickLists.red.length],
              splashOnly: false,
            }}
            onDraft={applyRecognized}
            resetSignal={clearSignal}
            onTurn={(t) => {
              setTurn(t);
              if (t) setTurnSeen(true);
            }}
            onTimer={(reading) =>
              // 20 格都選完後只顯示換位階段的條（使用者 2026-11-09：選完後那條時間條也要呈現）；
              // 能分辨換位條之前（ADR-251）它會被當成藍方的條卡住，所以原本選完就清掉。其他讀值當成讀不到，照結束動畫收掉。
              timerBar.push(filledRef.current >= 20 && reading?.side !== "swap" ? null : reading)
            }
            onFirstPick={(side) => {
              firstFromLabel.current = true;
              if (!firstManual.current) setFirst(side);
            }}
            sideTeams={sideTeams}
            onLeftTeam={(code) => {
              // 自動判斷只在沒手動改過時生效；格子依畫面位置，只換隊名。
              if (namesEdited || code === names.blue) return;
              setNames({ blue: names.red, red: names.blue });
              setNamesEdited(true);
            }}
            // LIVE：X 只重設讀取面板（停止分享），BP 區不關閉。
            onClose={live ? () => setReaderKey((k) => k + 1) : toggleReading}
          />
        </div>
      )}
      {reading ? (
        // 讀取面板、BP 格子、預測三塊等距（各 32px，使用者 2026-11-06：太貼）；外層 space-y-4 再加 pt-4。
        <div className={`space-y-8 pt-4 ${motion}`}>
          {!live && liveMatches.length > 0 && (
            <LiveMatches matches={liveMatches} onApply={applyLive} />
          )}
          <BroadcastBoard
            slots={slots}
            byId={byId}
            names={names}
            // LIVE 頁的隊伍由賽程自動帶入，不需要改隊名（使用者 2026-11-08）。
            readOnly={!!live}
            onRename={(sd, name) => {
              setNames({ ...names, [sd]: name });
              setNamesEdited(true);
            }}
            active={glowing}
            timer={<BroadcastTimerBar store={timerBar} />}
            roles={rolesOf}
            confirmed={confirmed}
            center={
              <MatchInfo
                game={game}
                bestOf={applied?.bestOf ?? null}
                wins={
                  applied
                    ? {
                        blue: winsOf(applied, names.blue),
                        red: winsOf(applied, names.red),
                      }
                    : null
                }
                first={first}
                names={names}
                logos={{ blue: logoOf(teams, names.blue), red: logoOf(teams, names.red) }}
                patch={applied?.patch ?? version}
                competitionLogo={live?.competitionLogo ?? null}
                competitionId={live?.competitionId ?? null}
                teamIds={{ blue: teamIdOf(teams, names.blue), red: teamIdOf(teams, names.red) }}
                newTab
                lineupConfirmed={lineupConfirmed}
                acting={target ? parseSlot(target).side : null}
              />
            }
            top={<SeriesBan teams={fearlessTeams} byId={byId} />}
          />
          <div data-exit="down">
            <DraftAnalysisPanel
              draft={analysisDraft}
              teams={{ blue: teamIdOf(teams, names.blue), red: teamIdOf(teams, names.red) }}
              names={names}
              byId={byId}
              rolesKnown={analysisRolesKnown}
              pickOrder={analysisPickOrder}
              lastPicks={lastPicks.last}
              unavailable={fearless}
              log={live?.eventId ? { eventId: live.eventId, game } : null}
              tournamentStat={tournamentStatOf}
              onAnalysis={setAnalysis}
              // 雙方英雄池：只在轉播模式顯示（手動模式資訊太多會亂）；放在即時對位和完整對位表之間。
              below={
                <>
                  <CompForecastSlot
                    ended={rowLeft}
                    draft={draftOf(slots, first)}
                    teams={{ blue: teamIdOf(teams, names.blue), red: teamIdOf(teams, names.red) }}
                    names={names}
                    byId={byId}
                    unavailable={fearless}
                  />
                  <PoolPanel
                    teams={{ blue: teamIdOf(teams, names.blue), red: teamIdOf(teams, names.red) }}
                    names={names}
                    byId={byId}
                    used={
                      new Set([
                        ...Object.values(slots).filter((v): v is string => !!v),
                        ...fearless,
                      ])
                    }
                    onPick={pick}
                  />
                </>
              }
              // 預測和最近一手同一排，接在格子正下方（使用者 2026-11-07）：BP 中視線最先要看的。
              finished={rowLeft}
              score={
                finalHits &&
                predictionLeft && <PredictionHits hits={finalHits} names={names} byId={byId} />
              }
              prediction={
                <NextPickPanel
                  layout="strip"
                  bigHints={!live}
                  draft={draftOf(slots, first)}
                  teams={{ blue: teamIdOf(teams, names.blue), red: teamIdOf(teams, names.red) }}
                  names={names}
                  byId={byId}
                  unavailable={fearless}
                />
              }
            />
          </div>
        </div>
      ) : (
        <div className={`grid gap-4 lg:grid-cols-[16rem_1fr_16rem] ${motion}`}>
          {side("blue")}
          <div className="min-w-0 space-y-3">
            <section aria-label="英雄" className="min-w-0 rounded-xl bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2">
                {/* 位置篩選：圓角膠囊按鈕，名稱在按鈕內懸停展開（整個範圍都可點）；最前面是「全部」。 */}
                <div role="group" aria-label="位置篩選" className="flex items-center gap-0.5">
                  {[{ key: null, label: "All", role: null }, ...POSITIONS].map((p) => {
                    const on = position === p.key;
                    return (
                      <button
                        key={p.key ?? "all"}
                        type="button"
                        aria-pressed={on}
                        aria-label={p.label}
                        onClick={() => setPosition(p.key === null || on ? null : p.key)}
                        className={`inline-flex h-8 items-center rounded-full px-2 text-xs transition-colors focus-visible:outline-none ${on ? "glow-on text-foreground" : "text-muted hover-glow hover:text-foreground"}`}
                      >
                        {p.role ? (
                          <RoleIcon role={p.role} size={16} />
                        ) : (
                          <RoleIcon role="all" size={16} />
                        )}
                        <span aria-hidden="true" className="tip-label">
                          <span>{p.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {/* 搜尋一律在篩選列最右側（UI_DESIGN 原則 26）；Enter 直接選第一位。 */}
                <span className="ml-auto">
                  <SearchToggle
                    value={query}
                    onChange={setQuery}
                    label="搜尋英雄"
                    placeholder="Search champions"
                    width="w-32"
                    onEnter={() => {
                      if (list.length > 0 && !used.has(list[0].id)) pick(list[0].id);
                    }}
                  />
                </span>
              </div>
              {/* 捲動時一列一列對齊、上下漸隱（UI_DESIGN 原則 23）。 */}
              <ScrollArea
                as="ul"
                className="mt-3 grid max-h-[32rem] grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-1.5"
              >
                {list.map((c) => {
                  const taken = used.has(c.id);
                  const blocked = !taken && targetIsPick && locked.has(c.id);
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) => e.dataTransfer.setData("text/plain", `champ:${c.id}`)}
                        onClick={() => !taken && pick(c.id)}
                        disabled={(!target && !taken) || blocked}
                        aria-label={`${c.name}${taken ? `（已在 ${slotOf(slots, c.id)}）` : blocked ? "（Fearless 已用）" : ""}`}
                        className={`flex w-full flex-col items-center gap-0.5 rounded p-0.5 text-[11px] ${taken ? "opacity-30" : blocked ? "opacity-20 grayscale" : "hover-glow"}`}
                        // 已選的英雄仍要能拖曳，不設 disabled，所以這裡自己給禁止游標（使用者 2026-11-06）。
                        style={taken ? { cursor: "var(--cursor-blocked), not-allowed" } : undefined}
                      >
                        {/* 英雄池頭像密集、常掃過：停 0.5 秒才出現，免得蓋住旁邊的英雄（使用者 2026-11-06）。 */}
                        <ChampionHover src={c.image} delay={500}>
                          {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
                          <img
                            src={c.image}
                            alt=""
                            width={48}
                            height={48}
                            className="size-12 rounded"
                          />
                        </ChampionHover>
                        <span className="w-full truncate text-center">{c.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ScrollArea>
            </section>
            {/* 預測放在英雄池下方一排（使用者 2026-11-07）：點候選和點英雄池是同一個動作，放一起。
              不再換邊時重新掛載（使用者 2026-11-09：快速連續選角會先清空再出現，看起來卡一下）；
              新預測到之前上一方的名單會變淡、已選的那格原位淡出，不會被誤認成這一方的預測。 */}
            {mode === "pro" && next && (
              <NextPickPanel
                limit={20}
                draft={draftOf(slots, first)}
                teams={{ blue: teamIdOf(teams, names.blue), red: teamIdOf(teams, names.red) }}
                names={names}
                byId={byId}
                unavailable={fearless}
                onPick={pick}
              />
            )}
            {mode === "pro" && (
              <CompForecastSlot
                draft={draftOf(slots, first)}
                teams={{ blue: teamIdOf(teams, names.blue), red: teamIdOf(teams, names.red) }}
                names={names}
                byId={byId}
                unavailable={fearless}
              />
            )}
          </div>
          {side("red")}
        </div>
      )}
      {/* 手動模式資訊已經很多，選完 10 手才顯示分析（使用者 2026-11-06：選完馬上算）。 */}
      {!reading &&
        mode === "pro" &&
        picksOf("blue").filter(Boolean).length === SLOT_COUNT &&
        picksOf("red").filter(Boolean).length === SLOT_COUNT && (
          <div data-exit="down">
            {/* 位置照手動面板的格子順序（原本寫死 rolesKnown false，伺服器自行推測位置，
                拖移換位後下方對位不會變，使用者 2026-11-12）。 */}
            <DraftAnalysisPanel
              draft={analysisDraft}
              teams={{ blue: teamIdOf(teams, names.blue), red: teamIdOf(teams, names.red) }}
              names={names}
              byId={byId}
              rolesKnown={analysisRolesKnown}
              pickOrder={analysisPickOrder}
              unavailable={fearless}
            />
          </div>
        )}
      {/* 隊名輸入時可選資料庫隊伍代碼；對到隊伍後預測會用該隊名單與禁用習慣。 */}
      <datalist id="bp-teams">
        {teams.map((t) => (
          <option key={t.id} value={t.code}>
            {t.name}
          </option>
        ))}
      </datalist>
    </div>
  );
}

function SlotView({
  slotKey: key,
  champion,
  active,
  variant,
  mirror = false,
  role,
  onSelect,
  onClear,
  onDrop,
}: {
  slotKey: SlotKey;
  champion: SimChampion | undefined;
  active: boolean;
  variant: "ban" | "pick";
  mirror?: boolean;
  role?: string;
  onSelect: () => void;
  onClear: () => void;
  onDrop: (data: string) => void;
}) {
  const [over, setOver] = useState(false);
  const { side, index } = parseSlot(key);
  const label = `${side === "blue" ? "藍方" : "紅方"}${variant === "ban" ? "禁用" : "選用"} ${index + 1}`;
  const dnd = {
    draggable: !!champion,
    onDragStart: (e: React.DragEvent) => e.dataTransfer.setData("text/plain", `slot:${key}`),
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(false);
      onDrop(e.dataTransfer.getData("text/plain"));
    },
  };
  // 等待選角的光用隊伍色（使用者 2026-11-07）。
  const ring =
    active || over
      ? `glow-slot ${side === "red" ? "[--glow-color:var(--red-side)]" : "[--glow-color:var(--blue-side)]"}`
      : "";
  if (variant === "ban") {
    return (
      <div className="group relative">
        <button
          type="button"
          {...dnd}
          onClick={onSelect}
          aria-label={`${label}${champion ? `：${champion.name}` : ""}`}
          className={`relative block size-10 overflow-hidden rounded bg-surface ${ring}`}
        >
          {champion && (
            <>
              <ChampionHover src={champion.image}>
                {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
                <img
                  src={champion.image}
                  alt=""
                  width={40}
                  height={40}
                  className="bp-banned size-10"
                />
              </ChampionHover>
              <span aria-hidden="true" className="bp-ban-slash" />
            </>
          )}
        </button>
        {champion && <ClearButton onClear={onClear} label={label} />}
      </div>
    );
  }
  return (
    <div className="group relative">
      <button
        type="button"
        {...dnd}
        onClick={onSelect}
        aria-label={`${label}${champion ? `：${champion.name}` : ""}`}
        className={`flex h-14 w-full items-center gap-2 rounded-lg bg-surface px-2 ${mirror ? "flex-row-reverse text-right" : ""} ${ring}`}
      >
        {/* 路線圖示固定在最外側，頭像在它旁邊；名稱不佔位，空間留給數據（使用者 2026-11-06）。 */}
        {role && (
          // 空格的圖示調暗（和轉播模式同為 60%），填入英雄才全亮，一眼分出哪幾路已選（使用者 2026-11-06）。
          <span
            className={`bp-role-white w-4 shrink-0 justify-center ${champion ? "" : "opacity-60"}`}
          >
            <RoleIcon role={role} size={16} />
          </span>
        )}
        {champion && (
          <>
            <ChampionHover src={champion.image}>
              {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
              <img
                src={champion.image}
                alt=""
                width={40}
                height={40}
                className="size-10 rounded bg-surface-raised"
              />
            </ChampionHover>
            <SlotStats stats={champion.stats} mirror={mirror} />
          </>
        )}
      </button>
      {champion && <ClearButton onClear={onClear} label={label} mirror={mirror} />}
    </div>
  );
}

/**
 * 選角列的今年職業賽數據：BP%、FB%、FP%（第一輪被禁、被選）、WR 上紅綠、場數；樣本不足時 WR 改顯示勝敗場
 *（AI_ANALYSIS §2.4）。BP% 下方不畫比例條。紅方列與藍方左右鏡像，欄位順序反過來（使用者 2026-11-08）。
 */
function SlotStats({ stats, mirror = false }: { stats: SimChampion["stats"]; mirror?: boolean }) {
  const cell = (label: string, value: React.ReactNode) => (
    <span key={label} className="flex min-w-0 flex-col items-center gap-1">
      <span className="text-[10px] leading-none text-muted">{label}</span>
      <span className="text-xs leading-none tabular-nums">{value}</span>
    </span>
  );
  if (!stats) {
    return (
      <span className="min-w-0 flex-1 text-center text-xs text-muted">
        <span aria-hidden="true">–</span>
        <span className="sr-only">今年沒有職業賽數據</span>
      </span>
    );
  }
  const losses = stats.picks - stats.wins;
  const rate = (v: number | null) => (v === null ? <Missing /> : `${Math.round(v * 100)}%`);
  const cells = [
    cell("BP%", `${Math.round(stats.presence * 100)}%`),
    cell("FB%", rate(stats.firstBan)),
    cell("FP%", rate(stats.firstPick)),
    cell(
      "WR",
      stats.winRate !== null ? (
        <span className={probabilityTone(stats.winRate)}>{Math.round(stats.winRate * 100)}%</span>
      ) : (
        <span className="text-muted">{`${stats.wins}-${losses}`}</span>
      ),
    ),
    cell("G", <span className="text-muted">{stats.picks}</span>),
  ];
  return (
    // 固定置中：紅方按鈕是 text-right，不指定的話數據會貼近頭像，和藍方間距不同（使用者 2026-11-08）。
    <span className="min-w-0 flex-1 text-center">
      <Tip
        mode="float"
        label={`今年職業賽：選用 ${stats.picks}、禁用 ${stats.bans}；${stats.wins} 勝 ${losses} 敗。BP%＝Fearless 出場（被選、被禁或被同系列前面的局鎖定）；FB%／FP%＝第一輪（前 6 禁＋前 6 選）被禁／被選的比例`}
      >
        <span className="grid w-full grid-cols-5 gap-1">{mirror ? cells.reverse() : cells}</span>
      </Tip>
    </span>
  );
}

function ClearButton({
  onClear,
  label,
  mirror = false,
}: {
  onClear: () => void;
  label: string;
  mirror?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={`清除${label}`}
      className={`absolute -top-1 ${mirror ? "-left-1" : "-right-1"} hidden rounded-full bg-background p-0.5 text-muted group-focus-within:block group-hover:block hover:text-loss`}
    >
      <X size={10} />
    </button>
  );
}

/** 轉播模式上方：直播中的比賽，點一下套用雙方隊名（下一局換邊後可再點一次）。 */
function LiveMatches({
  matches,
  onApply,
}: {
  matches: LiveMatch[];
  onApply: (m: LiveMatch) => void;
}) {
  return (
    <div className="bp-enter flex flex-wrap items-center gap-2 text-xs">
      <span className="flex items-center gap-1.5 font-semibold tracking-[0.18em] text-loss uppercase">
        <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-loss" />
        Live
      </span>
      {matches.map((m) => (
        <Tip
          key={m.eventId}
          mode="float"
          label={`套用隊名：藍方 ${m.blue.name}、紅方 ${m.red.name}${m.gameNumber ? `（第 ${m.gameNumber} 局）` : ""}。${m.sidesKnown ? "藍紅方取自這一局的即時資料。" : "這一局還沒有即時資料，藍紅方依賽程順序，可能相反；相反時按 Swap 對調。"}${m.blue.linked && m.red.linked ? "" : "有隊伍對不到資料庫，預測與英雄池只會用版本資料。"}`}
        >
          <button
            type="button"
            onClick={() => onApply(m)}
            className="flex items-center gap-1.5 rounded-full px-2 py-1 font-semibold hover-glow"
          >
            <span className="text-blue-side">{m.blue.code}</span>
            <span className="text-muted">vs</span>
            <span className="text-red-side">{m.red.code}</span>
            {!m.sidesKnown && <span className="text-[10px] font-normal text-muted">sides?</span>}
          </button>
        </Tip>
      ))}
    </div>
  );
}

/**
 * 手動模式兩側選用格下方的 Series Ban（使用者 2026-11-08）：這一隊前幾局用過的英雄，依路線一排一排列，
 * 路線圖示放外側（和選用格同側）。Fearless 本局雙方都不能再選；沒有內容就不顯示。
 */
function SideSeriesBan({
  side,
  groups,
  byId,
  game,
}: {
  side: "blue" | "red";
  groups: ReturnType<typeof seriesBanByRole>;
  byId: ReadonlyMap<string, SimChampion>;
  game: number;
}) {
  if (groups.every((g) => g.ids.length === 0)) return null;
  const mirror = side === "red";
  return (
    <section aria-label="Series Ban" className="space-y-3 pt-4">
      {/* 比照其他 BP 標題加往外淡出的細線，紅方鏡像（使用者 2026-11-10）。 */}
      <p className={`bp-heading text-muted ${mirror ? "bp-heading-end" : ""}`}>
        <span className="bp-label">Series Ban</span>
        <InfoTip
          label={`Fearless（第 ${game} 局）：系列賽前幾局選過的英雄，本局雙方都不能再選，預測也會排除。依隊名分到兩側，路線依當局位置。`}
        />
      </p>
      <ul className="space-y-2">
        {groups.map((g) => (
          <li
            key={g.role}
            className={`flex items-center gap-3 ${mirror ? "flex-row-reverse" : ""}`}
          >
            <span
              aria-hidden="true"
              // 路線圖示降低飽和度（使用者 2026-11-08）：這區是參考資訊，不和選用格的圖示搶顏色。
              className={`flex w-6 shrink-0 justify-center saturate-[.35] ${g.ids.length ? "opacity-80" : "opacity-20"}`}
            >
              <RoleIcon role={g.role} size={18} />
            </span>
            <span className={`flex flex-wrap gap-2 ${mirror ? "flex-row-reverse" : ""}`}>
              {g.ids.map((id) => {
                const c = byId.get(id);
                if (!c) return null;
                return (
                  <ChampionHover key={id} src={c.image}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
                    <img
                      src={c.image}
                      alt={c.name}
                      width={36}
                      height={36}
                      className="size-9 rounded-sm opacity-70 grayscale transition-[filter,opacity] duration-200 hover:opacity-100 hover:grayscale-0"
                    />
                  </ChampionHover>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
