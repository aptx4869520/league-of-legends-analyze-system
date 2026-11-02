"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  createTierListAction,
  deleteTierListAction,
  importTierListAction,
  saveTierListAction,
} from "@/app/tier/actions";
import { GameImage } from "@/features/catalog/game-image";
import { championImageUrl } from "@/lib/catalog/images";
import { CHAMPION_TAG_LABELS } from "@/lib/catalog/labels";
import { formatDateTime } from "@/lib/format";
import {
  addTier,
  moveChampion,
  moveTier,
  pruneUnknown,
  removeTier,
  TIER_COLORS,
  tierListFileSchema,
  updateTier,
  type TierList,
} from "@/lib/tier/tier-list";

export interface ChampionChipData {
  id: string;
  name: string;
  slug: string;
  image: string;
  version: string;
  tags: string[];
}

type SaveState =
  { kind: "saved"; at: string } | { kind: "saving" } | { kind: "error"; message: string };

const DRAG_TYPE = "application/x-champion-id";

export function TierEditor({
  initial,
  lists,
  champions,
}: {
  initial: TierList;
  lists: Array<{ id: string; name: string }>;
  champions: ChampionChipData[];
}) {
  const router = useRouter();
  const [list, setList] = useState(initial);
  const [save, setSave] = useState<SaveState>({ kind: "saved", at: initial.updatedAt });
  const [, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{ list: TierList; removed: string[] } | null>(
    null,
  );
  const [importError, setImportError] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const firstRender = useRef(true);

  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const placed = new Set(list.tiers.flatMap((t) => t.championIds));
  const tags = useMemo(() => [...new Set(champions.flatMap((c) => c.tags))].sort(), [champions]);
  const q = query.trim().toLowerCase();
  const pool = champions.filter(
    (c) =>
      !placed.has(c.id) &&
      (!tag || c.tags.includes(tag)) &&
      (!q || c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q)),
  );

  // 自動儲存：最後一次變更 600ms 後送出。
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const timer = setTimeout(() => {
      startTransition(async () => {
        setSave({ kind: "saving" });
        const result = await saveTierListAction(list);
        setSave(
          result.ok
            ? { kind: "saved", at: result.updatedAt }
            : { kind: "error", message: result.error },
        );
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [list]);

  function move(championId: string, tierId: string | null, index?: number) {
    setList((l) => moveChampion(l, championId, tierId, index));
    const name = byId.get(championId)?.name ?? championId;
    const label = tierId ? list.tiers.find((t) => t.id === tierId)?.label : "英雄池";
    setAnnounce(`${name} 移到 ${label}`);
  }

  function onChipKey(e: React.KeyboardEvent, championId: string) {
    if (/^[1-9]$/.test(e.key)) {
      const tier = list.tiers[Number(e.key) - 1];
      if (tier) {
        e.preventDefault();
        move(championId, tier.id);
      }
    } else if (e.key === "0" || e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      move(championId, null);
    }
  }

  function dropHandlers(tierId: string | null, index?: number) {
    return {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault();
      },
      onDrop: (e: React.DragEvent) => {
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        move(id, tierId, index);
      },
    };
  }

  function chip(id: string, tierId: string | null, index: number) {
    const c = byId.get(id);
    const label = c?.name ?? `#${id}`;
    return (
      <li key={id} {...dropHandlers(tierId, index)}>
        <button
          type="button"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_TYPE, id);
            e.dataTransfer.effectAllowed = "move";
          }}
          onKeyDown={(e) => onChipKey(e, id)}
          aria-describedby="tier-keyboard-help"
          title={`${label}（按 1–${Math.min(9, list.tiers.length)} 移到對應 Tier，0 放回英雄池）`}
          className="flex w-16 cursor-grab flex-col items-center gap-1 rounded p-1 text-center active:cursor-grabbing"
        >
          {c ? (
            <GameImage src={championImageUrl(c.version, c.image)} alt="" label={c.name} size={44} />
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded bg-surface-raised text-xs text-muted">
              ?
            </span>
          )}
          <span className="w-full truncate text-xs">{label}</span>
        </button>
      </li>
    );
  }

  function exportFile() {
    const file = { format: "lol-analyze/tier-list", formatVersion: 1, tierList: list };
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tier-${list.name}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function readImport(file: File) {
    setImportError(null);
    setImportPreview(null);
    try {
      const parsed = tierListFileSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        setImportError(`檔案格式不符：${parsed.error.issues[0]?.message ?? ""}`);
        return;
      }
      setImportPreview(pruneUnknown(parsed.data.tierList, new Set(byId.keys())));
    } catch {
      setImportError("不是有效的 JSON 檔");
    }
  }

  return (
    <div>
      {/* 工具列：切換、新增、改名、刪除、匯出入 */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="tier-list-select">
          選擇 Tier 表
        </label>
        <select
          id="tier-list-select"
          value={list.id}
          onChange={(e) => router.push(`/tier?list=${e.target.value}`)}
          className="h-9 rounded-md border border-border bg-surface px-2 text-sm"
        >
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="tier-list-name">
          Tier 表名稱
        </label>
        <input
          id="tier-list-name"
          value={list.name}
          maxLength={40}
          onChange={(e) => setList((l) => ({ ...l, name: e.target.value || l.name }))}
          className="h-9 w-48 rounded-md border border-border bg-surface px-2 text-sm"
        />
        <ToolButton
          onClick={() =>
            startTransition(async () => {
              const id = await createTierListAction("新的 Tier 表");
              router.push(`/tier?list=${id}`);
            })
          }
        >
          新增
        </ToolButton>
        <ToolButton onClick={exportFile}>匯出</ToolButton>
        <label className="inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-3 text-sm text-muted hover:text-foreground focus-within:outline focus-within:outline-2 focus-within:outline-accent">
          匯入
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void readImport(f);
              e.target.value = "";
            }}
          />
        </label>
        <ToolButton
          danger
          onClick={() => {
            if (!window.confirm(`刪除「${list.name}」？此動作無法復原。`)) return;
            startTransition(async () => {
              await deleteTierListAction(list.id);
              router.push("/tier");
            });
          }}
        >
          刪除
        </ToolButton>
        <span role="status" className="ml-auto text-xs text-muted">
          {save.kind === "saving" && "儲存中…"}
          {save.kind === "saved" && `已儲存 ${formatDateTime(save.at)}`}
          {save.kind === "error" && <span className="text-loss">儲存失敗：{save.message}</span>}
        </span>
      </div>

      {(importPreview || importError) && (
        <div role="alert" className="mt-3 rounded-md border border-border bg-surface p-3 text-sm">
          {importError ? (
            <p className="text-loss">{importError}</p>
          ) : (
            importPreview && (
              <div className="flex flex-wrap items-center gap-3">
                <p>
                  匯入「{importPreview.list.name}」：{importPreview.list.tiers.length} 個 Tier、
                  {importPreview.list.tiers.reduce((n, t) => n + t.championIds.length, 0)} 位英雄
                  {importPreview.removed.length > 0 &&
                    `（${importPreview.removed.length} 位不在目前版本，將略過）`}
                  ，會另存為新的一份。
                </p>
                <ToolButton
                  onClick={() =>
                    startTransition(async () => {
                      const result = await importTierListAction(importPreview.list);
                      setImportPreview(null);
                      if (result.ok) router.push(`/tier?list=${result.id}`);
                      else setImportError(result.error);
                    })
                  }
                >
                  確認匯入
                </ToolButton>
                <ToolButton onClick={() => setImportPreview(null)}>取消</ToolButton>
              </div>
            )
          )}
        </div>
      )}

      <p id="tier-keyboard-help" className="mt-3 text-xs text-muted">
        拖曳英雄到 Tier 列；或選取英雄後按數字鍵 1–9 移到對應 Tier、按 0 放回英雄池。
      </p>
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>

      <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Tier 列 */}
        <ol className="space-y-2">
          {list.tiers.map((t, i) => (
            <li
              key={t.id}
              className="flex min-h-[4.5rem] rounded-lg border border-border bg-surface"
              {...dropHandlers(t.id)}
            >
              <div
                className="flex w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-l-lg p-2"
                style={{ backgroundColor: `${t.color}26`, borderLeft: `4px solid ${t.color}` }}
              >
                <label className="sr-only" htmlFor={`tier-label-${t.id}`}>
                  第 {i + 1} 列名稱
                </label>
                <input
                  id={`tier-label-${t.id}`}
                  value={t.label}
                  maxLength={12}
                  onChange={(e) =>
                    setList((l) => updateTier(l, t.id, { label: e.target.value || t.label }))
                  }
                  className="w-full bg-transparent text-center text-xl font-bold"
                  style={{ color: t.color }}
                />
                <span className="text-[0.65rem] text-muted">按 {i < 9 ? i + 1 : "—"}</span>
              </div>
              <ul className="flex flex-1 flex-wrap content-start gap-1 p-2">
                {t.championIds.map((id, idx) => chip(id, t.id, idx))}
                {t.championIds.length === 0 && (
                  <li className="self-center px-2 text-xs text-muted">拖曳英雄到這裡</li>
                )}
              </ul>
              <div className="grid shrink-0 grid-cols-2 content-center gap-1 p-2">
                <IconButton
                  label={`${t.label} 上移`}
                  onClick={() => setList((l) => moveTier(l, t.id, -1))}
                  disabled={i === 0}
                >
                  ↑
                </IconButton>
                <IconButton
                  label={`${t.label} 下移`}
                  onClick={() => setList((l) => moveTier(l, t.id, 1))}
                  disabled={i === list.tiers.length - 1}
                >
                  ↓
                </IconButton>
                <IconButton
                  label={`${t.label} 換顏色`}
                  onClick={() =>
                    setList((l) =>
                      updateTier(l, t.id, {
                        color:
                          TIER_COLORS[
                            (TIER_COLORS.indexOf(t.color as (typeof TIER_COLORS)[number]) + 1) %
                              TIER_COLORS.length
                          ],
                      }),
                    )
                  }
                >
                  <span
                    aria-hidden="true"
                    className="block h-3 w-3 rounded-full"
                    style={{ backgroundColor: t.color }}
                  />
                </IconButton>
                <IconButton
                  label={`刪除 ${t.label}`}
                  onClick={() => setList((l) => removeTier(l, t.id))}
                  disabled={list.tiers.length <= 1}
                >
                  ×
                </IconButton>
              </div>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => setList((l) => addTier(l))}
              disabled={list.tiers.length >= 20}
              className="w-full rounded-lg border border-dashed border-border py-3 text-sm text-muted hover:text-foreground disabled:opacity-40"
            >
              ＋ 新增 Tier
            </button>
          </li>
        </ol>

        {/* 英雄池 */}
        <section
          aria-labelledby="pool-heading"
          className="rounded-lg border border-border bg-surface p-3"
          {...dropHandlers(null)}
        >
          <h2 id="pool-heading" className="text-sm text-muted">
            英雄池 <span className="tabular-nums">（{pool.length}）</span>
          </h2>
          <label className="sr-only" htmlFor="pool-search">
            搜尋英雄池
          </label>
          <input
            id="pool-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋"
            className="mt-2 h-8 w-full rounded-md border border-border bg-background px-2 text-sm placeholder:text-muted"
          />
          <div role="group" aria-label="職業篩選" className="mt-2 flex flex-wrap gap-1">
            {[null, ...tags].map((t) => (
              <button
                key={t ?? "all"}
                type="button"
                aria-pressed={tag === t}
                onClick={() => setTag(t)}
                className={`rounded-full px-2 py-0.5 text-xs ${tag === t ? "bg-foreground text-background" : "border border-border text-muted"}`}
              >
                {t ? (CHAMPION_TAG_LABELS[t] ?? t) : "全部"}
              </button>
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-1">{pool.map((c, i) => chip(c.id, null, i))}</ul>
          {pool.length === 0 && <p className="mt-3 text-xs text-muted">沒有未分類的英雄。</p>}
        </section>
      </div>
    </div>
  );
}

function ToolButton({
  children,
  onClick,
  danger = false,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-9 rounded-md border border-border px-3 text-sm ${danger ? "text-loss" : "text-muted hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-6 w-6 items-center justify-center rounded text-xs text-muted hover:bg-surface-raised hover:text-foreground disabled:opacity-30"
    >
      {children}
    </button>
  );
}
