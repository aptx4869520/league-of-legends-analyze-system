/**
 * 收合／下拉選單的彈出動畫（UI_DESIGN 原則 24）：內容從上方縮放彈出（略帶回彈），子項目依序淡入。
 * 用 Web Animations API，不需全域 CSS（改 globals.css 要重啟開發伺服器）。
 */

/** 子項目超過這個數量就不逐項延遲（長清單只做整體彈出，避免最後一項等太久）。 */
const MAX_STAGGER = 24;

/**
 * `container: false`：外層的彈出交給 CSS（`<details>` 展開，見 globals.css 的 details-pop），只做子項目依序出現。
 * 外層寫在 CSS，開啟的同一格就生效（使用者 2026-11-06）。
 */
export function popIn(el: HTMLElement, { container = true }: { container?: boolean } = {}) {
  // 沒有用 origin-* 指定縮放中心時，從上方彈出。縮放中心寫在關鍵影格裡、不改 style 屬性：
  // 預設展開的 <details> 可能在 hydrate 前就觸發，改了 style 會造成 hydration mismatch。
  const origin = /\borigin-/.test(el.className) ? {} : { transformOrigin: "top" };
  if (container)
    el.animate(
      [
        { ...origin, opacity: 0, transform: "translateY(-6px) scale(0.92)" },
        { ...origin, opacity: 1, transform: "translateY(0) scale(1)" },
      ],
      { duration: 340, easing: "cubic-bezier(0.2, 0.9, 0.3, 1.25)" },
    );
  const items = [...el.children];
  if (items.length > MAX_STAGGER) return;
  items.forEach((item, i) =>
    item.animate(
      [
        { opacity: 0, transform: "translateY(-4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      // 逐項出現放慢（使用者 2026-11-06：可以再慢一點）。
      { duration: 420, delay: 80 + i * 75, easing: "ease-out", fill: "backwards" },
    ),
  );
}
