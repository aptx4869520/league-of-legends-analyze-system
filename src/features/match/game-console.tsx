"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  correctEventAction,
  recordEventAction,
  voidEventAction,
} from "@/app/series/[id]/games/[n]/actions";
import { DATA_MODE_LABELS } from "@/lib/domain/data-mode";
import {
  buildScoreboard,
  goldTimeline,
  describeEvent,
  DRAGON_LABELS,
  DRAGON_TYPES,
  formatGameClock,
  parseGameClock,
  type DragonType,
  type GameEventPayload,
  type GameEventRecord,
  type Side,
} from "@/lib/match/events";
import { formatDateTime } from "@/lib/format";
import type { GameState } from "@/server/services/match/match-service";
import type { ReplayEvent } from "@/server/services/match/replay";
import { ScoreboardView } from "./scoreboard-view";
import { NoteTip, SubTip } from "@/features/common/tip";
import { Missing } from "@/features/common/missing";

type Mode = "manual" | "replay";
type Fetch = { at: number; error: string | null };

const POLL_MS = 3000;
const newClientId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export function GameConsole({
  gameId,
  initial,
  blueName,
  redName,
  replay,
}: {
  gameId: string;
  initial: GameState;
  blueName: string;
  redName: string;
  replay: ReplayEvent[];
}) {
  const [mode, setMode] = useState<Mode>("manual");
  const sideName = useCallback(
    (s: Side) => (s === "blue" ? blueName : redName),
    [blueName, redName],
  );
  return (
    <div>
      <div role="tablist" aria-label="模式" className="mb-4 inline-flex rounded-full p-0.5">
        {(["manual", "replay"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`rounded-full px-4 py-1.5 text-sm ${mode === m ? "glow-on" : "text-muted hover:text-foreground"}`}
          >
            {m === "manual" ? "手動記錄" : "模擬重播"}
          </button>
        ))}
      </div>
      {mode === "manual" ? (
        <ManualConsole
          gameId={gameId}
          initial={initial}
          blueName={blueName}
          redName={redName}
          sideName={sideName}
        />
      ) : (
        <ReplayConsole events={replay} blueName={blueName} redName={redName} sideName={sideName} />
      )}
    </div>
  );
}

function ManualConsole({
  gameId,
  initial,
  blueName,
  redName,
  sideName,
}: {
  gameId: string;
  initial: GameState;
  blueName: string;
  redName: string;
  sideName: (s: Side) => string;
}) {
  const [state, setState] = useState(initial);
  const [fetchInfo, setFetchInfo] = useState<Fetch>({ at: Date.now(), error: null });
  const [now, setNow] = useState(() => Date.now());
  const [clock, setClock] = useState("");
  const [clockError, setClockError] = useState<string | null>(null);
  const [dragon, setDragon] = useState<DragonType>("infernal");
  const [gold, setGold] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const pending = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/games/${gameId}/state`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { data: GameState };
      setState(body.data);
      setFetchInfo({ at: Date.now(), error: null });
    } catch (error) {
      // 保留最後成功的資料並標示過期，不清空（AC-05）。
      setFetchInfo((f) => ({
        at: f.at,
        error: error instanceof Error ? error.message : "連線失敗",
      }));
    }
  }, [gameId]);

  useEffect(() => {
    const poll = setInterval(refresh, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [refresh]);

  const record = useCallback(
    (payload: GameEventPayload) => {
      let gameTimeMs: number | null;
      try {
        gameTimeMs = parseGameClock(clock);
        setClockError(null);
      } catch (e) {
        setClockError((e as Error).message);
        return;
      }
      const clientEventId = newClientId();
      startTransition(async () => {
        pending.current = true;
        // 網路失敗時以同一個 clientEventId 重送一次，伺服器端會去重（AC-03）。
        let result = await recordEventAction({ gameId, clientEventId, payload, gameTimeMs }).catch(
          () => null,
        );
        if (!result)
          result = await recordEventAction({ gameId, clientEventId, payload, gameTimeMs }).catch(
            () => null,
          );
        pending.current = false;
        setMessage(
          result
            ? result.ok
              ? `已記錄：${describeEvent(payload, sideName)}`
              : result.error
            : "送出失敗，請重試",
        );
        await refresh();
      });
    },
    [clock, gameId, refresh, sideName],
  );

  const undoLast = useCallback(() => {
    // 「上一筆」是最後記錄的事件（id 最大），不是時間線排序的最後一筆。
    const last = state.events
      .filter((e) => !e.voided)
      .reduce<GameEventRecord | null>((a, e) => (!a || e.id > a.id ? e : a), null);
    if (!last) return;
    startTransition(async () => {
      const r = await voidEventAction(gameId, last.id, "復原");
      setMessage(r.ok ? `已復原：${describeEvent(last.payload, sideName)}` : r.error);
      await refresh();
    });
  }, [gameId, refresh, sideName, state.events]);

  // 鍵盤快速鍵（輸入框中不觸發）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      const map: Record<string, GameEventPayload> = {
        "1": { type: "kill", side: "blue" },
        "2": { type: "tower", side: "blue" },
        "3": { type: "dragon", side: "blue", dragon },
        "4": { type: "baron", side: "blue" },
        "7": { type: "kill", side: "red" },
        "8": { type: "tower", side: "red" },
        "9": { type: "dragon", side: "red", dragon },
        "0": { type: "baron", side: "red" },
      };
      if (map[e.key]) {
        e.preventDefault();
        record(map[e.key]);
      } else if (e.key === "z" || e.key === "Z") {
        e.preventDefault();
        undoLast();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dragon, record, undoLast]);

  const board = state.scoreboard;
  const ageSec = Math.max(0, Math.round((now - fetchInfo.at) / 1000));
  const stale = fetchInfo.error !== null;

  return (
    <div className="space-y-4">
      <ProvenanceBar
        mode={DATA_MODE_LABELS[state.meta.dataMode]}
        source={state.meta.source === "local-operator" ? "本機手動輸入" : "匯入資料"}
        updated={
          stale ? `資料已過期（最後成功 ${ageSec} 秒前）：${fetchInfo.error}` : `${ageSec} 秒前`
        }
        stale={stale}
        lastEvent={state.meta.observedAt}
      />
      <ScoreboardView
        board={board}
        blueName={blueName}
        redName={redName}
        timeline={goldTimeline(state.events)}
      />

      <section aria-labelledby="input-heading" className="rounded-xl bg-surface p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="input-heading" className="flex items-center gap-1.5 text-sm text-muted">
            Log Event<span className="section-sub">記錄事件</span>
          </h2>
          <div className="flex flex-wrap items-end gap-3 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted">遊戲時間（選填）</span>
              <input
                value={clock}
                onChange={(e) => setClock(e.target.value)}
                placeholder="12:34"
                inputMode="numeric"
                aria-invalid={clockError !== null}
                className="h-9 w-24 rounded-md border border-border bg-background px-2 tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-muted">小龍種類</span>
              <select
                value={dragon}
                onChange={(e) => setDragon(e.target.value as DragonType)}
                className="h-9 rounded-md border border-border bg-background px-2"
              >
                {DRAGON_TYPES.map((d) => (
                  <option key={d} value={d}>
                    {DRAGON_LABELS[d]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {clockError && <p className="mt-2 text-sm text-loss">{clockError}</p>}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {(["blue", "red"] as const).map((side) => (
            <div
              key={side}
              className={`border-l pl-3 ${side === "blue" ? "border-blue-side" : "border-red-side"}`}
            >
              <p className="mb-2 text-sm font-semibold">{sideName(side)}</p>
              <div className="flex flex-wrap gap-2">
                <EventButton
                  keyHint={side === "blue" ? "1" : "7"}
                  onClick={() => record({ type: "kill", side })}
                >
                  擊殺
                </EventButton>
                <EventButton
                  keyHint={side === "blue" ? "2" : "8"}
                  onClick={() => record({ type: "tower", side })}
                >
                  推塔
                </EventButton>
                <EventButton
                  keyHint={side === "blue" ? "3" : "9"}
                  onClick={() => record({ type: "dragon", side, dragon })}
                >
                  {DRAGON_LABELS[dragon]}
                </EventButton>
                <EventButton
                  keyHint={side === "blue" ? "4" : "0"}
                  onClick={() => record({ type: "baron", side })}
                >
                  巴龍
                </EventButton>
                <EventButton onClick={() => record({ type: "herald", side })}>預示者</EventButton>
                <EventButton onClick={() => record({ type: "grubs", side, count: 3 })}>
                  幼蟲 ×3
                </EventButton>
                <EventButton onClick={() => record({ type: "inhibitor", side })}>兵營</EventButton>
                <EventButton onClick={() => record({ type: "end", winner: side })}>
                  判定勝利
                </EventButton>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted">經濟差（藍 − 紅）</span>
            <input
              value={gold}
              onChange={(e) => setGold(e.target.value)}
              placeholder="例如 2400 或 -1500"
              inputMode="numeric"
              className="h-9 w-40 rounded-md border border-border bg-background px-2 tabular-nums"
            />
          </label>
          <EventButton
            onClick={() => {
              const diff = Number(gold.replace(/[,\s]/g, ""));
              if (!gold.trim() || !Number.isInteger(diff)) {
                setMessage("經濟差請輸入整數");
                return;
              }
              record({ type: "gold", diff });
              setGold("");
            }}
          >
            記錄經濟差
          </EventButton>
          <EventButton keyHint="Z" onClick={undoLast}>
            復原上一筆
          </EventButton>
        </div>
        <p className="mt-3 text-xs text-muted">
          快速鍵：藍方 1 擊殺 · 2 推塔 · 3 小龍 · 4 巴龍；紅方 7 · 8 · 9 · 0；Z
          復原。輸入框中不觸發。
        </p>
        <p role="status" className="mt-2 min-h-5 text-sm">
          {message}
        </p>
      </section>

      <Timeline
        events={state.events}
        sideName={sideName}
        onVoid={(id) =>
          startTransition(async () => {
            const r = await voidEventAction(gameId, id, "復原");
            if (!r.ok) setMessage(r.error);
            await refresh();
          })
        }
        onChangeDragon={(id, payload, gameTimeMs, next) =>
          startTransition(async () => {
            const r = await correctEventAction(
              gameId,
              id,
              { ...payload, dragon: next },
              gameTimeMs,
              "更正龍種",
            );
            setMessage(r.ok ? "已更正龍種" : r.error);
            await refresh();
          })
        }
      />
    </div>
  );
}

function ReplayConsole({
  events,
  blueName,
  redName,
  sideName,
}: {
  events: ReplayEvent[];
  blueName: string;
  redName: string;
  sideName: (s: Side) => string;
}) {
  const end = events.at(-1)?.gameTimeMs ?? 0;
  const [clockMs, setClockMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);

  useEffect(() => {
    if (!playing) return;
    const started = Date.now();
    const base = clockMs;
    const timer = setInterval(() => {
      const next = Math.min(end, base + (Date.now() - started) * speed);
      setClockMs(next);
      if (next >= end) setPlaying(false);
    }, 200);
    return () => clearInterval(timer);
    // clockMs 只在開始播放或改速度時取一次基準值。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, end]);

  const shown = useMemo(
    () =>
      events
        .filter((e) => e.gameTimeMs <= clockMs)
        .map((e, i) => ({ ...e, id: i, clientEventId: String(i), observedAt: "", voided: false })),
    [events, clockMs],
  );
  const board = { ...buildScoreboard(shown), gameTimeMs: clockMs };

  return (
    <div className="space-y-4">
      <ProvenanceBar
        mode="模擬"
        source="自製示範時間軸"
        updated="–"
        stale={false}
        lastEvent={null}
      />
      <ScoreboardView
        board={board}
        blueName={blueName}
        redName={redName}
        timeline={goldTimeline(shown)}
      />
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-surface p-4 text-sm">
        <EventButton
          onClick={() =>
            clockMs >= end ? (setClockMs(0), setPlaying(true)) : setPlaying((p) => !p)
          }
        >
          {playing ? "暫停" : clockMs >= end ? "重新播放" : "播放"}
        </EventButton>
        <EventButton
          onClick={() => {
            setPlaying(false);
            setClockMs(0);
          }}
        >
          重設
        </EventButton>
        <label className="ml-2 flex items-center gap-2">
          <span className="text-muted">速度</span>
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="h-9 rounded-md border border-border bg-background px-2"
          >
            {[1, 10, 30, 60].map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
        <span className="ml-auto tabular-nums text-muted">
          {formatGameClock(clockMs)} / {formatGameClock(end)}
        </span>
      </div>
      <p className="text-xs text-muted">
        模擬重播只在畫面上播放，不會寫入資料庫，也不代表真實比賽。
      </p>
      <Timeline events={shown} sideName={sideName} />
    </div>
  );
}

function ProvenanceBar({
  mode,
  source,
  updated,
  stale,
  lastEvent,
}: {
  mode: string;
  source: string;
  updated: string;
  stale: boolean;
  lastEvent: string | null;
}) {
  return (
    <div
      role="status"
      className={`flex flex-wrap gap-x-4 gap-y-1 rounded-md border px-3 py-2 text-xs ${
        stale ? "border-warn/50 text-warn" : "border-border text-muted"
      }`}
    >
      <span>
        模式：<span className={stale ? "" : "text-foreground"}>{mode}</span>
      </span>
      <span>來源：{source}</span>
      <span>更新：{updated}</span>
      <span>最後事件：{lastEvent ? formatDateTime(lastEvent) : <Missing inline />}</span>
      <span>Delay: unknown</span>
    </div>
  );
}

function Timeline({
  events,
  sideName,
  onVoid,
  onChangeDragon,
}: {
  events: Array<{
    id: number;
    gameTimeMs: number | null;
    payload: GameEventPayload;
    voided: boolean;
  }>;
  sideName: (s: Side) => string;
  onVoid?: (id: number) => void;
  onChangeDragon?: (
    id: number,
    payload: GameEventPayload,
    gameTimeMs: number | null,
    next: DragonType,
  ) => void;
}) {
  const ordered = [...events].reverse();
  return (
    <section aria-labelledby="timeline-heading">
      <h2
        id="timeline-heading"
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        Timeline
        <SubTip label="最新的事件在最上面。">事件時間線</SubTip>
      </h2>
      {ordered.length === 0 ? (
        <div className="rounded-xl bg-surface p-4">
          <NoteTip label="尚無事件" />
        </div>
      ) : (
        <ol className="divide-y divide-border rounded-xl bg-surface">
          {ordered.map((e) => (
            <li
              key={e.id}
              className={`flex items-center gap-3 px-4 py-2 text-sm ${e.voided ? "text-muted line-through" : ""}`}
            >
              <span className="w-12 tabular-nums text-muted">{formatGameClock(e.gameTimeMs)}</span>
              <span className="min-w-0 flex-1">
                {describeEvent(e.payload, sideName)}
                {e.voided && <span className="ml-2 text-xs no-underline">（已復原）</span>}
              </span>
              {!e.voided && e.payload.type === "dragon" && onChangeDragon && (
                <label className="text-xs">
                  <span className="sr-only">更正龍種</span>
                  <select
                    value={e.payload.dragon}
                    onChange={(ev) =>
                      onChangeDragon(e.id, e.payload, e.gameTimeMs, ev.target.value as DragonType)
                    }
                    className="h-7 rounded border border-border bg-background px-1"
                  >
                    {DRAGON_TYPES.map((d) => (
                      <option key={d} value={d}>
                        {DRAGON_LABELS[d]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!e.voided && onVoid && (
                <button
                  type="button"
                  onClick={() => onVoid(e.id)}
                  className="text-xs text-muted hover:text-foreground"
                  aria-label={`復原：${describeEvent(e.payload, sideName)}`}
                >
                  復原
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function EventButton({
  children,
  onClick,
  keyHint,
}: {
  children: React.ReactNode;
  onClick: () => void;
  keyHint?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-keyshortcuts={keyHint}
      className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm hover-glow"
    >
      {children}
      {keyHint && (
        <kbd aria-hidden="true" className="rounded bg-surface-raised px-1.5 text-xs text-muted">
          {keyHint}
        </kbd>
      )}
    </button>
  );
}
