"use client";

import { SearchToggle } from "@/features/common/search-toggle";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Download,
  LoaderCircle,
  ListOrdered,
  Pencil,
  Plus,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { FilterMenu } from "@/features/common/filter-menu";
import { popIn } from "@/features/common/pop-motion";
import { ScrollArea } from "@/features/common/scroll-area";
import { InfoTip, SubTip, Tip } from "@/features/common/tip";
import {
  createTierListAction,
  deleteTierListAction,
  importTierListAction,
  saveTierListAction,
} from "@/app/tier/actions";
import { LitImage } from "@/features/catalog/lit-image";
import { championImageUrl } from "@/lib/catalog/images";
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

/**
 * 自訂 Tier 表編輯器（使用者 2026-11-08 重新設計，比照系統 Tier 的版面）：
 * 一排工具列（Auto／Custom、表單切換、表名、狀態、圖示動作），Tier 列在一張淡底卡片裡以細線分隔、
 * 等級欄淡色底；英雄只放圖示（名稱懸停），列的操作只在懸停該列時出現；英雄池標題在卡片外、與工具列切齊。
 */
export function TierEditor({
  initial,
  lists,
  champions,
  tabs,
  meta,
}: {
  initial: TierList;
  lists: Array<{ id: string; name: string }>;
  champions: ChampionChipData[];
  /** Auto／Custom 分頁：與工具列併成同一排（同系統 Tier）。 */
  tabs?: ReactNode;
  /** 資料模式與版本（dataMode 一律可見）。 */
  meta: string;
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
  /** 改名：平常只顯示表名，點了才換成輸入框（使用者 2026-11-08）；null 表示不在編輯。 */
  const [editingName, setEditingName] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editingName === null || !nameInput.current) return;
    if (document.activeElement !== nameInput.current) {
      nameInput.current.focus();
      nameInput.current.select();
      popIn(nameInput.current);
    }
  }, [editingName]);
  const commitName = () => {
    const name = editingName?.trim();
    if (name) setList((l) => ({ ...l, name }));
    setEditingName(null);
  };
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

  /** 英雄格：只放圖示，名稱懸停才出現（UI_DESIGN 第 11 條）；可拖曳、可用數字鍵移動。 */
  function chip(id: string, tierId: string | null, index: number, size = 40) {
    const c = byId.get(id);
    const label = c?.name ?? `#${id}`;
    return (
      <li key={id} {...dropHandlers(tierId, index)}>
        <Tip label={label} mode="float">
          <button
            type="button"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TYPE, id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onKeyDown={(e) => onChipKey(e, id)}
            aria-label={label}
            aria-describedby="tier-keyboard-help"
            className="lit-host flex cursor-grab rounded-md active:cursor-grabbing"
          >
            {c ? (
              <LitImage
                src={championImageUrl(c.version, c.image)}
                label={c.name}
                size={size}
                className="bp-lit rounded-md"
              />
            ) : (
              <span
                className="flex items-center justify-center rounded-md bg-surface-raised text-xs text-muted"
                style={{ width: size, height: size }}
              >
                ?
              </span>
            )}
          </button>
        </Tip>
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

  const keyHelp = `拖曳英雄到 Tier 列；或選取英雄後按數字鍵 1–${Math.min(9, list.tiers.length)} 移到對應 Tier、按 0 放回英雄池。變更會自動儲存。`;
  const createList = () =>
    startTransition(async () => {
      const id = await createTierListAction("新的 Tier 表");
      router.push(`/tier?view=custom&list=${id}`);
    });
  const deleteList = () => {
    if (!window.confirm(`刪除「${list.name}」？此動作無法復原。`)) return;
    startTransition(async () => {
      await deleteTierListAction(list.id);
      router.push("/tier?view=custom");
    });
  };

  return (
    // 寬螢幕兩欄：第一排工具列｜英雄池標題切齊，第二排 Tier 卡片｜英雄池卡片（UI_DESIGN 第 23 條）。
    <div className="grid gap-x-6 gap-y-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-wrap items-center gap-3 xl:col-start-1 xl:row-start-1">
        {tabs}
        {tabs && <span aria-hidden="true" className="h-4 v-rule" />}
        <FilterMenu
          label="Tier list"
          icon={<ListOrdered size={14} aria-hidden="true" />}
          plain
          items={lists.map((l) => ({
            key: l.id,
            label: l.id === list.id ? list.name : l.name,
            href: `/tier?view=custom&list=${l.id}`,
            active: l.id === list.id,
          }))}
        />
        {/* 表名：平常只有文字，點了才跑出鉛筆與輸入框；Enter 或點別處儲存、Esc 取消。 */}
        {editingName === null ? (
          <Tip label="Rename" mode="float">
            <button
              type="button"
              onClick={() => setEditingName(list.name)}
              className="flex h-8 items-center gap-1.5 text-sm hover-glow"
            >
              <span className="max-w-64 truncate">{list.name}</span>
              <span className="sr-only">（重新命名）</span>
            </button>
          </Tip>
        ) : (
          // 鉛筆圖示只在修改時出現（使用者 2026-11-12：點擊才跳出修改 ICON）。
          <label className="flex items-center gap-1.5">
            <Pencil size={13} aria-hidden="true" className="shrink-0 text-muted" />
            <span className="sr-only">Tier 表名稱</span>
            <input
              ref={nameInput}
              value={editingName}
              maxLength={40}
              onChange={(e) => setEditingName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commitName();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setEditingName(null);
                }
              }}
              className="h-8 w-60 rounded-md bg-surface px-2.5 text-sm text-foreground outline-none"
            />
          </label>
        )}
        <span className="ml-auto flex items-center gap-2 text-xs text-muted">
          {/* 儲存狀態與資料模式改成圖示、懸停說明（使用者 2026-11-12）；失敗仍顯示紅字，要立刻看到。
              資料模式圖示一直可見（AGENTS 第 4 條），文字細節收進懸停。 */}
          <span role="status" className="flex items-center tabular-nums">
            {save.kind === "saving" && (
              <Tip label="Saving…" mode="float" align="right">
                <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                <span className="sr-only">Saving…</span>
              </Tip>
            )}
            {save.kind === "saved" && (
              <Tip label={`Saved ${formatDateTime(save.at)}`} mode="float" align="right" focusable>
                <CircleCheck size={14} className="text-win/80" aria-hidden="true" />
              </Tip>
            )}
            {save.kind === "error" && <span className="text-loss">儲存失敗：{save.message}</span>}
          </span>
          <span aria-hidden="true" className="h-3.5 v-rule" />
          <Tip label={meta} mode="float" align="right" focusable>
            {/* 版本資訊用標籤圖示，與全站版本切換相同（使用者 2026-11-12：換一個 ICON）。 */}
            <Tag size={14} aria-hidden="true" />
          </Tip>
          <InfoTip label={keyHelp} align="right" />
          <span aria-hidden="true" className="h-3.5 v-rule" />
          <span className="-mr-1 flex items-center">
            <Action label="New list" onClick={createList}>
              <Plus size={16} />
            </Action>
            <Action label="Export" onClick={exportFile}>
              <Download size={16} />
            </Action>
            <Tip label="Import" mode="float" align="right">
              <label className="flex size-8 cursor-pointer items-center justify-center rounded-md hover-glow hover:text-foreground">
                <Upload size={16} aria-hidden="true" />
                <span className="sr-only">Import</span>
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
            </Tip>
            <Action label="Delete list" onClick={deleteList} danger>
              <Trash2 size={16} />
            </Action>
          </span>
        </span>
      </div>

      {/* 英雄池標題：在卡片外，與工具列同一排（側欄標題規則）。 */}
      <div className="flex h-9 items-center gap-2 xl:col-start-2 xl:row-start-1">
        <h2
          id="pool-heading"
          className="section-label flex items-center gap-1.5 text-sm text-muted"
        >
          Pool
          <SubTip label="還沒放進 Tier 的英雄；拖回這裡或按 0 移出 Tier">英雄池</SubTip>
          <span className="text-xs tabular-nums">{pool.length}</span>
        </h2>
        {/* 副標右側細線延伸到搜尋前（使用者 2026-11-08）。 */}
        <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-border" />
        <span>
          <SearchToggle
            value={query}
            onChange={setQuery}
            label="Search pool"
            placeholder="Search pool"
            width="w-32"
          />
        </span>
      </div>

      <div className="space-y-3 xl:col-start-1 xl:row-start-2">
        {(importPreview || importError) && (
          <div role="alert" className="rounded-xl bg-surface/60 px-4 py-3 text-sm">
            {importError ? (
              <p className="text-loss">{importError}</p>
            ) : (
              importPreview && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-foreground/85">
                    匯入「{importPreview.list.name}」：{importPreview.list.tiers.length} 個 Tier、
                    {importPreview.list.tiers.reduce((n, t) => n + t.championIds.length, 0)} 位英雄
                    {importPreview.removed.length > 0 &&
                      `（${importPreview.removed.length} 位不在目前版本，將略過）`}
                    ，會另存為新的一份。
                  </p>
                  <span className="ml-auto flex gap-1">
                    <TextButton
                      onClick={() =>
                        startTransition(async () => {
                          const result = await importTierListAction(importPreview.list);
                          setImportPreview(null);
                          if (result.ok) router.push(`/tier?view=custom&list=${result.id}`);
                          else setImportError(result.error);
                        })
                      }
                    >
                      確認匯入
                    </TextButton>
                    <TextButton onClick={() => setImportPreview(null)} muted>
                      取消
                    </TextButton>
                  </span>
                </div>
              )
            )}
          </div>
        )}
        <p id="tier-keyboard-help" className="sr-only">
          {keyHelp}
        </p>
        <p className="sr-only" aria-live="polite">
          {announce}
        </p>

        {/* Tier 列：一張淡底卡片，列間細線，等級欄淡色底（同系統 Tier，使用者 2026-11-05 選定的版面）。 */}
        <div className="overflow-hidden rounded-xl bg-surface/50">
          <ol>
            {list.tiers.map((t, i) => (
              <li
                key={t.id}
                className="group/tier flex min-h-[3.75rem] border-t border-foreground/14 first:border-t-0"
                {...dropHandlers(t.id)}
              >
                <div
                  className="flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 py-2"
                  style={{ backgroundColor: `color-mix(in srgb, ${t.color} 10%, transparent)` }}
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
                    className="w-full bg-transparent text-center text-lg font-bold outline-none"
                    style={{ color: t.color }}
                  />
                  {i < 9 && (
                    <span aria-hidden="true" className="text-[0.625rem] text-muted/70 tabular-nums">
                      {i + 1}
                    </span>
                  )}
                </div>
                <ul className="flex flex-1 flex-wrap content-start items-center gap-1.5 px-3 py-2.5">
                  {t.championIds.map((id, idx) => chip(id, t.id, idx))}
                  {t.championIds.length === 0 && (
                    <li className="text-xs text-muted/60">Drop champions here</li>
                  )}
                </ul>
                {/* 列的操作：平常隱藏，懸停該列或鍵盤移到列內時才出現。 */}
                <div className="flex shrink-0 items-center gap-0.5 pr-2 text-muted opacity-0 transition-opacity group-focus-within/tier:opacity-100 group-hover/tier:opacity-100">
                  <Action
                    label="Move up"
                    onClick={() => setList((l) => moveTier(l, t.id, -1))}
                    disabled={i === 0}
                  >
                    <ChevronUp size={15} />
                  </Action>
                  <Action
                    label="Move down"
                    onClick={() => setList((l) => moveTier(l, t.id, 1))}
                    disabled={i === list.tiers.length - 1}
                  >
                    <ChevronDown size={15} />
                  </Action>
                  <Action
                    label="Color"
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
                      className="block size-3 rounded-full"
                      style={{ backgroundColor: t.color }}
                    />
                  </Action>
                  <Action
                    label="Remove tier"
                    onClick={() => setList((l) => removeTier(l, t.id))}
                    disabled={list.tiers.length <= 1}
                    danger
                  >
                    <X size={15} />
                  </Action>
                </div>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => setList((l) => addTier(l))}
            disabled={list.tiers.length >= 20}
            className="flex w-full items-center justify-center gap-1.5 border-t border-foreground/14 py-2.5 text-xs text-muted hover-glow hover:text-foreground disabled:opacity-40"
          >
            <Plus size={14} aria-hidden="true" />
            Tier
          </button>
        </div>
      </div>

      {/* 英雄池卡片：寬螢幕時黏在右側，清單在站內捲動區內捲動。 */}
      <section
        aria-labelledby="pool-heading"
        className="rounded-xl bg-surface/50 p-3 xl:sticky xl:top-20 xl:col-start-2 xl:row-start-2 xl:self-start"
        {...dropHandlers(null)}
      >
        <div role="group" aria-label="職業篩選" className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {[null, ...tags].map((t) => (
            <button
              key={t ?? "all"}
              type="button"
              aria-pressed={tag === t}
              onClick={() => setTag(t)}
              className={tag === t ? "glow-on" : "text-muted hover:text-foreground"}
            >
              {t ?? "All"}
            </button>
          ))}
        </div>
        <ScrollArea
          as="ul"
          snap={false}
          className="mt-3 flex max-h-[65vh] flex-wrap content-start gap-1.5"
        >
          {pool.map((c, i) => chip(c.id, null, i, 36))}
        </ScrollArea>
        {pool.length === 0 && <p className="mt-3 text-xs text-muted">No champions left.</p>}
      </section>
    </div>
  );
}

/** 圖示動作按鈕：無框，名稱懸停浮出（UI_DESIGN 第 11、13 條）；危險動作懸停變紅。 */
function Action({
  label,
  onClick,
  disabled,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <Tip label={label} mode="float" align="right">
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
        className={`flex size-8 items-center justify-center rounded-md hover-glow disabled:pointer-events-none disabled:opacity-30 ${danger ? "hover:text-loss" : "hover:text-foreground"}`}
      >
        {children}
      </button>
    </Tip>
  );
}

function TextButton({
  children,
  onClick,
  muted = false,
}: {
  children: ReactNode;
  onClick: () => void;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-2.5 py-1 text-sm hover-glow ${muted ? "text-muted hover:text-foreground" : "glow-on"}`}
    >
      {children}
    </button>
  );
}
