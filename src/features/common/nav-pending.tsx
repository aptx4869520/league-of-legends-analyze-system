"use client";

import { useLinkStatus } from "next/link";

/**
 * 分頁連結切換中的狀態（使用者 2026-11-06：切換時要和懸停明確不同，否則會誤以為卡住）。
 * 必須放在 Link 裡面。尺寸不變，不會推動版面。
 */
export function NavPending({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span className={`nav-pending ${pending ? "nav-pending-on" : ""}`}>
      <span className="inline-flex">{children}</span>
      {pending && <span className="sr-only">Loading</span>}
    </span>
  );
}
