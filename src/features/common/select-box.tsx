import type { ComponentProps } from "react";
import { ChevronDown } from "@/features/common/icons";

/**
 * 原生下拉選單＋自訂箭頭（使用者 2026-12-01「箭頭太靠近」）：Chrome 的原生箭頭貼在右緣、不受 padding 影響，
 * 改成隱藏原生箭頭（appearance-none），自己放一個 Chevron，與右緣留 0.625rem、與文字留 pr-8 的空間。
 */
export function SelectBox({ className = "", ...props }: ComponentProps<"select">) {
  return (
    <span className="relative inline-flex shrink-0">
      <select {...props} className={`appearance-none pr-8 ${className}`} />
      <ChevronDown
        size={14}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted"
      />
    </span>
  );
}
