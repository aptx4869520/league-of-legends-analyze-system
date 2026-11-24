"use client";

import { useEffect } from "react";

/**
 * 網址錨點（#id）指到的元素加上 `is-target`，讓樣式標出「從別頁跳過來的是哪一個」。
 * 站內轉頁用 history.pushState，瀏覽器的 `:target` 不會更新，所以改用這個元件（使用者 2026-11-08：
 * Pro SoloQ 點場數跳到每日戰況的選手）。掛載時與 hashchange 時各檢查一次。
 */
export function HashTarget() {
  useEffect(() => {
    const mark = () => {
      document.querySelectorAll(".is-target").forEach((el) => el.classList.remove("is-target"));
      const id = decodeURIComponent(window.location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      if (!el) return;
      el.classList.add("is-target");
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    };
    mark();
    window.addEventListener("hashchange", mark);
    return () => window.removeEventListener("hashchange", mark);
  }, []);
  return null;
}
