"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { createTierListFromAutoAction } from "@/app/tier/actions";
import { Layers } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

/** 以目前篩選的系統 Tier 為起點建立一份自訂表，完成後切到自訂分頁編輯（ADR-052）。 */
export function AutoTierCopyButton({
  source,
  competitionIds = [],
  year = null,
  patch = null,
  window,
  name,
}: {
  source: "pro" | "soloq";
  competitionIds?: string[];
  year?: number | null;
  patch?: string | null;
  /** 積分（單排）的時間範圍。 */
  window?: string;
  name: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // 只顯示圖示，說明用 tooltip 懸停浮出（使用者 2026-11-04 指定）。
  return (
    <Tip
      label={pending ? "建立中…" : "以此為起點：用目前的系統分級建立自訂 Tier 表"}
      mode="float"
      nowrap
      align="right"
    >
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const id = await createTierListFromAutoAction({
              source,
              competitionIds,
              year,
              patch,
              window,
              name,
            });
            router.push(`/tier?view=custom&list=${id}`);
          })
        }
        className={`inline-flex h-8 items-center rounded-full px-2 hover:text-foreground focus-visible:text-foreground focus-visible:outline-none ${pending ? "text-muted/60" : "text-muted"}`}
        aria-label="以此為起點：用目前的系統分級建立自訂 Tier 表"
      >
        <Layers size={16} aria-hidden="true" />
      </button>
    </Tip>
  );
}
