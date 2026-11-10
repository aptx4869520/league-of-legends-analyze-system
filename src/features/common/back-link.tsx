"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

/**
 * 回到上一頁的箭頭（使用者 2026-11-10：完整比對頁左上角）。
 * 有上一頁時用瀏覽器的上一頁（保留原頁的捲動位置）；新分頁直接開網址時改去 `fallback`。
 */
export function BackLink({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();
  const back = () => {
    // 站內換頁不會更新 document.referrer，所以只看這個分頁有沒有上一頁。
    if (window.history.length > 1) router.back();
    else router.push(fallback);
  };
  return (
    <Tip label="Back" mode="float">
      <button
        type="button"
        onClick={back}
        aria-label="Back"
        className="hover-glow flex rounded-full p-1.5 text-muted"
      >
        <ArrowLeft size={18} aria-hidden="true" />
      </button>
    </Tip>
  );
}
