"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { CalendarRange } from "@/features/common/icons";
import { popIn } from "@/features/common/pop-motion";
import { SearchToggle } from "@/features/common/search-toggle";
import { Tip } from "@/features/common/tip";
import { BP_STORAGE_KEY } from "@/lib/draft/simulator";

export interface RecordTeamOption {
  id: string;
  code: string;
  name: string;
  logo: string | null;
}

const FIELD =
  "h-7 min-w-0 rounded-full bg-foreground/[0.06] px-3 text-xs tabular-nums outline-none transition-colors placeholder:text-muted hover:bg-foreground/[0.09] focus:bg-foreground/[0.12] [&::-webkit-calendar-picker-indicator]:opacity-50 [&::-webkit-calendar-picker-indicator]:hover:opacity-90";

/** 改一個網址參數（空字串＝刪掉），留在 Records 分頁。 */
function useGo() {
  const router = useRouter();
  const params = useSearchParams();
  return (patch: Record<string, string>, replace = false) => {
    const p = new URLSearchParams(params.toString());
    p.set("tab", "records");
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    const href = `/bp?${p.toString()}`;
    if (replace) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  };
}

/**
 * Records 載入中的骨架（使用者 2026-11-14：切到 Records 時不要先閃「選擇一支隊伍」）：
 * 摘要五格＋幾列和表格同形狀的灰塊，共用全站的掃光動畫（skeleton），內容到了直接取代。
 */
export function RecordsSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="skeleton-root mt-4">
      <div className="flex gap-8">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="flex flex-col gap-1.5">
            <span className="skeleton block h-2.5 w-16 rounded" />
            <span className="skeleton block h-5 w-12 rounded" />
            <span className="skeleton block h-1 w-20 rounded-full" />
          </span>
        ))}
      </div>
      <span className="skeleton mt-5 block h-7 w-[60rem] max-w-full rounded-md" />
      {Array.from({ length: 3 }, (_, s) => (
        <div key={s} className="mt-4 space-y-1.5">
          <span className="skeleton block h-3 w-64 rounded" />
          {Array.from({ length: 3 - (s % 2) }, (_, r) => (
            <span key={r} className="flex items-center gap-1">
              <span className="skeleton block h-5 w-40 rounded" />
              {Array.from({ length: 10 }, (_, i) => (
                <span key={i} className="skeleton block size-7 rounded" />
              ))}
              <span className="skeleton ml-3 block h-5 w-40 rounded" />
            </span>
          ))}
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}

/**
 * 沒指定隊伍時，帶入 BP 頁目前選的隊伍（模擬器存在這個瀏覽器的藍方隊名，沒有時用紅方）。
 * 判斷與換頁期間顯示骨架動態；對不到隊伍才顯示提示，讓使用者自己搜尋。
 */
export function RecordsNoTeam({
  teams,
  checkSaved,
}: {
  teams: RecordTeamOption[];
  /** 網址沒有隊伍時才去讀模擬器的隊伍；網址的隊伍不存在時直接顯示提示。 */
  checkSaved: boolean;
}) {
  const go = useGo();
  const done = useRef(false);
  const [state, setState] = useState<"checking" | "empty">(checkSaved ? "checking" : "empty");
  useEffect(() => {
    if (!checkSaved || done.current) return;
    done.current = true;
    let names: string[] = [];
    try {
      const raw = localStorage.getItem(BP_STORAGE_KEY);
      const saved = raw ? (JSON.parse(raw) as { blueName?: string; redName?: string }) : null;
      names = [saved?.blueName, saved?.redName]
        .map((n) => n?.trim().toLowerCase() ?? "")
        .filter((n) => n && n !== "blue" && n !== "red");
    } catch {
      // 讀不到存檔時改顯示提示，等使用者選。
    }
    for (const n of names) {
      const t = teams.find((x) => x.code.toLowerCase() === n || x.name.toLowerCase() === n);
      if (t) {
        go({ team: t.id }, true);
        return;
      }
    }
    // 延後一拍再切換，避免在 effect 裡同步 setState；不在 cleanup 取消（開發模式 Strict Mode 會先執行一次 cleanup，
    // 而 done 已設好、第二次 effect 不會再排程，取消了就會一直停在骨架）。
    window.setTimeout(() => setState("empty"), 0);
  });
  if (state === "checking") return <RecordsSkeleton />;
  return <p className="mt-6 text-sm text-muted">搜尋並選擇一支隊伍，查看近期對局的 BP。</p>;
}

/** 隊伍選擇：顯示目前隊伍的 Logo＋代碼，搜尋圖示點開輸入框（UI_DESIGN 原則 26），輸入後列出符合的隊伍。 */
export function RecordsTeamPicker({
  teams,
  current,
}: {
  teams: RecordTeamOption[];
  current: RecordTeamOption | null;
}) {
  const go = useGo();
  const [q, setQ] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const query = q.trim().toLowerCase();
  const matches = query
    ? teams
        .filter((t) => t.code.toLowerCase().includes(query) || t.name.toLowerCase().includes(query))
        .sort(
          (a, b) =>
            Number(b.code.toLowerCase() === query) - Number(a.code.toLowerCase() === query) ||
            a.code.localeCompare(b.code),
        )
        .slice(0, 12)
    : [];
  const open = matches.length > 0;
  useEffect(() => {
    if (open && listRef.current) popIn(listRef.current);
  }, [open]);
  const choose = (t: RecordTeamOption) => {
    setQ("");
    if (t.id !== current?.id) go({ team: t.id });
  };
  return (
    <div className="relative flex items-center gap-2">
      {current && (
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          {current.logo && <AdaptiveLogo src={current.logo} size={18} />}
          {current.code}
        </span>
      )}
      <SearchToggle
        value={q}
        onChange={setQ}
        label="搜尋隊伍"
        placeholder="Team"
        width="w-28"
        onEnter={() => matches[0] && choose(matches[0])}
      />
      {open && (
        <ul
          ref={listRef}
          className="absolute top-full left-0 z-30 mt-1 max-h-72 w-56 overflow-y-auto rounded-xl bg-surface-raised p-1 shadow-lg"
        >
          {matches.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(t)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover-glow"
              >
                <span className="flex size-4 shrink-0 items-center justify-center">
                  {t.logo && <AdaptiveLogo src={t.logo} size={16} />}
                </span>
                <span className="font-semibold">{t.code}</span>
                <span className="truncate text-muted">{t.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 日期區間（含頭尾），改了就換頁。 */
export function RecordsDateRange({ from, to }: { from: string; to: string }) {
  const go = useGo();
  return (
    <div className="flex items-center gap-1.5">
      <Tip label="Date" mode="float" nowrap>
        <span className="flex size-5 items-center justify-center text-muted">
          <CalendarRange size={14} aria-hidden="true" />
        </span>
      </Tip>
      <input
        type="date"
        aria-label="開始日期"
        defaultValue={from}
        onChange={(e) => go({ from: e.target.value })}
        className={`${FIELD} w-32 ${from ? "" : "text-muted"}`}
      />
      <span className="text-xs text-muted">–</span>
      <input
        type="date"
        aria-label="結束日期"
        defaultValue={to}
        onChange={(e) => go({ to: e.target.value })}
        className={`${FIELD} w-32 ${to ? "" : "text-muted"}`}
      />
    </div>
  );
}
