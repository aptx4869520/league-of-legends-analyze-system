"use client";

import { Children, isValidElement, useEffect, useState, type ReactNode } from "react";

/** 和 globals.css 的 presence-in／presence-out 一致。 */
const ENTER_MS = 380;
const EXIT_MS = 320;

type Stage = "idle" | "enter" | "exit";

const wrapClass = (stage: Stage, className: string) =>
  `presence ${stage === "enter" ? "presence-in" : stage === "exit" ? "presence-out" : ""} ${className}`;

/**
 * 出現與消失都有過渡（使用者 2026-11-08：LIVE 頁內容不要突然出現或消失）：
 * 出現時高度展開並淡入；消失時保留最後的內容，淡出、收起高度後才移除，下面的內容平順補上。
 * 頁面第一次載入時已經在的內容不播，避免整頁一起動。
 */
export function Presence({
  show,
  children,
  className = "",
  exitMs = EXIT_MS,
}: {
  show: boolean;
  children: ReactNode;
  className?: string;
  /** 退場時間（毫秒）；要慢慢退的區塊可以拉長。 */
  exitMs?: number;
}) {
  const [mounted, setMounted] = useState(show);
  const [stage, setStage] = useState<Stage>("idle");
  const [kept, setKept] = useState<ReactNode>(children);
  const [prevShow, setPrevShow] = useState(show);
  if (show !== prevShow) {
    setPrevShow(show);
    if (show) {
      setMounted(true);
      setStage("enter");
    } else if (mounted) setStage("exit");
  }
  if (show && children !== kept) setKept(children);

  useEffect(() => {
    if (stage === "idle") return;
    const id = window.setTimeout(
      () => {
        if (stage === "exit") setMounted(false);
        setStage("idle");
      },
      stage === "enter" ? ENTER_MS : exitMs,
    );
    return () => window.clearTimeout(id);
  }, [stage, exitMs]);

  if (!mounted) return null;
  return (
    <div
      className={wrapClass(stage, className)}
      inert={stage === "exit"}
      style={stage === "exit" ? { animationDuration: `${exitMs}ms` } : undefined}
    >
      <div className="presence-body">{show ? children : kept}</div>
    </div>
  );
}

interface Entry {
  key: string;
  node: ReactNode;
  stage: Stage;
}

const keyed = (children: ReactNode) =>
  Children.toArray(children).flatMap((c) =>
    isValidElement(c) && c.key !== null ? [{ key: String(c.key), node: c as ReactNode }] : [],
  );

/** 新的清單：留下的更新內容，新加入的播進場，被拿掉的留在原位播退場。 */
function merge(prev: readonly Entry[], next: ReadonlyArray<{ key: string; node: ReactNode }>) {
  const nextKeys = new Set(next.map((n) => n.key));
  const prevKeys = new Set(prev.filter((e) => e.stage !== "exit").map((e) => e.key));
  const out: Entry[] = next.map((n) => ({
    ...n,
    stage: prevKeys.has(n.key)
      ? (prev.find((e) => e.key === n.key)?.stage ?? "idle")
      : ("enter" as Stage),
  }));
  prev.forEach((e, i) => {
    if (nextKeys.has(e.key)) return;
    out.splice(Math.min(i, out.length), 0, { ...e, stage: "exit" });
  });
  return out;
}

/** 清單版：每一項各自進出場（賽程列表的比賽換組、新增、結束）。子元素要有 key。 */
export function PresenceList({
  children,
  as: Tag = "ul",
  itemAs: Item = "li",
  className = "",
  itemClassName = "",
}: {
  children: ReactNode;
  as?: "ul" | "ol" | "div";
  itemAs?: "li" | "div";
  className?: string;
  itemClassName?: string;
}) {
  const [entries, setEntries] = useState<Entry[]>(() =>
    keyed(children).map((c) => ({ ...c, stage: "idle" as Stage })),
  );
  const [prevChildren, setPrevChildren] = useState(children);
  if (children !== prevChildren) {
    setPrevChildren(children);
    setEntries(merge(entries, keyed(children)));
  }
  const busy = entries.some((e) => e.stage !== "idle");
  useEffect(() => {
    if (!busy) return;
    const id = window.setTimeout(
      () => {
        setEntries((list) =>
          list.filter((e) => e.stage !== "exit").map((e) => ({ ...e, stage: "idle" as Stage })),
        );
      },
      Math.max(ENTER_MS, EXIT_MS),
    );
    return () => window.clearTimeout(id);
  }, [busy, entries]);
  return (
    <Tag className={className}>
      {entries.map((e) => (
        <Item key={e.key} className={wrapClass(e.stage, itemClassName)} inert={e.stage === "exit"}>
          <div className="presence-body">{e.node}</div>
        </Item>
      ))}
    </Tag>
  );
}
