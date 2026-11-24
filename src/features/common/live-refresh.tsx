"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * 有比賽進行中時定期重新取得頁面資料（ADR-034）。來源本身有約 2 分鐘的快取，
 * 伺服器端也快取 60 秒，所以間隔不必更短。
 */
export function LiveRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
