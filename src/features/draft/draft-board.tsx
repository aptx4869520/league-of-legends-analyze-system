"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { draftActAction, draftUndoAction } from "@/app/series/[id]/games/[n]/draft/actions";
import { GameImage } from "@/features/catalog/game-image";
import { championImageUrl } from "@/lib/catalog/images";
import { ROLE_LABELS, type Role } from "@/lib/domain/esports";
import { RULESETS, stepLabel, type DraftEntry, type DraftSide } from "@/lib/draft/rules";
import type { DraftBoard, PlayerPool } from "@/server/services/draft/draft-service";

export interface ChampionLite {
  id: string;
  name: string;
  slug: string;
  image: string;
  version: string;
}

export function DraftBoardView({
  board,
  champions,
  rulesetQuery,
}: {
  board: DraftBoard;
  champions: ChampionLite[];
  rulesetQuery: string | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const used = new Set(board.entries.map((e) => e.championId).filter((x): x is string => !!x));
  const locked = new Set(board.fearlessLocked);
  const sideName = (s: DraftSide) =>
    (s === "blue" ? board.blueTeam?.code : board.redTeam?.code) ?? (s === "blue" ? "藍方" : "紅方");
  const next = board.next;
  const q = query.trim().toLowerCase();
  const candidates = champions.filter(
    (c) => !q || c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q),
  );
  const available = (id: string) =>
    !used.has(id) && !(next?.type === "pick" && board.ruleset.fearless && locked.has(id));

  function act(championId: string | null) {
    setError(null);
    startTransition(async () => {
      const r = await draftActAction(board.gameId, championId, rulesetQuery);
      if (!r.ok) setError(r.error);
      else setQuery("");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* 上方：進度、最近一手 */}
      <div className="grid gap-3 md:grid-cols-2">
        <section aria-label="BP 進度" className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs text-muted">BP 進度 · {board.ruleset.name}</p>
          <p className="mt-1 text-2xl font-bold" aria-live="polite">
            {next ? (
              <>
                第 {next.seq} 步：
                <span className={next.side === "blue" ? "text-blue-side" : "text-red-side"}>
                  {stepLabel(next, sideName)}
                </span>
              </>
            ) : (
              "BP 完成"
            )}
          </p>
          {board.ruleset.fearless && (
            <p className="mt-1 text-xs text-muted">
              Fearless：本系列賽已選過 {locked.size} 位英雄，不可再選
            </p>
          )}
          <p className="mt-2 text-xs text-muted">
            選角評分與禁用預測需匯入歷史統計後提供（AI_ANALYSIS §6）。
          </p>
        </section>
        <section aria-label="最近一手" className="rounded-lg border border-border bg-surface p-4">
          <p className="text-xs text-muted">最近一手</p>
          {board.latestPick ? (
            <div className="mt-2 flex items-center gap-3">
              <ChampionIcon
                c={byId.get(board.latestPick.championId)}
                id={board.latestPick.championId}
                size={48}
              />
              <div>
                <p className="font-semibold">
                  <span
                    className={
                      board.latestPick.side === "blue" ? "text-blue-side" : "text-red-side"
                    }
                  >
                    {sideName(board.latestPick.side)}
                  </span>{" "}
                  {byId.get(board.latestPick.championId)?.name ?? board.latestPick.championId}
                </p>
                {board.latestPick.players.length === 0 ? (
                  <p className="text-sm text-muted">本隊選手在已匯入比賽中未用過</p>
                ) : (
                  board.latestPick.players.map((p) => (
                    <p key={p.handle} className="text-sm text-muted">
                      {p.handle}：{p.games} 場 · {p.wins} 勝
                    </p>
                  ))
                )}
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">尚未選角</p>
          )}
        </section>
      </div>

      {/* 禁選列 */}
      <section
        aria-label="禁選紀錄"
        className="grid gap-3 rounded-lg border border-border bg-surface p-4 md:grid-cols-2"
      >
        {(["blue", "red"] as const).map((side) => (
          <DraftRow
            key={side}
            side={side}
            name={sideName(side)}
            entries={board.entries.filter((e) => e.side === side)}
            byId={byId}
            current={next?.side === side ? next.type : null}
          />
        ))}
      </section>

      {/* 輸入 */}
      {next && (
        <section
          aria-labelledby="picker-heading"
          className="rounded-lg border border-border bg-surface p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="picker-heading" className="sr-only">
              選擇英雄
            </h2>
            <label className="sr-only" htmlFor="draft-search">
              搜尋英雄（Enter 選第一個可用的）
            </label>
            <input
              id="draft-search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                const first = candidates.find((c) => available(c.id));
                if (first) act(first.id);
                else
                  setError(
                    candidates.length === 0
                      ? "找不到符合的英雄"
                      : "沒有符合且可選的英雄（已禁選或 Fearless 鎖定）",
                  );
              }}
              placeholder={`${stepLabel(next, sideName)}：輸入英雄名稱後按 Enter`}
              className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm sm:w-80"
            />
            {next.type === "ban" && (
              <button
                type="button"
                onClick={() => act(null)}
                className="h-10 rounded-md border border-border px-3 text-sm text-muted hover:text-foreground"
              >
                略過禁用
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                startTransition(async () => {
                  const r = await draftUndoAction(board.gameId);
                  setError(r.ok ? null : r.error);
                  router.refresh();
                })
              }
              disabled={board.entries.length === 0}
              className="h-10 rounded-md border border-border px-3 text-sm text-muted hover:text-foreground disabled:opacity-40"
            >
              復原上一步
            </button>
            {board.entries.length === 0 && (
              <label className="ml-auto flex items-center gap-2 text-sm">
                <span className="text-muted">規則</span>
                <select
                  value={board.ruleset.id}
                  onChange={(e) => router.push(`?ruleset=${e.target.value}`)}
                  className="h-10 rounded-md border border-border bg-background px-2"
                >
                  {RULESETS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p role="status" className="mt-2 min-h-5 text-sm text-loss">
            {error}
          </p>
          <ul className="mt-2 flex flex-wrap gap-1">
            {candidates.map((c) => {
              const ok = available(c.id);
              const reason = used.has(c.id) ? "已禁用或選走" : !ok ? "Fearless 已選過" : "";
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={!ok || pending}
                    onClick={() => act(c.id)}
                    title={reason || c.name}
                    className="flex w-16 flex-col items-center gap-1 rounded p-1 text-xs disabled:opacity-30"
                  >
                    <ChampionIcon c={c} id={c.id} size={44} />
                    <span className={`w-full truncate ${!ok ? "line-through" : ""}`}>{c.name}</span>
                    {reason && <span className="sr-only">（{reason}）</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* 英雄池矩陣 */}
      <section
        aria-labelledby="pools-heading"
        className="rounded-lg border border-border bg-surface p-4"
      >
        <h2 id="pools-heading" className="text-sm text-muted">
          英雄池（已匯入的比賽）
        </h2>
        {(["blue", "red"] as const).map((side) => (
          <PoolMatrix
            key={side}
            name={sideName(side)}
            side={side}
            pools={board.pools[side]}
            byId={byId}
            used={used}
          />
        ))}
        <p className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted">
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm border-2 border-accent"
            />{" "}
            只有他會用
          </span>
          <span>右下數字＝已匯入比賽選用數</span>
          <span>刪除線＝本局已禁用或選走</span>
        </p>
      </section>
    </div>
  );
}

function DraftRow({
  side,
  name,
  entries,
  byId,
  current,
}: {
  side: DraftSide;
  name: string;
  entries: DraftEntry[];
  byId: Map<string, ChampionLite>;
  current: "ban" | "pick" | null;
}) {
  const bans = entries.filter((e) => e.type === "ban");
  const picks = entries.filter((e) => e.type === "pick");
  const slots = (list: DraftEntry[], type: "ban" | "pick") =>
    Array.from({ length: 5 }, (_, i) => {
      const e = list[i];
      const isCurrent = !e && current === type && i === list.length;
      return (
        <li
          key={`${type}-${i}`}
          aria-current={isCurrent ? "step" : undefined}
          className={`flex h-12 w-12 items-center justify-center rounded border ${
            isCurrent ? "border-accent" : "border-border"
          } ${type === "ban" ? "opacity-70 grayscale" : ""}`}
        >
          {e ? (
            e.championId ? (
              <ChampionIcon c={byId.get(e.championId)} id={e.championId} size={46} />
            ) : (
              <span className="text-xs text-muted">略過</span>
            )
          ) : (
            <span className="sr-only">空</span>
          )}
        </li>
      );
    });
  return (
    <div>
      <p
        className={`mb-2 text-sm font-semibold ${side === "blue" ? "text-blue-side" : "text-red-side"}`}
      >
        {name}
      </p>
      <p className="text-xs text-muted">禁用</p>
      <ul className="mt-1 flex gap-1">{slots(bans, "ban")}</ul>
      <p className="mt-2 text-xs text-muted">選角</p>
      <ul className="mt-1 flex gap-1">{slots(picks, "pick")}</ul>
    </div>
  );
}

function PoolMatrix({
  name,
  side,
  pools,
  byId,
  used,
}: {
  name: string;
  side: DraftSide;
  pools: PlayerPool[];
  byId: Map<string, ChampionLite>;
  used: Set<string>;
}) {
  const label = (r: string) =>
    r in ROLE_LABELS ? ROLE_LABELS[r as Role] : r === "sub" ? "替補" : r;
  return (
    <div className="mt-3">
      <p
        className={`text-sm font-semibold ${side === "blue" ? "text-blue-side" : "text-red-side"}`}
      >
        {name}
      </p>
      {pools.length === 0 ? (
        <p className="mt-1 text-sm text-muted">尚無名單資料</p>
      ) : (
        <ul className="mt-1 divide-y divide-border">
          {pools.map((p) => (
            <li key={p.player.id} className="flex items-center gap-3 py-2">
              <span className="w-10 shrink-0 text-xs text-muted">{label(p.role)}</span>
              <span className="w-20 shrink-0 truncate text-sm font-medium">{p.player.handle}</span>
              {p.champions.length === 0 ? (
                <span className="text-xs text-muted">無出賽英雄資料</span>
              ) : (
                <ul className="flex flex-wrap gap-1">
                  {p.champions.map((c) => {
                    const champ = byId.get(c.championId);
                    const isUsed = used.has(c.championId);
                    return (
                      <li
                        key={c.championId}
                        title={`${champ?.name ?? c.championId}：${c.games} 場 ${c.wins} 勝${c.onlyThisPlayer ? "（只有他會用）" : ""}`}
                        className={`relative rounded ${c.onlyThisPlayer ? "ring-2 ring-accent" : ""} ${isUsed ? "opacity-30" : ""}`}
                      >
                        <ChampionIcon c={champ} id={c.championId} size={36} />
                        <span className="absolute -bottom-1 -right-1 rounded bg-background px-1 text-[0.6rem] tabular-nums">
                          {c.games}
                        </span>
                        {isUsed && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 m-auto h-0.5 w-full rotate-45 bg-foreground"
                          />
                        )}
                        <span className="sr-only">
                          {champ?.name ?? c.championId} {c.games} 場
                          {c.onlyThisPlayer ? "，只有他會用" : ""}
                          {isUsed ? "，本局已使用" : ""}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ChampionIcon({ c, id, size }: { c: ChampionLite | undefined; id: string; size: number }) {
  return c ? (
    <GameImage src={championImageUrl(c.version, c.image)} alt="" label={c.name} size={size} />
  ) : (
    <span
      className="flex items-center justify-center rounded bg-surface-raised text-xs text-muted"
      style={{ width: size, height: size }}
    >
      #{id}
    </span>
  );
}
