"use client";

import { useEffect, useRef, useState } from "react";
import {
  createTimerLock,
  lockedPickCount,
  maxPickIndex,
  nextTimerLock,
  valueAtLock,
} from "@/lib/draft/timer-lock";
import {
  Download,
  Minimize2,
  Maximize2,
  Pause,
  Save,
  Play,
  SquareDashed,
  X,
} from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { CLOSED_DRAFT_GATE, nextDraftGate } from "@/lib/draft/draft-gate";
import broadcastReferences from "@/lib/draft/broadcast-references.json";
import broadcastBanReferences from "@/lib/draft/broadcast-ban-references.json";
import {
  decodeBroadcastReferences,
  withBroadcastReferences,
  type BroadcastReferenceFile,
} from "@/lib/draft/broadcast-references";
import {
  centerLogoRegions,
  compactSlots,
  concatPacked,
  guardSlot,
  detectLeftTeam,
  logoShape,
  type LogoShape,
  pickSampleRect,
  pickSampleSpec,
  matchSlot,
  banReference,
  SAMPLE_SPECS,
  signature,
  splashReferences,
  matchPacked,
  type PackedReferences,
  detectBroadcastTurn,
  readTimerBar,
  blockedPicks,
  isDarkCard,
  overlayLost,
  detectFirstPickLabel,
  type BroadcastTurn,
  type TimerBarReading,
  stabilize,
  stabilizeTentative,
  canReuseMatch,
  cropForMatch,
  type Match,
  STABLE_FRAMES,
  swapAssign,
  THRESHOLDS,
  stripSlots,
  type Pixels,
  type Rect,
  type Reference,
  type SideSlots,
  type SlotKind,
} from "@/lib/draft/screen-recognition";
import type { MatchJob, MatchWorkerRequest, MatchWorkerResponse } from "./match-worker";

/** 讀轉播的說明，放在工具列的標題旁（使用者 2026-11-07：讀取列只留圖示）。 */
export const READ_BROADCAST_INFO =
  "分享轉播分頁，或把截圖拖到讀取列。畫面只在這個瀏覽器處理，不會上傳。禁用格用英雄頭像比對；選用格用全部造型的頭像比對（本機需先執行 npm run sync:skins；沒有時只認得預設造型），認不出的格子留空，請手動補，開賽後即時資料也會補上；同一格連續 3 次（約 1.5 秒）相同才採用；看得到計時條時，換邊的瞬間就確認上一手（禁用、選用都是）。比對在背景執行緒進行，不會讓畫面卡頓。選用階段滑鼠停留的英雄也可能先被讀到，選定後會自動更正；認不出的格子可以手動補。轉播版面換了就按框選重來。資料模式：手動。";

export interface ReaderChampion {
  id: string;
  slug: string;
  name: string;
  /** Data Dragon 方形頭像（禁用格參考圖）。 */
  image: string;
}

export interface RecognizedDraft {
  blue: { bans: string[]; picks: string[] };
  red: { bans: string[]; picks: string[] };
  /** 先手方；辨識不出來，由 BP 頁的設定帶入。 */
  first?: "blue" | "red";
  /**
   * 選用格的實際位置（ADR-115）：英雄 ID、null＝確定是空格、undefined＝有東西但認不出來。
   * 認不出來的格子不能壓縮掉，否則後面的英雄會往前擠到別人的格子。
   */
  pickSlots?: Record<"blue" | "red", Array<string | null | undefined>>;
}

type StripKey = `${"blue" | "red"}-${SlotKind}`;
const STRIPS: ReadonlyArray<{ key: StripKey; label: string }> = [
  { key: "blue-ban", label: "Blue bans" },
  { key: "red-ban", label: "Red bans" },
  { key: "blue-pick", label: "Blue picks" },
  { key: "red-pick", label: "Red picks" },
];
/** 框選位置（相對整個畫面的比例）存在這個瀏覽器；同一個轉播版面只要框一次。 */
const STORAGE_KEY = "lolas.bp-screen.v1";
/** 每 0.5 秒取一張畫面（ADR-070：BP 速度優先）；同一格連續 3 次相同才採用，約 1.5 秒確認。 */
const TICK_MS = 500;
/** 自動存畫面（ADR-138）：結果改變時兩張至少隔多久；一直認不確定時多久存一張。 */
const CAPTURE_CHANGE_MS = 3000;
const CAPTURE_UNSURE_MS = 20_000;
/** 診斷（暫時，使用者 2026-11-15：科加斯晚約 20 秒才採用）：認得出卻還沒採用的選用格，每秒存一張。找到原因後移除。 */
const CAPTURE_DIAG_MS = 1000;
const AUTO_SAVE_KEY = "lolas.bp-auto-save.v1";
/** 已有選用時，選用格全暗多久才算新的一局（5 秒）。 */
const NEW_DRAFT_TICKS = 10;
/** 輪到誰：換人要連續 2 張相同；看不到計時條要連續 6 張（約 3 秒）才算。 */
const TURN_STABLE_TICKS = 2;
/** 辨識用畫面的最大寬度（轉播影片本身是 1080p）。 */
const FRAME_MAX_WIDTH = 1920;
const TURN_CLEAR_TICKS = 6;
/** 預覽畫布寬度（只用來顯示與框選；辨識讀原始畫面）。框選時放大顯示，解析度跟著提高。 */
const PREVIEW_WIDTH = 1024;
/** 選用格的參考圖：Data Dragon 預設造型原畫（轉播選用格是原畫放大裁切）。 */
const splashArt = (slug: string) => `/ddragon/cdn/img/champion/splash/${slug}_0.jpg`;

type Strips = Partial<Record<StripKey, Rect>>;

function readStrips(): Strips {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Strips;
    return typeof v === "object" && v ? v : {};
  } catch {
    return {};
  }
}

/**
 * 載入參考圖並算特徵；載入失敗的英雄略過（Data Dragon 有 CORS，canvas 可讀像素）。
 * 選用格要知道轉播格子的寬高比（`pickAspect`）才能切原畫視窗。
 */
async function loadReferences(
  champions: readonly ReaderChampion[],
  kind: SlotKind,
  pickAspect = 0.55,
): Promise<Reference[]> {
  const [w, h] = kind === "ban" ? [60, 60] : [240, 142];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const one = (c: ReaderChampion) =>
    new Promise<Reference[]>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        ctx.drawImage(img, 0, 0, w, h);
        const px = ctx.getImageData(0, 0, w, h);
        resolve(
          kind === "ban"
            ? [{ championId: c.id, values: banReference(px) }]
            : splashReferences(px, c.id, pickAspect),
        );
      };
      img.onerror = () => resolve([]);
      img.src = kind === "ban" ? c.image : splashArt(c.slug);
    });
  const out: Reference[] = [];
  // 一次 12 張，避免同時開上百個請求。
  for (let i = 0; i < champions.length; i += 12) {
    const batch = await Promise.all(champions.slice(i, i + 12).map(one));
    for (const r of batch) out.push(...r);
  }
  return out;
}

/**
 * 選用格參考（ADR-068、070）：向本機 API 取預先算好的 int8 比對資料（某個比例第一次約 2 秒，之後約 0.04 秒），
 * 再配上 tiles.json 的英雄 ID。本機沒有同步頭像時回傳 null，改用預設造型原畫比對。
 */
async function loadSkinReferences(aspect: number): Promise<PackedReferences | null> {
  try {
    const [indexRes, refsRes] = await Promise.all([
      fetch("/media/skins/tiles.json"),
      fetch(`/api/v1/draft/skin-refs?aspect=${aspect.toFixed(4)}`),
    ]);
    if (!indexRes.ok || !refsRes.ok) return null;
    const index = (await indexRes.json()) as {
      skins: Array<{ championId: string; skinId: number }>;
    };
    const perTile = Number(refsRes.headers.get("X-Per-Tile"));
    const dims = Number(refsRes.headers.get("X-Dims"));
    const data = new Int8Array(await refsRes.arrayBuffer());
    if (!perTile || !dims || data.length !== index.skins.length * perTile * dims) return null;
    // BP 選用格只顯示預設原畫（ADR-115）：只留預設造型的列，其他 2,000 多款不比對，也少了碰巧相近的干擾。
    // 造型 ID＝英雄 key × 1000＋造型編號，編號 0 是預設造型。
    // 離線重播比較用（ADR-258）：localStorage 設 lolas.bp-all-skins=1 時比對全部造型。
    let allSkins = false;
    try {
      allSkins = localStorage.getItem("lolas.bp-all-skins") === "1";
    } catch {
      allSkins = false;
    }
    const kept = index.skins
      .map((s, t) => ({ s, t }))
      .filter(({ s }) => allSkins || s.skinId % 1000 === 0);
    const defaults = new Int8Array(kept.length * perTile * dims);
    const championIds: string[] = [];
    kept.forEach(({ s, t }, row) => {
      defaults.set(
        data.subarray(t * perTile * dims, (t + 1) * perTile * dims),
        row * perTile * dims,
      );
      for (let k = 0; k < perTile; k++) championIds.push(s.championId);
    });
    // 置中版原畫照轉播卡片裁切的參考（ADR-260）：臉部特寫的卡片（維克特）造型頭像對不上，用它補上；取不到就略過。
    const centered = await loadCenteredReferences(aspect, dims);
    const base: PackedReferences = { championIds, dims, data: defaults };
    // 官方頭像對不上的英雄（例如 Naafiri）靠轉播畫面學到的參考補上（ADR-119）。
    return withBroadcastReferences(
      centered ? concatPacked([base, centered]) : base,
      broadcastReferences as BroadcastReferenceFile,
    );
  } catch {
    return null;
  }
}

/** 置中版原畫的選用格參考（ADR-260）；本機沒有、格式不符或取不到時回傳 null。 */
async function loadCenteredReferences(
  aspect: number,
  dims: number,
): Promise<PackedReferences | null> {
  try {
    const res = await fetch(`/api/v1/draft/centered-refs?aspect=${aspect.toFixed(4)}`);
    if (!res.ok || Number(res.headers.get("X-Dims")) !== dims) return null;
    const runs = JSON.parse(res.headers.get("X-Runs") ?? "[]") as Array<[string, number]>;
    const data = new Int8Array(await res.arrayBuffer());
    const championIds = runs.flatMap(([id, count]) => Array<string>(count).fill(id));
    if (championIds.length * dims !== data.length) return null;
    return { championIds, dims, data };
  } catch {
    return null;
  }
}

const emptySlots = (): SideSlots => ({
  blue: { ban: Array(5).fill(null), pick: Array(5).fill(null) },
  red: { ban: Array(5).fill(null), pick: Array(5).fill(null) },
});

/** 讀到幾手：藍紅各 5 格小燈，亮的顏色就是哪一方；螢幕閱讀器仍讀完整文字（使用者 2026-11-07）。 */
export interface ReadProgressValue {
  bans: readonly [number, number];
  picks: readonly [number, number];
  splashOnly: boolean;
}

function ReadProgress({ bans, picks, splashOnly }: ReadProgressValue) {
  const total = (pair: readonly [number, number]) => pair[0] + pair[1];
  const group = (label: string, [blue, red]: readonly [number, number]) => (
    <span className="flex items-center gap-2">
      <span className="text-[0.625rem] tracking-[0.14em] text-muted uppercase">{label}</span>
      <span className="hidden items-center gap-1.5 sm:flex">
        {[
          { side: "bg-blue-side", on: blue },
          { side: "bg-red-side", on: red },
        ].map(({ side, on }) => (
          <span key={side} className="flex gap-0.5">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className={`h-1 w-1.5 rounded-[1px] transition-colors duration-500 ${i < on ? side : "bg-foreground/15"}`}
              />
            ))}
          </span>
        ))}
      </span>
      <span className="tabular-nums">
        <span className={blue + red > 0 ? "font-semibold text-foreground" : "text-muted"}>
          {blue + red}
        </span>
        <span className="text-muted">/10</span>
      </span>
    </span>
  );
  return (
    <>
      <span className="sr-only">
        Bans {total(bans)}/10 · Picks {total(picks)}/10
      </span>
      <span aria-hidden="true" className="flex items-center gap-3">
        {group("Bans", bans)}
        <span className="h-3 v-rule" />
        {group("Picks", picks)}
        {splashOnly && <span className="text-muted">Default skins only (npm run sync:skins)</span>}
      </span>
    </>
  );
}

/**
 * 轉播畫面 BP 辨識：分享直播分頁 → 第一次在預覽上框出雙方禁用、選用列（各 5 格）→ 每 0.5 秒比對一次，
 * 同一格連續 3 次相同才採用，結果交給 BP 模擬（onDraft）。畫面只在這個瀏覽器處理，不上傳。
 */
export function ScreenDraftReader({
  captureKey = null,
  onActiveChange,
  boardProgress,
  turnProgress,
  champions,
  onDraft,
  onFirstPick,
  onTurn,
  onTimer,
  resetSignal = 0,
  onClose,
  sideTeams = null,
  onLeftTeam,
}: {
  /** 自動存畫面的場次；null 不存（ADR-138）。 */
  captureKey?: string | null;
  /** 有沒有畫面可讀（分享中或拖進截圖）：上層標題依此切換。 */
  onActiveChange?: (active: boolean) => void;
  /** 看板目前的數量：還沒分享、還沒讀到時顯示。 */
  boardProgress: ReadProgressValue;
  /** 輪到誰的進度：排在 Bans、Picks 上面。 */
  turnProgress?: React.ReactNode;
  champions: readonly ReaderChampion[];
  onDraft: (draft: RecognizedDraft) => void;
  /** 轉播中央面板讀到的先手方（ADR-114）。 */
  onFirstPick?: (side: "blue" | "red") => void;
  /** 轉播現在輪到誰（ADR-118）；看不到計時條時為 null。 */
  onTurn?: (turn: BroadcastTurn | null) => void;
  /** 轉播計時條的長度，每張畫面都回報；讀不到時為 null。 */
  onTimer?: (reading: TimerBarReading | null) => void;
  /** 數字變動時清掉所有比對紀錄，從頭讀（BP 清除時）。 */
  resetSignal?: number;
  onClose: () => void;
  /** 雙方隊名與 Logo：比對中央面板的 Logo 判斷左邊（藍方）是誰；缺 Logo 時為 null。 */
  sideTeams?: { a: { code: string; logo: string }; b: { code: string; logo: string } } | null;
  onLeftTeam?: (code: string) => void;
}) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  /** 拖進來的截圖：沒有直播時用來框選或測試辨識。 */
  const [still, setStill] = useState<HTMLImageElement | null>(null);
  const [strips, setStrips] = useState<Strips>(readStrips);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState<ReadProgressValue | null>(null);
  const [overlayMissing, setOverlayMissing] = useState(false);
  // BP 開始前不寫入看板（ADR-151）。
  const draftGate = useRef(CLOSED_DRAFT_GATE);
  const timerSeen = useRef(false);
  const timerReading = useRef<TimerBarReading | null>(null);
  /** 診斷（暫時，使用者 2026-11-15）：最後一輪選用格的判斷過程，存畫面時一起寫入。找到原因後移除。 */
  const diag = useRef<Record<string, unknown> | null>(null);
  const timerLock = useRef(createTimerLock());
  /** 已經定案過的選用格：之後照一般規則，不再等計時條。 */
  const lockedSlots = useRef(new Set<string>());
  const [waitingDraft, setWaitingDraft] = useState(false);
  /** 禁用格可能框偏了：選用格已經穩定有英雄，禁用格卻沒滿（使用者 2026-11-08）。這一局停用禁用數量的限制。 */
  const [banStripSuspect, setBanStripSuspect] = useState(false);
  const banGateOff = useRef(false);
  const lostFrames = useRef(0);
  const [refsReady, setRefsReady] = useState({ ban: 0, pick: 0 });
  const [error, setError] = useState<string | null>(null);
  /** 按下開始分享後、畫面載入前（選擇視窗開著）：圖示維持黃色。 */
  const [starting, setStarting] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLCanvasElement | null>(null);
  const refs = useRef<Record<SlotKind, Reference[]>>({ ban: [], pick: [] });
  const history = useRef(new Map<string, Array<string | null>>());
  const stable = useRef<SideSlots>(emptySlots());
  const lastSent = useRef("");
  const darkRun = useRef(0);
  const blankRuns = useRef(new Map<string, number>());
  const drag = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const names = useRef(new Map(champions.map((c) => [c.id, c.name])));

  const drawing = STRIPS.find((s) => !strips[s.key])?.key ?? null;
  /**
   * 框好之後預覽收成小縮圖（使用者 2026-11-06：分享時只佔左邊、空間利用率差）；框選中一律放大，
   * 點縮圖可展開、Collapse 收回。
   */
  const [expanded, setExpanded] = useState(false);
  /** 計時器內呼叫最新的 onDraft（BP 頁每次渲染都會給新的函式與最新排列）。 */
  const onDraftRef = useRef(onDraft);
  useEffect(() => {
    onDraftRef.current = onDraft;
  }, [onDraft]);

  // 禁用參考圖：開始擷取後才載入。選用參考圖（原畫，約 170 張）要等框好選用列、知道格子比例後才載入（recognize 內）。
  useEffect(() => {
    if ((!stream && !still) || refs.current.ban.length > 0) return;
    let alive = true;
    void loadReferences(champions, "ban").then((r) => {
      if (!alive) return;
      // 官方頭像對不上的禁用小圖，靠轉播畫面學到的參考補上。
      const learned = decodeBroadcastReferences(
        broadcastBanReferences as BroadcastReferenceFile,
        r[0]?.values.length ?? null,
      );
      refs.current.ban = [...r, ...learned];
      syncWorkerRefs();
      setRefsReady((s) => ({ ...s, ban: r.length }));
    });
    return () => {
      alive = false;
    };
  }, [stream, still, champions]);

  /** 選用參考：優先用本機造型頭像（全部造型），沒有時退回預設造型原畫；依框好的選用格比例載入一次。 */
  const pickLoad = useRef<number | null>(null);
  const packed = useRef<PackedReferences | null>(null);
  /** 選用參考來自哪裡（狀態列提示用；計時器內讀 ref）。 */
  const pickSource = useRef<"skins" | "splash" | null>(null);
  function ensurePickRefs(aspect: number) {
    if (pickLoad.current !== null && Math.abs(pickLoad.current - aspect) < 0.02) return;
    pickLoad.current = aspect;
    refs.current.pick = [];
    packed.current = null;
    syncWorkerRefs();
    void loadSkinReferences(aspect).then(async (skins) => {
      if (pickLoad.current !== aspect) return;
      if (skins) {
        packed.current = skins;
        pickSource.current = "skins";
        syncWorkerRefs();
        setRefsReady((s) => ({ ...s, pick: skins.championIds.length }));
        return;
      }
      const r = await loadReferences(champions, "pick", aspect);
      if (pickLoad.current !== aspect) return;
      refs.current.pick = r;
      pickSource.current = "splash";
      syncWorkerRefs();
      setRefsReady((s) => ({ ...s, pick: r.length }));
    });
  }
  /**
   * 比對的背景執行緒（使用者 2026-11-09：讀轉播時畫面卡卡的）。參考圖載入或換掉時同步過去；
   * 瀏覽器不支援或建立失敗時退回主執行緒比對（結果相同，只是會卡）。
   */
  const worker = useRef<Worker | null>(null);
  const busy = useRef(false);
  const workerSeq = useRef(0);
  const workerWaits = useRef(new Map<number, (r: MatchWorkerResponse) => void>());
  useEffect(() => {
    let w: Worker | null = null;
    try {
      w = new Worker(new URL("./match-worker.ts", import.meta.url), { type: "module" });
    } catch {
      return;
    }
    w.onmessage = (e: MessageEvent<MatchWorkerResponse>) => {
      const done = workerWaits.current.get(e.data.seq);
      workerWaits.current.delete(e.data.seq);
      done?.(e.data);
    };
    worker.current = w;
    syncWorkerRefs();
    const waits = workerWaits.current;
    return () => {
      w?.terminate();
      worker.current = null;
      waits.clear();
    };
    // syncWorkerRefs 只讀 ref。
  }, []);
  function syncWorkerRefs() {
    worker.current?.postMessage({
      type: "refs",
      ban: refs.current.ban,
      pick: refs.current.pick,
      packed: packed.current,
    } satisfies MatchWorkerRequest);
  }
  /** 一批格子交給背景執行緒比對；沒有背景執行緒時在這裡比（同一份函式）。 */
  function matchInWorker(jobs: MatchJob[]): Promise<Map<string, Match>> {
    const local = () =>
      new Map(
        jobs.map((j) => [
          j.id,
          j.kind === "pick" && packed.current
            ? matchPacked(j.px, j.rect, packed.current, undefined, j.side)
            : matchSlot(j.px, j.rect, j.kind, refs.current[j.kind]),
        ]),
      );
    const w = worker.current;
    if (!w) return Promise.resolve(local());
    const seq = ++workerSeq.current;
    return new Promise((resolve) => {
      workerWaits.current.set(seq, (r) => resolve(new Map(r.results.map((x) => [x.id, x.match]))));
      // 只傳裁下的小塊（每格約數十 KB），轉移所有權不複製。
      w.postMessage({ type: "match", seq, jobs } satisfies MatchWorkerRequest, {
        transfer: jobs.map((j) => j.px.data.buffer),
      });
    });
  }
  /** 每格上一次的取樣與結果：畫面沒變就不重新比對（選用格比對較慢，每格約 40ms）。 */
  const blankHistory = useRef(new Map<string, boolean[]>());
  const lastSample = useRef(
    new Map<
      string,
      {
        values: Float32Array;
        contrast: number;
        id: string | null;
        dist: number;
        tentative?: boolean;
        empty?: boolean;
      }
    >(),
  );

  // 自動存畫面（ADR-138）：預設開啟，可在控制列關閉。
  const [autoSave, setAutoSave] = useState(() => {
    try {
      return localStorage.getItem(AUTO_SAVE_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const [saved, setSaved] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const capture = useRef({ last: 0, stopped: false });
  // 辨識計時器不會因這兩個值重設，要從 ref 讀最新的（換局時場次會變）。
  const captureRef = useRef({ key: captureKey, on: autoSave });
  useEffect(() => {
    captureRef.current = { key: captureKey, on: autoSave };
    capture.current.stopped = false;
  }, [captureKey, autoSave]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(strips));
    } catch {
      // 無法儲存時下次要重新框選。
    }
  }, [strips]);

  // 停止擷取時關掉分享。
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);

  function drawPreview() {
    const frame = frameRef.current;
    const canvas = previewRef.current;
    if (!frame || !canvas || frame.width === 0) return;
    const scale = PREVIEW_WIDTH / frame.width;
    canvas.width = PREVIEW_WIDTH;
    canvas.height = Math.round(frame.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 1;
    for (const s of STRIPS) {
      const r = strips[s.key];
      if (!r) continue;
      const side = s.key.startsWith("blue") ? "blue" : "red";
      const kind = s.key.endsWith("ban") ? "ban" : "pick";
      ctx.strokeStyle = side === "blue" ? "#60a5fa" : "#f87171";
      ctx.fillStyle = "#fde68a";
      ctx.font = "10px sans-serif";
      stripSlots({
        x: r.x * canvas.width,
        y: r.y * canvas.height,
        w: r.w * canvas.width,
        h: r.h * canvas.height,
      }).forEach((slot, i) => {
        ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
        const id = stable.current[side][kind][i];
        if (id) ctx.fillText(names.current.get(id) ?? id, slot.x + 2, slot.y + 10);
        // 診斷（使用者 2026-11-06 回報實況只讀到 1 個禁用，離線重跑同一截圖卻 6 個全中）：每格下緣標本輪的
        // 最佳比對距離，認出時綠色、沒認出灰色，用來找出是哪一格、差多少。
        const last = lastSample.current.get(`${s.key}-${i}`);
        if (last) {
          ctx.fillStyle = last.id ? "#86efac" : "#9ca3af";
          ctx.fillText(last.dist.toFixed(2), slot.x + 2, slot.y + slot.h - 3);
          ctx.fillStyle = "#fde68a";
        }
      });
    }
    const d = drag.current;
    if (d) {
      ctx.strokeStyle = "#fde68a";
      ctx.strokeRect(
        Math.min(d.x0, d.x1) * canvas.width,
        Math.min(d.y0, d.y1) * canvas.height,
        Math.abs(d.x1 - d.x0) * canvas.width,
        Math.abs(d.y1 - d.y0) * canvas.height,
      );
    }
  }

  // 藍紅方（使用者 2026-11-06：賽程順序不等於藍紅方）：比對中央面板 Logo，每 4 輪（約 2 秒）一次，
  // 連續 3 次相同才通知，通知後不再比對。換隊伍時重來。
  const sideKey = sideTeams ? `${sideTeams.a.logo}|${sideTeams.b.logo}` : null;
  const sideState = useRef({
    key: "",
    tick: 0,
    shapes: null as null | [LogoShape, LogoShape],
    votes: [] as string[],
    done: false,
  });
  useEffect(() => {
    sideState.current = { key: sideKey ?? "", tick: 0, shapes: null, votes: [], done: false };
    if (!sideKey || !sideTeams) return;
    const state = sideState.current;
    const load = (src: string) =>
      new Promise<LogoShape>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = 128;
          canvas.height = 128;
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(img, 0, 0, 128, 128);
          resolve(logoShape(ctx.getImageData(0, 0, 128, 128)));
        };
        img.onerror = reject;
        img.src = src;
      });
    void Promise.all([load(sideTeams.a.logo), load(sideTeams.b.logo)])
      .then(([a, b]) => (state.shapes = [a, b]))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只依 Logo 網址重來
  }, [sideKey]);
  function detectSides(px: Pixels) {
    const state = sideState.current;
    if (state.done || !state.shapes || !sideTeams || !onLeftTeam) return;
    if (state.tick++ % 4 !== 0) return;
    const bluePick = strips["blue-pick"];
    const redPick = strips["red-pick"];
    if (!bluePick || !redPick) return;
    const abs = (r: Rect): Rect => ({
      x: r.x * px.width,
      y: r.y * px.height,
      w: r.w * px.width,
      h: r.h * px.height,
    });
    const regions = centerLogoRegions(abs(bluePick), abs(redPick));
    if (!regions) return;
    const { left } = detectLeftTeam(px, regions, state.shapes[0], state.shapes[1]);
    state.votes = [...state.votes, left ?? ""].slice(-3);
    if (
      state.votes.length === 3 &&
      state.votes[0] &&
      state.votes.every((v) => v === state.votes[0])
    ) {
      state.done = true;
      onLeftTeam(left === "a" ? sideTeams.a.code : sideTeams.b.code);
    }
  }

  // 中央面板的 1ST PICK：連續 3 張都指向同一邊才採用，轉場時的半透明畫面不會誤判。
  const firstVotes = useRef<Array<"blue" | "red" | null>>([]);
  const firstSent = useRef<"blue" | "red" | null>(null);
  const onFirstPickRef = useRef(onFirstPick);
  useEffect(() => {
    onFirstPickRef.current = onFirstPick;
  }, [onFirstPick]);
  function detectFirstPick(px: Pixels) {
    const bluePick = strips["blue-pick"];
    const redPick = strips["red-pick"];
    if (!bluePick || !redPick) return;
    const abs = (r: Rect): Rect => ({
      x: r.x * px.width,
      y: r.y * px.height,
      w: r.w * px.width,
      h: r.h * px.height,
    });
    const { side } = detectFirstPickLabel(px, abs(bluePick), abs(redPick));
    firstVotes.current = [...firstVotes.current, side].slice(-3);
    const [a, b, c] = firstVotes.current;
    if (a && a === b && b === c && a !== firstSent.current) {
      firstSent.current = a;
      onFirstPickRef.current?.(a);
    }
  }

  const turnVotes = useRef<string[]>([]);
  const turnSent = useRef<string | undefined>(undefined);
  // 清除後從頭比對：沒重設的話，畫面沒變就不會再送結果，還在畫面上的英雄不會填回來。
  useEffect(() => {
    if (resetSignal === 0) return;
    stable.current = emptySlots();
    timerLock.current = createTimerLock();
    lockedSlots.current.clear();
    banGateOff.current = false;
    draftGate.current = CLOSED_DRAFT_GATE;
    history.current.clear();
    blankHistory.current.clear();
    lastSample.current.clear();
    lastSent.current = "";
    firstVotes.current = [];
    firstSent.current = null;
    turnVotes.current = [];
    turnSent.current = undefined;
  }, [resetSignal]);

  // 輪到誰：連續 2 張相同才更新，轉場的一張不會讓黃光亂跳。回傳當下的亮起格，比對時先擋住那一格。
  const onTurnRef = useRef(onTurn);
  const onTimerRef = useRef(onTimer);
  useEffect(() => {
    onTurnRef.current = onTurn;
    onTimerRef.current = onTimer;
  }, [onTurn, onTimer]);
  function readTurn(px: Pixels, filled: ReadonlySet<string>): BroadcastTurn | null {
    const bluePick = strips["blue-pick"];
    const redPick = strips["red-pick"];
    if (!bluePick || !redPick) return null;
    const abs = (r: Rect): Rect => ({
      x: r.x * px.width,
      y: r.y * px.height,
      w: r.w * px.width,
      h: r.h * px.height,
    });
    const turn = detectBroadcastTurn(px, abs(bluePick), abs(redPick), (side, i) =>
      filled.has(`${side}-pick-${i}`),
    );
    const timer = readTimerBar(px, abs(bluePick), abs(redPick));
    timerSeen.current = !!timer;
    timerReading.current = timer;
    onTimerRef.current?.(timer);
    const key = JSON.stringify(turn);
    // 看不到計時條多半只是轉場或字卡，要連續約 3 秒才熄掉黃光，不然呼吸光會一閃一閃。
    const need = turn ? TURN_STABLE_TICKS : TURN_CLEAR_TICKS;
    turnVotes.current = [...turnVotes.current, key].slice(-TURN_CLEAR_TICKS);
    if (
      turnVotes.current.length >= need &&
      turnVotes.current.slice(-need).every((v) => v === key) &&
      key !== turnSent.current
    ) {
      turnSent.current = key;
      onTurnRef.current?.(turn);
    }
    return turn;
  }

  async function recognize(px: Pixels) {
    const next = emptySlots();
    let changed = false;
    const darkNow = new Set<string>();
    // 第一輪：每格比對（畫面沒變的格子沿用上次結果）。
    const raw: Array<{
      id: string;
      side: "blue" | "red";
      kind: SlotKind;
      i: number;
      champ: string | null;
      dist: number;
      tentative: boolean;
    }> = [];
    // 先找出畫面有變、要重新比對的格子，裁下周圍一起送到背景執行緒比對（使用者 2026-11-09：主執行緒每輪卡
    // 64–343ms）；畫面沒變的格子沿用上次結果。比對完再接著做後面的判斷，結果與原本在主執行緒比對相同。
    const cells: Array<{
      id: string;
      side: "blue" | "red";
      kind: SlotKind;
      i: number;
      slot: Rect;
      rect: Rect;
      sample: Float32Array;
      contrast: number;
      reuse: boolean;
    }> = [];
    const jobs: MatchJob[] = [];
    for (const s of STRIPS) {
      const r = strips[s.key];
      const side = s.key.startsWith("blue") ? "blue" : "red";
      const kind: SlotKind = s.key.endsWith("ban") ? "ban" : "pick";
      const slots = r
        ? stripSlots({
            x: r.x * px.width,
            y: r.y * px.height,
            w: r.w * px.width,
            h: r.h * px.height,
          })
        : [];
      if (kind === "pick" && slots[0]) ensurePickRefs(slots[0].w / slots[0].h);
      const ready =
        kind === "pick"
          ? !!packed.current || refs.current.pick.length > 0
          : refs.current.ban.length > 0;
      if (!r || !ready) {
        next[side][kind] = stable.current[side][kind];
        continue;
      }
      slots.forEach((slot, i) => {
        const id = `${s.key}-${i}`;
        // 選用格：紅方的選手名在卡片右側，取樣範圍要鏡像。
        const rect = kind === "pick" ? pickSampleRect(slot, side) : slot;
        const { values: sample, contrast } = signature(
          px,
          rect,
          kind === "pick" ? pickSampleSpec(side) : SAMPLE_SPECS[kind],
        );
        const prev = lastSample.current.get(id);
        const reuse = !!prev && canReuseMatch(prev, sample, contrast);
        cells.push({ id, side, kind, i, slot, rect, sample, contrast, reuse });
        if (!reuse) jobs.push({ id, kind, side, ...cropForMatch(px, rect) });
      });
    }
    const fresh = jobs.length > 0 ? await matchInWorker(jobs) : new Map<string, Match>();
    // 離線重播看每格比對細節用（ADR-258，只在開發模式輸出）。
    const debugCells: Array<Record<string, unknown>> = [];
    for (const { id, side, kind, i, slot, rect, sample, contrast, reuse } of cells) {
      const r2 = fresh.get(id);
      const m =
        reuse || !r2
          ? lastSample.current.get(id)!
          : {
              values: sample,
              contrast,
              id: r2.championId,
              dist: r2.best,
              tentative: r2.tentative === true,
              empty: r2.empty === true,
            };
      // 對比太低，或最像學過的空格，都算空格。
      const dark = isDarkCard(px, rect);
      darkNow.add(id);
      if (!dark) darkNow.delete(id);
      // 半透明空格會透出影片，對比不一定低：暗格也算空，除非非常確定是某隻英雄（深色原畫）。
      const sure = !!m.id && !m.tentative;
      const blank =
        m.empty === true ||
        (kind === "pick" && dark && !sure) ||
        // 已確定認得的暗色原畫（奧恩）不因對比度低被當空格（ADR-141）。
        (!(kind === "pick" && sure) &&
          signature(px, slot, SAMPLE_SPECS[kind]).contrast < THRESHOLDS.minContrast);
      const seen = [...(blankHistory.current.get(id) ?? []), blank].slice(-STABLE_FRAMES.sure);
      blankHistory.current.set(id, seen);
      lastSample.current.set(id, { ...m, values: sample, contrast });
      if (process.env.NODE_ENV !== "production")
        debugCells.push({
          id,
          matched: m.id,
          dist: m.dist,
          tentative: m.tentative,
          empty: m.empty,
          dark,
          blank,
        });
      raw.push({
        id,
        side,
        kind,
        i,
        champ: kind === "pick" && blank ? null : m.id,
        dist: m.dist,
        tentative: m.tentative === true,
      });
    }
    // 沒把握的畫面也存，之後才學得到：選用格有內容卻認不出來也算（使用者 2026-11-08：趙信沒有存檔可學）。
    const unsureFrame = () =>
      raw.some((r) => r.tentative || (r.kind === "pick" && !r.champ && !darkNow.has(r.id)));
    // 看不到 BP 畫面（框選跑掉、切到別的畫面）：這張不可信，不寫入也不清除（ADR-124）。
    // 例外：選用格全暗但禁用格還有內容，是新的 BP（空卡片），不是看不到畫面；全黑轉場時禁用格也是暗的。
    const picks = raw.filter((r) => r.kind === "pick");
    const bans = raw.filter((r) => r.kind === "ban");
    // 選用格全暗也可能只是轉場（實測 1.5 秒就把整個看板清空，ADR-141）：已有選用時要暗夠久才算新的一局，之前當作看不到畫面。
    const allDark =
      picks.length === 10 &&
      picks.every((r) => darkNow.has(r.id)) &&
      bans.some((r) => !darkNow.has(r.id));
    darkRun.current = allDark ? darkRun.current + 1 : 0;
    const hasPicks = (["blue", "red"] as const).some((s) => stable.current[s].pick.some(Boolean));
    const newDraft = allDark && (!hasPicks || darkRun.current >= NEW_DRAFT_TICKS);
    const lost =
      (allDark && !newDraft) ||
      (!newDraft &&
        overlayLost(
          raw.map((r) => ({ current: stable.current[r.side][r.kind][r.i], seen: r.champ })),
        ));
    if (lost) {
      // 疊圖不見（切到鏡頭、重播）也要告訴計時條「這張讀不到」：不然它收不到任何讀值，停在原地不動；
      // 換位條要靠這個照速度繼續跑完（使用者 2026-11-09，ADR-268）。
      onTimerRef.current?.(null);
      lostFrames.current++;
      // 轉播切畫面很常見，持續 2 秒才提示。
      if (lostFrames.current >= 4) setOverlayMissing(true);
      return;
    }
    lostFrames.current = 0;
    setOverlayMissing(false);
    // 亮起的選用格還沒鎖定（選手可能一直換英雄）：不採用，亮光消失才算選定（ADR-118）。
    const turn = readTurn(px, new Set(picks.filter((r) => !darkNow.has(r.id)).map((r) => r.id)));
    const heldId = turn?.pick != null ? `${turn.side}-pick-${turn.pick}` : null;
    // BP 還沒開始：照常比對，但不採用（賽前單格誤判，ADR-151）。history 留空，開門後從頭累積。
    draftGate.current = nextDraftGate(draftGate.current, {
      bar: timerSeen.current,
      sure: raw.filter((r) => r.champ && !r.tentative).map((r) => `${r.id}=${r.champ}`),
    });
    setWaitingDraft(!draftGate.current.open);
    if (!draftGate.current.open) {
      captureFrame(false, unsureFrame());
      return;
    }
    // 第二輪：同一隻英雄只會出現在一格，重複時保留最吻合的那格（避免框選偏移時同一隻被認兩次）。
    const bestOf = new Map<string, number>();
    for (const r of raw)
      if (r.champ && r.dist < (bestOf.get(r.champ) ?? Infinity)) bestOf.set(r.champ, r.dist);
    const allPicksFilled = (["blue", "red"] as const).every((s) =>
      stable.current[s].pick.every(Boolean),
    );
    // 計時條連動（使用者 2026-11-08）：條在跑時，那一方還沒定案的選用格都不寫入（選手還在換英雄）；
    // 條重新裝滿或換邊才定案。貼截圖沒有前後畫面，不適用。
    if (newDraft) {
      timerLock.current = createTimerLock();
      lockedSlots.current.clear();
      banGateOff.current = false;
      setBanStripSuspect(false);
    }
    const lockTick = stream
      ? nextTimerLock(timerLock.current, timerReading.current)
      : { state: timerLock.current, locked: null, running: null };
    timerLock.current = lockTick.state;
    const undecided = (side: "blue" | "red") =>
      stable.current[side].pick.flatMap((v, i) =>
        !v && !lockedSlots.current.has(`${side}-pick-${i}`) ? [`${side}-pick-${i}`] : [],
      );
    let lockedId: string | null = null;
    let lockedValue: string | null = null;
    if (lockTick.locked)
      for (const id of undecided(lockTick.locked)) {
        const v = valueAtLock(history.current.get(id) ?? []);
        if (v) {
          lockedId = id;
          lockedValue = v;
          lockedSlots.current.add(id);
          break;
        }
      }
    // 禁用也用計時條定案（使用者 2026-11-09：重播時 BAN 要等一陣子才抓到）：那一方的條結束（換邊或重新裝滿）
    // ＝這一手禁用已鎖定，直接採用鎖定前最後認到的英雄（至少認到兩張，valueAtLock），不必再等連續 3 張。
    // 鎖定前仍照一般規則（連續 3 張）採用，所以選手停在某隻英雄上猶豫時不會先被當成禁用。
    const lockedBans = new Map<string, string>();
    if (lockTick.locked)
      stable.current[lockTick.locked].ban.forEach((v, i) => {
        if (v) return;
        const id = `${lockTick.locked}-ban-${i}`;
        const at = valueAtLock(history.current.get(id) ?? []);
        if (at) lockedBans.set(id, at);
      });
    // 只擋還可能在選的格子：中途才開始讀時，前面已鎖定的不用等計時條。
    const running = lockTick.running;
    const barHeld = new Set(
      running
        ? undecided(running).filter((id) => {
            const opponent = picks.filter((r) => r.side !== running && !darkNow.has(r.id)).length;
            return Number(id.split("-")[2]) >= lockedPickCount(opponent);
          })
        : [],
    );
    // 禁用格有內容的數量（認不出來的也算）：還沒禁完的階段不可能有那幾格選用。
    const maxPick = maxPickIndex(bans.filter((r) => r.champ || !darkNow.has(r.id)).length);
    // 只剩最後一手（換位整方更新 swapAssign 用）。最後一手的定案靠換位階段的青色條：條一出現就不再擋
    //（timer-lock）。原本「連續 5 秒同一隻就放行」會把選手猶豫時停留的英雄當成已選（使用者 2026-11-09：
    // 停在希維爾、凱莎上都被採用，實際選的是庫奇），已拿掉。
    const lastPick =
      (["blue", "red"] as const).reduce(
        (n, s) => n + stable.current[s].pick.filter(Boolean).length,
        0,
      ) === 9;
    const isSteady = (id: string) => {
      const h = history.current.get(id) ?? [];
      return h.length >= STABLE_FRAMES.override && h.every((v) => v !== null && v === h[0]);
    };
    const diagSlots: Record<string, Record<string, unknown>> = {};
    for (const r of raw) {
      const champ = r.champ && bestOf.get(r.champ) === r.dist ? r.champ : null;
      const h = [...(history.current.get(r.id) ?? []), champ].slice(-STABLE_FRAMES.override);
      history.current.set(r.id, h);
      const current = stable.current[r.side][r.kind][r.i];
      const steady = h.length >= STABLE_FRAMES.override && h.every((v) => v !== null && v === h[0]);
      const proposed =
        r.id === lockedId
          ? lockedValue
          : lockedBans.has(r.id)
            ? lockedBans.get(r.id)!
            : r.kind === "pick" && r.i > maxPick && !current && !steady && !banGateOff.current
              ? null
              : r.id === heldId || barHeld.has(r.id)
                ? current
                : r.tentative
                  ? stabilizeTentative(h, current)
                  : stabilize(h, current, STABLE_FRAMES.sure);
      const run = champ ? 0 : (blankRuns.current.get(r.id) ?? 0) + 1;
      blankRuns.current.set(r.id, run);
      const value = guardSlot({
        current,
        value: proposed,
        tentative: r.tentative,
        persistent:
          h.length >= STABLE_FRAMES.override && h.every((v) => v !== null && v === proposed),
        blankRun: run,
        takenElsewhere:
          !!proposed &&
          (["blue", "red"] as const).some((s) =>
            (["ban", "pick"] as const).some((k) =>
              stable.current[s][k].some((v, i) => v === proposed && `${s}-${k}-${i}` !== r.id),
            ),
          ),
        reset: newDraft,
        midDraft: !allPicksFilled,
      });
      next[r.side][r.kind][r.i] = value;
      if (value !== stable.current[r.side][r.kind][r.i]) changed = true;
      // 診斷（暫時）：選用格走了哪條規則。
      if (r.kind === "pick")
        diagSlots[r.id] = {
          champ: r.champ,
          dist: Number(r.dist.toFixed(3)),
          tentative: r.tentative,
          dark: darkNow.has(r.id),
          hist: h,
          cur: current,
          why:
            r.id === lockedId
              ? "timer-locked"
              : r.kind === "pick" && r.i > maxPick && !current && !steady && !banGateOff.current
                ? "ban-gate"
                : r.id === heldId
                  ? "lit-held"
                  : barHeld.has(r.id)
                    ? "bar-held"
                    : r.tentative
                      ? "tentative"
                      : "stabilize",
          prop: proposed,
          val: value,
        };
    }
    // 選用格連續 5 秒穩定是同一隻、禁用格卻還沒滿：多半是禁用格框偏了，這一局不再用禁用數量擋選用，並提示重新框選。
    if (
      !banGateOff.current &&
      raw.some((r) => r.kind === "pick" && r.i > maxPick && isSteady(r.id))
    ) {
      banGateOff.current = true;
      setBanStripSuspect(true);
    }
    // 這一手之前有確定空的格子，就不可能已經選好：擋掉新結果（一閃而過的誤判），已採用的不動（ADR-123）。
    const isEmpty = (side: "blue" | "red", i: number) => {
      const seen = blankHistory.current.get(`${side}-pick-${i}`) ?? [];
      return seen.length >= STABLE_FRAMES.sure && seen.every(Boolean);
    };
    for (const key of blockedPicks(isEmpty, firstSent.current ?? null)) {
      const [side, , i] = key.split("-") as ["blue" | "red", string, string];
      const h = history.current.get(key) ?? [];
      const held = h.length >= STABLE_FRAMES.override && h.every((v) => v && v === h[0]);
      if (!held && !stable.current[side].pick[Number(i)]) {
        if (next[side].pick[Number(i)] && diagSlots[key])
          diagSlots[key].blockedBy = "earlier-empty";
        next[side].pick[Number(i)] = null;
      }
    }
    // 換位整方一次更新（swapAssign）：只在選完（或只剩最後一手）之後，換位一定發生在選完之後。
    if (lastPick || allPicksFilled)
      for (const side of ["blue", "red"] as const) {
        const seen = stable.current[side].pick.map((_, i) => {
          const h = (history.current.get(`${side}-pick-${i}`) ?? []).slice(-STABLE_FRAMES.sure);
          return h.length === STABLE_FRAMES.sure && h.every((v) => v !== null && v === h[0])
            ? h[0]
            : null;
        });
        const other = side === "blue" ? "red" : "blue";
        const others = new Set(
          [
            ...stable.current[other].pick,
            ...stable.current.blue.ban,
            ...stable.current.red.ban,
          ].filter((v): v is string => !!v),
        );
        const swapped = swapAssign(stable.current[side].pick, seen, others, lastPick ? 1 : 0);
        if (!swapped) continue;
        next[side].pick = swapped;
        if (swapped.some((v, i) => v !== stable.current[side].pick[i])) changed = true;
      }
    stable.current = next;
    // 診斷（暫時）：這一輪的計時條、輪到誰、鎖定事件與每個選用格的判斷。
    const pendingPick = picks.some((r) => r.champ && !r.tentative && !next[r.side].pick[r.i]);
    diag.current = {
      timer: timerReading.current,
      turn,
      lock: { locked: lockTick.locked, running: lockTick.running },
      maxPick,
      lastPick,
      allPicksFilled,
      banGateOff: banGateOff.current,
      pendingPick,
      slots: diagSlots,
    };
    captureFrame(changed, unsureFrame(), pendingPick);
    // 轉播上紅方禁用由最外側（右）往內填，由左往右讀要反過來，第一禁才會在第 1 格。
    detectSides(px);
    detectFirstPick(px);
    const c = compactSlots(next, { "red-ban": true });
    const positional = (side: "blue" | "red") =>
      next[side].pick.map((value, i) => {
        if (value) return value;
        const seen = blankHistory.current.get(`${side}-pick-${i}`) ?? [];
        return seen.length >= STABLE_FRAMES.sure && seen.every(Boolean) ? null : undefined;
      });
    const draft: RecognizedDraft = {
      blue: { bans: c.blue.ban as string[], picks: c.blue.pick as string[] },
      red: { bans: c.red.ban as string[], picks: c.red.pick as string[] },
      pickSlots: { blue: positional("blue"), red: positional("red") },
    };
    // 離線重播讀辨識結果用（ADR-258，只在開發模式）：看板可能被官方陣容蓋過，所以直接讀辨識本身的結果。
    if (process.env.NODE_ENV !== "production")
      (window as unknown as { __bpRecognized?: unknown }).__bpRecognized = {
        draft,
        cells: debugCells,
        diag: diag.current,
        slugs: Object.fromEntries(champions.map((ch) => [ch.id, ch.slug])),
      };
    const key = JSON.stringify(draft);
    if (changed || key !== lastSent.current) {
      if (key !== lastSent.current) onDraftRef.current(draft);
      lastSent.current = key;
    }
    // 介面文字用英文（使用者 2026-11-06）；說明細節在三角備註（中文）。
    setProgress({
      bans: [draft.blue.bans.length, draft.red.bans.length],
      picks: [draft.blue.picks.length, draft.red.picks.length],
      splashOnly: pickSource.current === "splash",
    });
  }

  // 每 0.5 秒取一張畫面：沒框完時只更新預覽，框完後開始辨識。
  useEffect(() => {
    if ((!stream && !still) || paused) return;
    const tick = () => {
      const video = videoRef.current;
      const [w, h] = still
        ? [still.naturalWidth, still.naturalHeight]
        : [video?.videoWidth ?? 0, video?.videoHeight ?? 0];
      if (w === 0) return;
      // 先縮到最寬 FRAME_MAX_WIDTH 再讀像素（使用者 2026-11-09：讀轉播時卡頓）：Retina 螢幕分享是 3840×2080，
      // 每 0.5 秒讀一次整張要 26–42ms 主執行緒；1920 寬約 6ms。轉播影片本身是 1080p，框選位置都是比例，不受影響。
      const scale = Math.min(1, FRAME_MAX_WIDTH / w);
      const fw = Math.round(w * scale);
      const fh = Math.round(h * scale);
      const frame = (frameRef.current ??= document.createElement("canvas"));
      // 大小沒變就不重設：設定寬高會清空並重新配置整張畫布。
      if (frame.width !== fw || frame.height !== fh) {
        frame.width = fw;
        frame.height = fh;
      }
      const ctx = frame.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(still ?? video!, 0, 0, fw, fh);
      // 上一輪還在背景比對時這一輪只更新預覽，不重疊（比對通常在 0.5 秒內做完）。
      if (!drawing && !busy.current) {
        busy.current = true;
        void recognize(ctx.getImageData(0, 0, frame.width, frame.height)).finally(() => {
          busy.current = false;
        });
      }
      drawPreview();
    };
    tick();
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
    // recognize／drawPreview 讀 ref 與最新的 strips；strips 改變時重設計時器即可。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, still, paused, strips, drawing]);

  /**
   * 自動存畫面（ADR-138）：辨識結果改變時存一張（最值得學的時刻），有格子一直認不確定時每 CAPTURE_UNSURE_MS 存一張。
   * 不每張都存，也不擋辨識：編碼在背景做，存檔失敗就停在這一場並提示。只存分享中的畫面，不存拖進來的截圖。
   */
  function captureFrame(changed: boolean, unsure: boolean, pending = false) {
    const c = capture.current;
    const frame = frameRef.current;
    const { key, on } = captureRef.current;
    if (!key || !stream || !on || c.stopped || !frame) return;
    const now = Date.now();
    const wait = pending ? CAPTURE_DIAG_MS : changed ? CAPTURE_CHANGE_MS : CAPTURE_UNSURE_MS;
    if ((!changed && !unsure && !pending) || now - c.last < wait) return;
    c.last = now;
    const meta = JSON.stringify(frameMeta(frame));
    frame.toBlob((blob) => {
      if (!blob) return;
      const body = new FormData();
      body.set("session", key);
      body.set("meta", meta);
      body.set("image", blob, "frame.png");
      fetch("/api/v1/draft/captures", { method: "POST", body })
        .then(async (r) => {
          if (!r.ok)
            throw new Error(((await r.json()) as { error?: string }).error ?? String(r.status));
          const j = (await r.json()) as { data: { frames: number } };
          setSaved(j.data.frames);
          setSaveError(null);
        })
        .catch((e: Error) => {
          c.stopped = true;
          setSaveError(e.message);
        });
    }, "image/png");
  }

  async function start() {
    setError(null);
    setStarting(true);
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 2 },
        audio: false,
      });
      s.getVideoTracks()[0]?.addEventListener("ended", () => setStream(null));
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        await videoRef.current.play();
      }
      setStill(null);
      setStream(s);
    } catch {
      setError("Screen sharing was not started.");
    } finally {
      setStarting(false);
    }
  }

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height };
  };

  /**
   * 診斷用匯出（使用者 2026-11-06：實況辨識很差，需要實際畫面重現）：下載當下的原始畫面 PNG，
   * 以及框選位置、畫面尺寸、每格本輪的比對結果與距離。只存到使用者自己的電腦，不上傳。
   */
  function frameMeta(frame: HTMLCanvasElement) {
    return {
      at: new Date().toISOString(),
      width: frame.width,
      height: frame.height,
      strips,
      recognized: stable.current,
      samples: Object.fromEntries(
        [...lastSample.current].map(([k, v]) => [k, { id: v.id, dist: v.dist }]),
      ),
      // 診斷（暫時）：最後一輪的判斷過程。
      diag: diag.current,
    };
  }

  function exportFrame() {
    const frame = frameRef.current;
    if (!frame || frame.width === 0) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const save = (url: string, name: string) => {
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    frame.toBlob((blob) => {
      if (blob) save(URL.createObjectURL(blob), `bp-frame-${stamp}.png`);
    }, "image/png");
    const meta = frameMeta(frame);

    const json = new Blob([JSON.stringify(meta, null, 2)], { type: "application/json" });
    save(URL.createObjectURL(json), `bp-frame-${stamp}.json`);
  }

  const active = !!stream || !!still;
  useEffect(() => {
    onActiveChange?.(active);
  }, [active, onActiveChange]);
  const loading = active && (refsReady.ban === 0 || refsReady.pick === 0);
  // 十手都選完：轉播切到遊戲畫面看不到 BP 是正常的，不提示重新框選，第二行繼續顯示禁選進度（使用者 2026-11-09）。
  const draftDone = !!progress && progress.picks[0] + progress.picks[1] >= 10;
  const instruction = drawing
    ? `Drag to box ${STRIPS.find((s) => s.key === drawing)!.label} (exactly 5 slots)`
    : loading
      ? "Loading champion art…"
      : overlayMissing && !draftDone
        ? "Can't see the draft · Reselect if it stays"
        : banStripSuspect
          ? "Ban slots may be off · Reselect bans"
          : waitingDraft
            ? "Waiting for draft"
            : null;

  return (
    <section
      aria-label="轉播畫面辨識"
      className={`bp-reader ${active ? "bp-reader-active" : ""} ${active && !drawing && !expanded ? "bp-reader-row" : "space-y-2"}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        // 拖進截圖：用靜態畫面框選或測試（不影響正在分享的直播）。
        const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
        if (!file) return;
        e.preventDefault();
        const img = new Image();
        img.onload = () => {
          history.current.clear();
          setStill(img);
        };
        img.src = URL.createObjectURL(file);
      }}
    >
      <div
        className={
          active && !drawing && !expanded
            ? "contents text-sm"
            : "flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm"
        }
      >
        <div className="bp-reader-status flex min-w-0 flex-1 flex-col gap-2">
          {turnProgress && (
            <p className="flex min-w-0 items-center gap-2 text-sm">{turnProgress}</p>
          )}
          <p className="flex min-w-0 items-center gap-2.5 text-sm">
            {/* 進度燈一直在這裡（使用者 2026-11-07）：還沒分享時顯示看板上的數字，分享說明移到右邊圖示下面。 */}
            <span aria-live="polite" className="min-w-0 truncate text-xs text-foreground/85">
              {active && instruction ? (
                instruction
              ) : (
                <ReadProgress {...(active && progress ? progress : boardProgress)} />
              )}
            </span>
          </p>
        </div>
        <div className="bp-reader-controls shrink-0">
          <div className="flex items-center gap-1 text-muted">
            {!active ? (
              // 文字懸停往左展開，圖示不動，滑鼠才不會對不到（使用者 2026-11-06）。
              // 平常白色，懸停或正在開啟分享（選畫面、載入畫面）時才變黃（使用者 2026-11-09）。
              <button
                type="button"
                onClick={start}
                aria-label="Start Sharing"
                className={`inline-flex flex-row-reverse items-center p-1.5 transition-colors ${starting ? "text-accent" : "text-foreground hover:text-accent"}`}
              >
                <Play size={16} aria-hidden="true" />
                <span aria-hidden="true" className="tip-label">
                  <span>
                    <span className="inline-block pr-1.5">Start Sharing</span>
                  </span>
                </span>
              </button>
            ) : (
              <>
                {/* 平常預覽縮小，要看清楚或對框線時放大（使用者 2026-11-07）；框選中畫面本來就是大的。 */}
                {!drawing && (
                  <Tip label={expanded ? "Collapse" : "Enlarge"}>
                    <button
                      type="button"
                      onClick={() => setExpanded((v) => !v)}
                      className="p-1.5 hover:text-foreground"
                      aria-label={expanded ? "收合預覽" : "放大預覽"}
                    >
                      {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                    </button>
                  </Tip>
                )}
                {stream && captureKey && (
                  <Tip
                    label={
                      saveError
                        ? `Auto save stopped: ${saveError}`
                        : autoSave
                          ? `Auto save on · ${saved}`
                          : "Auto save off"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const on = !autoSave;
                        setAutoSave(on);
                        setSaveError(null);
                        try {
                          localStorage.setItem(AUTO_SAVE_KEY, on ? "on" : "off");
                        } catch {
                          // 無法儲存時只影響這次。
                        }
                      }}
                      aria-pressed={autoSave}
                      aria-label={`自動存畫面到本機 data/captures（已存 ${saved} 張）`}
                      className={`p-1.5 hover:text-foreground ${saveError ? "text-warn" : autoSave ? "glow-on" : ""}`}
                    >
                      <Save size={16} />
                    </button>
                  </Tip>
                )}
                <Tip label="Export">
                  <button
                    type="button"
                    onClick={exportFrame}
                    className="p-1.5 hover:text-foreground"
                    aria-label="匯出目前畫面與辨識資料（診斷用）"
                  >
                    <Download size={16} />
                  </button>
                </Tip>
                <Tip label="Reselect">
                  <button
                    type="button"
                    onClick={() => {
                      setStrips({});
                      history.current.clear();
                      lastSample.current.clear();
                      pickLoad.current = null;
                      stable.current = emptySlots();
                      timerLock.current = createTimerLock();
                      lockedSlots.current.clear();
                      banGateOff.current = false;
                      setBanStripSuspect(false);
                      draftGate.current = CLOSED_DRAFT_GATE;
                      setWaitingDraft(false);
                      lostFrames.current = 0;
                      setOverlayMissing(false);
                    }}
                    className={`p-1.5 hover:text-foreground ${overlayMissing ? "text-warn" : ""}`}
                    aria-label="重新框選"
                  >
                    <SquareDashed size={16} />
                  </button>
                </Tip>
                <Tip label={paused ? "Resume" : "Pause"}>
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    className="p-1.5 hover:text-foreground"
                    aria-label={paused ? "繼續辨識" : "暫停辨識"}
                  >
                    {paused ? <Play size={16} /> : <Pause size={16} />}
                  </button>
                </Tip>
              </>
            )}
            <Tip label="Close">
              <button
                type="button"
                onClick={() => {
                  stream?.getTracks().forEach((t) => t.stop());
                  onClose();
                }}
                className="p-1.5 hover:text-foreground"
                aria-label="關閉辨識"
              >
                <X size={16} />
              </button>
            </Tip>
          </div>
        </div>
      </div>
      {error && <p className="text-xs text-loss">{error}</p>}
      <video ref={videoRef} muted playsInline className="hidden" />
      {active && (
        <div
          className={`relative ${
            drawing || expanded ? "mx-auto w-full max-w-[1024px]" : "bp-reader-preview w-36"
          }`}
        >
          {!drawing && (
            <span
              aria-label="Reading"
              role="img"
              className="pointer-events-none absolute top-2 left-2 z-10 flex"
            >
              <span className="live-dot live-dot-win" />
            </span>
          )}
          <canvas
            ref={previewRef}
            onClick={() => !drawing && !expanded && setExpanded(true)}
            className={`block w-full rounded ${
              drawing || expanded
                ? drawing
                  ? "cursor-crosshair"
                  : ""
                : "cursor-zoom-in opacity-80 transition-opacity hover:opacity-100"
            }`}
            onPointerDown={(e) => {
              if (!drawing) return;
              const p = pos(e);
              drag.current = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const p = pos(e);
              drag.current = { ...drag.current, x1: p.x, y1: p.y };
              drawPreview();
            }}
            onPointerUp={() => {
              const d = drag.current;
              drag.current = null;
              if (!d || !drawing) return;
              const rect = {
                x: Math.min(d.x0, d.x1),
                y: Math.min(d.y0, d.y1),
                w: Math.abs(d.x1 - d.x0),
                h: Math.abs(d.y1 - d.y0),
              };
              if (rect.w < 0.02 || rect.h < 0.01) return;
              setStrips((s) => ({ ...s, [drawing]: rect }));
            }}
          />
        </div>
      )}
    </section>
  );
}
