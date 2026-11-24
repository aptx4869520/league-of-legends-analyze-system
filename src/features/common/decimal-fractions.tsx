"use client";

import { useEffect } from "react";
import { splitDecimals } from "@/lib/decimal-parts";

/**
 * 小數點後數字的淡化程度（使用者 2026-11-23：原本縮小字級看起來奇怪，改成同字級、很淡的顏色區分）。
 * 用透明度而不是固定顏色：綠、紅、白的數字都保留原本色相，只是小數位淡一點。
 */
const FRAC_OPACITY = "0.55";
const SVG_NS = "http://www.w3.org/2000/svg";
/** 不處理的元素：輸入、程式碼、選單選項（不能放子元素）、標題列。 */
const SKIP = new Set([
  "SCRIPT",
  "STYLE",
  "TEXTAREA",
  "INPUT",
  "CODE",
  "PRE",
  "OPTION",
  "TITLE",
  "NOSCRIPT",
]);

/**
 * 全站小數點後的數字淡一點（使用者 2026-11-23，ADR-507）。數字散在上百個元件與格式化函式裡，
 * 所以不逐一改元件，而是在畫面渲染後找出文字裡的「整數.小數」，把小數位包進淡色的 span（SVG 裡用 tspan）。
 *
 * 和 React 共存的做法：React 只認得原本那個文字節點。拆分時原節點留下第一段文字，其餘片段接在它後面，
 * 用 WeakMap 記住「原節點 → 我加的片段」：
 * - React 改寫文字（characterData）時，先移除舊片段、再依新文字重新拆分；
 * - React 移除原節點（childList）時，一併移除片段，避免殘留；
 * - 整塊元素被換掉時片段跟著消失，不必處理。
 * 自己造成的變動用 takeRecords() 丟掉，不會無限觸發。版本號（v16.23、16.23.1）不處理（splitDecimals）。
 * 要排除某區塊時加 data-no-frac。
 */
export function DecimalFractions() {
  useEffect(() => {
    const extras = new WeakMap<Text, Node[]>();
    const ours = new WeakSet<Node>();

    const skip = (t: Text) => {
      for (let el = t.parentElement; el; el = el.parentElement) {
        if (
          SKIP.has(el.tagName.toUpperCase()) ||
          el.hasAttribute("data-no-frac") ||
          el.isContentEditable
        )
          return true;
        if (el.hasAttribute("data-frac")) return true;
      }
      return false;
    };

    const clear = (t: Text) => {
      const list = extras.get(t);
      if (!list) return;
      for (const n of list) n.parentNode?.removeChild(n);
      extras.delete(t);
    };

    // 只動 React 已經接管（水合完成）的元素：串流進來、還沒水合的內容先不動，否則會水合不一致。
    const hydrated = (el: Element | null) =>
      !!el && Object.keys(el).some((k) => k.startsWith("__reactFiber$"));

    /** force：React 改寫了文字（characterData），要清掉舊片段重拆；補掃時已拆過的節點一律跳過。 */
    const split = (t: Text, force = false) => {
      if (ours.has(t) || !t.parentNode || !t.nodeValue || skip(t)) return;
      if (extras.has(t) && !force) return;
      if (!hydrated(t.parentElement)) return;
      // 父元素是 flex／grid 時，插入的 span 會變成獨立項目、被 gap 隔開（例如「Avg 5. 1」），不拆。
      const display = getComputedStyle(t.parentElement!).display;
      if (/flex|grid/.test(display)) return;
      // React 改寫過文字：舊片段的內容已經不在 nodeValue 裡，先清掉再拆。
      clear(t);
      // 前一個相鄰文字的最後一個字（JSX 的 `v{version}` 會拆成 "v" 與 "16.23" 兩個節點）。
      // 伺服器輸出的 HTML 會在相鄰文字之間插空註解 <!-- -->，往前找時跳過註解。
      let prev = t.previousSibling;
      while (prev?.nodeType === Node.COMMENT_NODE) prev = prev.previousSibling;
      const before = prev?.nodeType === Node.TEXT_NODE ? (prev.nodeValue ?? "").slice(-1) : "";
      const parts = splitDecimals(t.nodeValue, before);
      if (!parts) return;
      const svg = t.parentElement?.namespaceURI === SVG_NS;
      const doc = t.ownerDocument;
      const added: Node[] = [];
      let after: Node = t;
      t.nodeValue = parts[0].text;
      for (const p of parts.slice(1)) {
        let node: Node;
        if (p.frac) {
          const el = svg ? doc.createElementNS(SVG_NS, "tspan") : doc.createElement("span");
          el.setAttribute("data-frac", "");
          if (svg) el.setAttribute("fill-opacity", FRAC_OPACITY);
          else (el as HTMLElement).style.opacity = FRAC_OPACITY;
          el.textContent = p.text;
          node = el;
        } else {
          node = doc.createTextNode(p.text);
          ours.add(node);
        }
        after.parentNode!.insertBefore(node, after.nextSibling);
        added.push(node);
        after = node;
      }
      extras.set(t, added);
    };

    const walk = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return split(root as Text);
      const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const list: Text[] = [];
      for (let n = it.nextNode(); n; n = it.nextNode()) list.push(n as Text);
      list.forEach((t) => split(t));
    };

    let queued = new Set<Node>();
    /** React 改寫過文字的節點：要強制重拆。 */
    const changed = new Set<Text>();
    let frame = 0;
    const flush = () => {
      frame = 0;
      const nodes = queued;
      queued = new Set();
      for (const t of changed) if (t.isConnected) split(t, true);
      changed.clear();
      for (const n of nodes) if (n.isConnected) walk(n);
      // 丟掉剛才自己造成的變動。
      observer.takeRecords();
    };
    const queue = (n: Node) => {
      queued.add(n);
      if (!frame) frame = requestAnimationFrame(flush);
    };

    const observer = new MutationObserver((records) => {
      if (records.some((r) => r.type === "characterData") && !frame)
        frame = requestAnimationFrame(flush);
      for (const r of records) {
        if (r.type === "characterData") {
          const t = r.target as Text;
          if (!ours.has(t)) changed.add(t);
          continue;
        }
        for (const n of r.removedNodes)
          if (n.nodeType === Node.TEXT_NODE && extras.has(n as Text)) clear(n as Text);
        for (const n of r.addedNodes) {
          if (ours.has(n) || (n instanceof Element && n.hasAttribute("data-frac"))) continue;
          queue(n);
        }
      }
    });
    walk(document.body);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    // 串流的區塊晚一點才水合，水合本身不改 DOM、觀察不到：載入後再補掃幾次。
    const rescans = [400, 1200, 3000, 6000].map((ms) =>
      window.setTimeout(() => {
        walk(document.body);
        observer.takeRecords();
      }, ms),
    );
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      rescans.forEach((id) => window.clearTimeout(id));
    };
  }, []);
  return null;
}
