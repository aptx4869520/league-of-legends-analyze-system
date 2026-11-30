"use client";

import { useEffect, useRef, useState } from "react";
import { ThumbsUp, X } from "@/features/common/icons";
import { ScrollArea } from "@/features/common/scroll-area";
import { Tip } from "@/features/common/tip";
import { RoleIcon } from "@/features/common/viz";
import { formatDateTime } from "@/lib/format";
import { hupuGameIndex, hupuScoreAt } from "@/lib/live/hupu-game";
import { ROLE_LABEL, ROLE_ORDER, httpsImage, type LiveScheduleItem } from "@/lib/live/live-game";
import type {
  HupuPlayerScore,
  HupuReply,
  LiveHupuScores,
} from "@/server/services/predict/hupu-score-service";
import { useSeriesGame } from "./series-game-context";
import { LiveTeamLogo } from "./team-logo";

/** 「6.3 萬」：人數縮寫。 */
const people = (n: number) => (n >= 10_000 ? `${(n / 10_000).toFixed(1)} 萬` : String(n));

/** 本機對應到的選手資料（依小寫名字）：位置、Leaguepedia 定裝照與各局英雄（局數 → 英雄）。 */
export interface HupuPerson {
  role: string;
  photo: string | null;
  champions: Record<number, { name: string; image: string | null }>;
}

/** 分數色塊的寬度；標題列的隊伍 Logo 用同一個寬度才會置中在色塊上方。 */
const SCORE_WIDTH = "w-8";

/** 虎撲標誌（簡化：圓角方框內「虎」字，懸停顯示名稱；UI_DESIGN 原則 18）。 */
function HupuMark() {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-[15px] items-center justify-center rounded-[3px] border border-current text-[10px] leading-none font-bold"
    >
      虎
    </span>
  );
}

/**
 * 分數色塊：依虎撲的呈現，同一位置分數較高的一方紅色、較低的一方藍色（使用者 2026-11-04 指定，
 * 例外於 UI_DESIGN 原則 16「只讓關鍵處有顏色」）；同分時都用紅色。
 */
function ScorePill({ score, high }: { score: number; high: boolean }) {
  return (
    <span
      className={`inline-block ${SCORE_WIDTH} shrink-0 rounded-[3px] py-0.5 text-center text-[12px] font-semibold text-white tabular-nums ${high ? "bg-red-side" : "bg-blue-side"}`}
    >
      {score.toFixed(1)}
    </span>
  );
}

/**
 * 標籤（例如「節奏發動機」「效果不佳」）的醒目色塊：顏色跟這局分數走，與卡片的紅高藍低一致；
 * 7 分以上紅、4 分以下藍、中間暗黃。
 */
function labelTone(score: number) {
  if (score >= 7) return "bg-red-side text-white";
  if (score <= 4) return "bg-blue-side text-white";
  return "bg-warn/20 text-warn";
}

/** 星等的重點色：4–5 星紅、1–2 星藍、3 星暗黃（與標籤、分數色塊一致）。 */
function starTone(stars: number) {
  if (stars >= 4) return { bar: "bg-red-side", chip: "bg-red-side/20 text-red-side" };
  if (stars <= 2) return { bar: "bg-blue-side", chip: "bg-blue-side/20 text-blue-side" };
  return { bar: "bg-warn", chip: "bg-warn/20 text-warn" };
}

/** 一側的選手名與分數色塊（鏡像：名字在外側、色塊靠中間）；點名字開啟選手詳情。 */
function Side({
  p,
  other,
  game,
  align,
  onOpen,
}: {
  p: HupuPlayerScore | null;
  other: HupuPlayerScore | null;
  /** 目前看的局數；null 是全場。 */
  game: number | null;
  align: "left" | "right";
  onOpen: (p: HupuPlayerScore) => void;
}) {
  const score = p && hupuScoreAt(p, game);
  if (!p || score === null) return <span />;
  const otherScore = other && hupuScoreAt(other, game);
  const entry = p.games.find((g) => g.number === game);
  const tip = entry
    ? `Game ${entry.number}：${entry.score.toFixed(1)}\n${people(entry.count)} 人評分${entry.kda ? `\nK/D/A ${entry.kda}` : ""}${entry.label ? `\n${entry.label}` : ""}`
    : `全場 ${p.score.toFixed(1)}\n依各局評分人數加權，與虎撲全場分數可能略有差異`;
  return (
    <div
      className={`flex min-w-0 items-center justify-between gap-1.5 ${align === "right" ? "flex-row-reverse" : ""}`}
    >
      <button
        type="button"
        onClick={() => onOpen(p)}
        // 可點的提示：手形游標，懸停時變亮（按鈕不畫邊框，原則 13；使用者 2026-11-04 要求不加底線）。
        className={`min-w-0 cursor-pointer truncate text-left tracking-tight ${p.name.length > 9 ? "text-[12px]" : "text-[13px]"} hover:text-foreground focus-visible:text-foreground focus-visible:outline-none`}
        aria-label={`${p.name}：查看各局評分與熱門回覆`}
      >
        {p.name}
      </button>
      <Tip label={tip} mode="float" nowrap align={align}>
        <ScorePill score={score} high={otherScore === null || score >= otherScore} />
      </Tip>
    </div>
  );
}

/**
 * 選手詳情（仿虎撲選手評分頁）：定裝照與這局英雄、標籤、KDA、分數與評分人數、星等分布、各局分頁，
 * 以及該局按讚最多的 20 則回覆。
 * 回覆在打開時才向 /api/v1/hupu/replies 載入；只顯示內容、按讚數、時間與回覆者給的分數，不顯示回覆者名稱。
 */
function PlayerDialog({
  player,
  person,
  teamLogo,
  initialGame,
  onClose,
}: {
  player: HupuPlayerScore;
  person: HupuPerson | null;
  teamLogo: string | null;
  /** 主欄目前看的局數：打開時停在這一局，評分與回覆才會對應。 */
  initialGame: number | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [gameIndex, setGameIndex] = useState(() => hupuGameIndex(player, initialGame));
  const game = player.games[gameIndex];
  const champion = person?.champions[game.number] ?? null;
  const total = game.distribution.reduce((a, b) => a + b, 0);
  const [state, setState] = useState<{
    itemId: number;
    replies: HupuReply[] | null;
    error: string | null;
    stale: string | null;
  } | null>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(`/api/v1/hupu/replies/${game.itemId}`)
      .then(async (res) => {
        const json = await res.json();
        if (!alive) return;
        if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
        setState({
          itemId: game.itemId,
          replies: json.data,
          error: null,
          stale: json.meta?.stale ? json.meta.fetchedAt : null,
        });
      })
      .catch((e: Error) => {
        if (alive) setState({ itemId: game.itemId, replies: null, error: e.message, stale: null });
      });
    return () => {
      alive = false;
    };
  }, [game.itemId]);

  const current = state?.itemId === game.itemId ? state : null;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      aria-label={`${player.name} 虎撲評分`}
      className="m-auto max-h-[85vh] w-[min(28rem,calc(100vw-2rem))] overflow-hidden rounded-xl bg-[var(--surface)] p-0 text-foreground shadow-2xl shadow-black/60 backdrop:bg-black/60"
    >
      <div className="flex max-h-[85vh] flex-col">
        <header className="flex gap-4 p-4">
          {/* 定裝照用本機的 Leaguepedia 照片：虎撲圖床有防盜連（其他網站引用回 403），不繞過（AGENTS.md 規則 6）。 */}
          {(person?.photo || champion?.image) && (
            <span className="relative h-28 w-[5.25rem] shrink-0">
              {person?.photo && (
                // eslint-disable-next-line @next/next/no-img-element -- 本機快取的選手照片
                <img
                  src={person.photo}
                  alt=""
                  className="h-full w-full rounded-md bg-surface-raised object-cover object-top"
                />
              )}
              {champion?.image && (
                // 定位放在 Tip 上：Tip 本身是 relative，放在圖上會變成相對 Tip 定位。
                <Tip
                  label={`這局英雄：${champion.name}`}
                  mode="float"
                  className={person?.photo ? "!absolute -right-1.5 -bottom-1.5" : ""}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄圖示 */}
                  <img
                    src={champion.image}
                    alt={champion.name}
                    className="h-8 w-8 rounded-[3px] ring-2 ring-surface"
                  />
                </Tip>
              )}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <LiveTeamLogo src={teamLogo} size={18} />
                {player.name}
              </h2>
              <button
                type="button"
                onClick={() => ref.current?.close()}
                aria-label="關閉"
                className="text-muted hover:text-foreground focus-visible:text-foreground focus-visible:outline-none"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {game.label && (
              <span
                className={`mt-1.5 inline-block rounded-md px-2 py-0.5 text-sm font-bold ${labelTone(game.score)}`}
              >
                {game.label}
              </span>
            )}
            {game.kda && <p className="mt-1.5 text-xs text-muted tabular-nums">K/D/A {game.kda}</p>}
          </div>
        </header>
        {/* 分數在左、星等分布在右（仿虎撲），分布長條佔滿剩下的寬度。 */}
        <div className="mx-4 mb-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-5 rounded-lg bg-surface-raised/60 px-4 py-3">
          <Tip label="這局的虎撲評分（滿分 10）與評分人數" mode="float">
            <span className="flex flex-col">
              <span className="text-3xl leading-none font-bold tabular-nums">
                {game.score.toFixed(1)}
              </span>
              <span className="mt-1 text-[11px] text-muted">{people(game.count)}人評分</span>
            </span>
          </Tip>
          {total > 0 && (
            <ul
              aria-label="分數分布：五顆星（10 分）到一顆星（2 分）的評分人數比例"
              className="space-y-0.5"
            >
              {game.distribution.map((n, i) => {
                // 人數最多的星等用重點色（依星等的紅高藍低），其他維持灰色。
                const top = n === Math.max(...game.distribution);
                return (
                  <li
                    key={i}
                    className={`grid grid-cols-[1.25rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-[11px] tabular-nums ${top ? "font-semibold text-foreground" : "text-muted"}`}
                  >
                    <span className="text-right">{5 - i}★</span>
                    <span className="h-1 rounded-full bg-border/60">
                      <span
                        className={`bar-grad block h-full rounded-full ${top ? starTone(5 - i).bar : "bg-muted/50"}`}
                        style={{ width: `${(n / total) * 100}%` }}
                      />
                    </span>
                    <span className="text-right">{((n / total) * 100).toFixed(1)}%</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {player.games.length > 1 && (
          <nav aria-label="選擇局數" className="flex gap-1 px-4">
            {player.games.map((g, i) => (
              <button
                key={g.number}
                type="button"
                onClick={() => setGameIndex(i)}
                aria-pressed={i === gameIndex}
                className={`rounded-md px-2.5 py-1 text-xs tabular-nums focus-visible:outline-none ${i === gameIndex ? "bg-surface-raised font-semibold text-foreground" : "text-muted hover:text-foreground"}`}
              >
                Game {g.number} · {g.score.toFixed(1)}
              </button>
            ))}
          </nav>
        )}
        {/* 回覆高度不一：就近對齊每則回覆，上下漸隱（UI_DESIGN 原則 23）。 */}
        <ScrollArea
          as="section"
          snap="proximity"
          aria-label="最亮回覆"
          className="mt-3 min-h-0 flex-1 px-4 pb-4 [&_ol>li]:snap-start"
        >
          {!current && <p className="py-6 text-center text-xs text-muted">載入回覆中…</p>}
          {current?.error && (
            <p className="py-6 text-center text-xs text-muted">
              回覆暫時無法取得（{current.error}）
            </p>
          )}
          {current?.stale && (
            <p className="mb-2 text-[11px] text-muted">
              目前連不上虎撲，顯示 {formatDateTime(current.stale)} 取得的回覆
            </p>
          )}
          {current?.replies && (
            // 每則一列、細分隔線；內文放大一級並加行距，資訊列靠右且淡化，給的星等用小色塊。
            <ol className="divide-y divide-border/40">
              {current.replies.map((r, i) => {
                const stars = Math.round(r.score / 2);
                return (
                  <li key={i} className="py-3 first:pt-0">
                    <p className="text-sm leading-relaxed break-words text-foreground/90">
                      {r.text}
                    </p>
                    <p className="mt-1.5 flex items-center gap-3 text-[11px] text-muted tabular-nums">
                      {/* 色塊位置固定保留：沒評分的回覆顯示「未評」，讓按讚數與時間在每則都對齊。 */}
                      {stars > 0 ? (
                        <Tip label={`回覆者給 ${r.score} 分`} mode="float">
                          <span
                            className={`inline-block w-8 rounded-[3px] text-center font-semibold ${starTone(stars).chip}`}
                          >
                            {stars}★
                          </span>
                        </Tip>
                      ) : (
                        <span className="inline-block w-8 rounded-[3px] bg-surface-raised text-center">
                          未評
                        </span>
                      )}
                      <span className="flex items-center gap-0.5">
                        <ThumbsUp size={11} aria-hidden="true" />
                        {people(r.likes)}
                      </span>
                      {r.publishedAt && (
                        <span className="ml-auto">{formatDateTime(r.publishedAt)}</span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </ScrollArea>
      </div>
    </dialog>
  );
}

/**
 * 虎撲評分卡（ADR-046）：上方中間兩隊 Logo；五個位置左右鏡像（名字在外側、分數色塊靠中間、中間位置圖示），
 * 分數色塊依虎撲規則紅高藍低。點選手名稱開啟選手詳情（定裝照、各局發揮、前 20 則最亮回覆）。
 * 位置依名字對應本機匯入的對局（沒有時用局內選手）；對不到位置的選手排在最後、不顯示位置圖示。
 */
export function HupuScoreCard({
  item,
  scores,
  people: personByName,
}: {
  item: LiveScheduleItem;
  scores: LiveHupuScores;
  /** 小寫選手名 → 本機選手資料（位置 top/jungle/mid/bottom/support、照片、各局英雄）。 */
  people: Record<string, HupuPerson>;
}) {
  const [open, setOpen] = useState<HupuPlayerScore | null>(null);
  // 跟著系列賽頁的 Game 分頁（使用者 2026-11-06）；其他分類與 LIVE 頁為 null，顯示全場。
  const selected = useSeriesGame()?.game ?? null;
  const personOf = (p: HupuPlayerScore) => personByName[p.name.toLowerCase()] ?? null;
  const roleOf = (p: HupuPlayerScore) => personOf(p)?.role ?? null;
  const rank = (p: HupuPlayerScore) => {
    const r = roleOf(p);
    const i = r ? ROLE_ORDER.indexOf(r as (typeof ROLE_ORDER)[number]) : -1;
    return i < 0 ? 99 : i;
  };
  // 選局時只列這局有評分的選手：替補換上場時，每一列才是這局實際對位的兩人。
  const side = (team: 0 | 1) =>
    scores.players
      .filter((p) => p.team === team && hupuScoreAt(p, selected) !== null)
      .sort((a, b) => rank(a) - rank(b));
  const left = side(0);
  const right = side(1);
  const rows = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => ({
    a: left[i] ?? null,
    b: right[i] ?? null,
  }));
  const status = scores.stale
    ? `；目前連不上虎撲，顯示 ${formatDateTime(scores.fetchedAt)} 取得的資料`
    : "";

  return (
    <section aria-label="虎撲評分">
      {/* 小標放卡片外，和右欄其他區塊同格式（使用者 2026-11-06）；標誌可點開虎撲評分頁。 */}
      <h2 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
        <Tip
          label={`虎撲評分 · ${scores.title}（社群評分，滿分 10；點選手名稱看各局與熱門回覆；不納入模型）${status}`}
          mode="float"
          className="shrink-0"
        >
          <a
            href={scores.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="在虎撲開啟評分頁"
            className="inline-flex hover:text-foreground"
          >
            <HupuMark />
          </a>
        </Tip>
        Hupu Ratings<span className="section-sub">虎撲評分</span>
      </h2>
      <div className="rounded-xl bg-surface p-4">
        {/* 和下方評分列同一組欄線：Logo 放在固定寬的欄位裡，才會正好置中在各自的評分方塊上方（使用者 2026-11-06）。 */}
        <div className="grid grid-cols-[minmax(0,1fr)_1rem_minmax(0,1fr)] items-center gap-1.5 text-muted">
          <div className="flex items-center justify-between gap-1.5">
            {/* 標明分數的範圍：切換 Game 時看得出這張卡也換了。 */}
            <span aria-live="polite" className="min-w-0 truncate text-[11px] tabular-nums">
              {selected === null ? "Series" : `Game ${selected}`}
            </span>
            <span className={`flex justify-center ${SCORE_WIDTH}`}>
              <LiveTeamLogo src={httpsImage(item.teams[0].image)} size={18} />
            </span>
          </div>
          <span />
          <span className={`flex justify-center ${SCORE_WIDTH}`}>
            <LiveTeamLogo src={httpsImage(item.teams[1].image)} size={18} />
          </span>
        </div>
        {rows.length === 0 && (
          <p className="mt-3 text-center text-xs text-muted">No ratings for Game {selected}</p>
        )}
        <ul className="mt-3 space-y-2 empty:hidden">
          {rows.map(({ a, b }, i) => {
            const role = (a && roleOf(a)) ?? (b && roleOf(b));
            return (
              <li
                key={`${a?.name}-${b?.name}-${i}`}
                className="grid grid-cols-[minmax(0,1fr)_1rem_minmax(0,1fr)] items-center gap-1.5"
              >
                <Side p={a} other={b} game={selected} align="left" onOpen={setOpen} />
                {role ? (
                  <Tip label={ROLE_LABEL[role] ?? role} mode="float">
                    <RoleIcon role={role === "bottom" ? "bot" : role} size={14} />
                  </Tip>
                ) : (
                  <span />
                )}
                <Side p={b} other={a} game={selected} align="right" onOpen={setOpen} />
              </li>
            );
          })}
        </ul>
      </div>
      {open && (
        <PlayerDialog
          key={`${open.team}:${open.name}`}
          player={open}
          initialGame={selected}
          person={personOf(open)}
          teamLogo={httpsImage(item.teams[open.team].image)}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}
