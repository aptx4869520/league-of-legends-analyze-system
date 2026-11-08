"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { GameImage } from "@/features/catalog/game-image";
import { ExpandPanel } from "@/features/common/expand-panel";
import {
  CalendarRange,
  Crown,
  Gamepad2,
  RotateCcw,
  SlidersHorizontal,
  User,
  X,
} from "@/features/common/icons";
import { popIn } from "@/features/common/pop-motion";
import { ScrollArea } from "@/features/common/scroll-area";
import { Tip } from "@/features/common/tip";

export type ProFilterOption = { id: string; name: string; image?: string };

/** 不畫邊框，靠底色與聚焦時變亮表示可輸入；原生的數字箭頭拿掉、日曆圖示調淡。 */
const FIELD =
  "h-7 min-w-0 rounded-full bg-foreground/[0.06] px-3 text-xs tabular-nums outline-none transition-colors placeholder:text-muted hover:bg-foreground/[0.09] focus:bg-foreground/[0.12] [appearance:textfield] [&::-webkit-calendar-picker-indicator]:opacity-50 [&::-webkit-calendar-picker-indicator]:hover:opacity-90 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function Group({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <Tip label={label} mode="float" nowrap>
        <span className="flex size-5 items-center justify-center text-muted">{icon}</span>
      </Tip>
      {children}
    </div>
  );
}

/** 可輸入搜尋的選單：比原生 datalist 好看，也能放英雄頭像。 */
function Combo({
  label,
  placeholder,
  options,
  value,
  onPick,
}: {
  label: string;
  placeholder: string;
  options: readonly ProFilterOption[];
  value: string;
  onPick: (id: string) => void;
}) {
  const selected = options.find((o) => o.id === value)?.name ?? "";
  const [text, setText] = useState(selected);
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLElement>(null);
  const listId = useId();
  useEffect(() => {
    if (open && listRef.current) popIn(listRef.current);
  }, [open]);
  const q = text.trim().toLowerCase();
  const matches = (
    q && q !== selected.toLowerCase()
      ? options.filter((o) => o.name.toLowerCase().includes(q))
      : options
  ).slice(0, 40);
  const choose = (o: ProFilterOption) => {
    setText(o.name);
    setOpen(false);
    if (o.id !== value) onPick(o.id);
  };
  const clear = () => {
    setText("");
    setOpen(false);
    if (value) onPick("");
  };
  return (
    <div className="relative">
      <input
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          // 沒選定就離開：回到目前的值；清空代表取消這個條件。
          if (text.trim() === "") clear();
          else setText(selected);
        }}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && matches[0]) choose(matches[0]);
          if (e.key === "Escape") setOpen(false);
        }}
        className={`${FIELD} w-36 ${value ? "pr-7" : ""}`}
      />
      {value && (
        <button
          type="button"
          aria-label={`清除${label}`}
          // 按下時輸入框不要先失焦，不然會先跑一次失焦的還原。
          onMouseDown={(e) => e.preventDefault()}
          onClick={clear}
          className="absolute top-1/2 right-2 -translate-y-1/2 text-muted hover:text-foreground"
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}
      {open && matches.length > 0 && (
        <ScrollArea
          as="ul"
          id={listId}
          ref={listRef}
          role="listbox"
          aria-label={label}
          className="absolute top-full left-0 z-40 mt-1 max-h-64 w-52 rounded-lg bg-surface-raised p-1 shadow-lg"
        >
          {matches.map((o) => (
            <li key={o.id} role="option" aria-selected={o.id === value}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs ${
                  o.id === value ? "glow-on" : "text-muted hover:text-foreground"
                }`}
              >
                {o.image && <GameImage src={o.image} alt="" label={o.name} size={20} />}
                <span className="truncate">{o.name}</span>
              </button>
            </li>
          ))}
        </ScrollArea>
      )}
    </div>
  );
}

/**
 * 次要篩選（時間、場數、英雄、選手）：一個圖示整排展開收合，放在篩選列下一行（使用者 2026-11-07）。
 * 展開後不會因為點別處收起來；有設定條件時預設展開，看得到正在篩什麼。
 * 每個條件改完就換頁，結果都在網址上。`params` 是網址上其他要保留的條件。
 */
export function ProMoreFilters({
  basePath,
  params,
  values,
  active,
  champions,
  players,
}: {
  basePath: string;
  params: Record<string, string>;
  values: { from: string; to: string; min: string; champ: string; player: string };
  active: number;
  champions: readonly ProFilterOption[];
  players: readonly ProFilterOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(active > 0);
  const [minText, setMinText] = useState(values.min);
  // 重設時讓輸入框回到空的。
  const [resetKey, setResetKey] = useState(0);

  const go = (next: Partial<typeof values>) => {
    const merged = { ...params, ...values, ...next };
    const q = new URLSearchParams(
      Object.entries(merged).filter(([, v]) => v !== "") as Array<[string, string]>,
    ).toString();
    router.push(q ? `${basePath}?${q}` : basePath, { scroll: false });
  };
  const commitMin = () => {
    if (minText !== values.min) go({ min: minText });
  };

  return (
    <>
      <Tip label="More Filters" mode="float">
        <button
          type="button"
          aria-expanded={open}
          aria-label={active > 0 ? `更多篩選，已設定 ${active} 項` : "更多篩選"}
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs tabular-nums transition-colors duration-300 ${
            active > 0 || open ? "glow-on" : "text-muted hover:text-foreground"
          }`}
        >
          <SlidersHorizontal
            size={14}
            aria-hidden="true"
            className={`transition-transform duration-300 ${open ? "rotate-90" : ""}`}
          />
        </button>
      </Tip>
      <ExpandPanel open={open} axis="y" className="order-last basis-full">
        <div
          key={resetKey}
          role="group"
          aria-label="更多篩選"
          className="flex flex-wrap items-center gap-x-5 gap-y-2"
        >
          <Group icon={<Gamepad2 size={14} aria-hidden="true" />} label="Min Games">
            <input
              type="number"
              min={1}
              inputMode="numeric"
              placeholder="Min"
              aria-label="最少場數"
              value={minText}
              onChange={(e) => setMinText(e.target.value)}
              onBlur={commitMin}
              onKeyDown={(e) => e.key === "Enter" && commitMin()}
              className={`${FIELD} w-16 text-center`}
            />
          </Group>
          {champions.length > 0 && (
            <Group icon={<Crown size={14} aria-hidden="true" />} label="Champion">
              <Combo
                label="英雄"
                placeholder="Champion"
                options={champions}
                value={values.champ}
                onPick={(id) => go({ champ: id })}
              />
            </Group>
          )}
          {players.length > 0 && (
            <Group icon={<User size={14} aria-hidden="true" />} label="Pro Player">
              <Combo
                label="職業選手"
                placeholder="Pro Player"
                options={players}
                value={values.player}
                onPick={(id) => go({ player: id })}
              />
            </Group>
          )}
          <Group icon={<CalendarRange size={14} aria-hidden="true" />} label="Date">
            <input
              type="date"
              aria-label="開始日期"
              defaultValue={values.from}
              onChange={(e) => go({ from: e.target.value })}
              className={`${FIELD} w-32 ${values.from ? "" : "text-muted"}`}
            />
            <span className="text-xs text-muted">–</span>
            <input
              type="date"
              aria-label="結束日期"
              defaultValue={values.to}
              onChange={(e) => go({ to: e.target.value })}
              className={`${FIELD} w-32 ${values.to ? "" : "text-muted"}`}
            />
          </Group>
          {active > 0 && (
            <Tip label="Reset" mode="float">
              <button
                type="button"
                aria-label="清除這些條件"
                onClick={() => {
                  setMinText("");
                  setResetKey((v) => v + 1);
                  go({ from: "", to: "", min: "", champ: "", player: "" });
                }}
                className="flex size-6 items-center justify-center text-muted hover:text-foreground"
              >
                <RotateCcw size={14} aria-hidden="true" />
              </button>
            </Tip>
          )}
        </div>
      </ExpandPanel>
    </>
  );
}
