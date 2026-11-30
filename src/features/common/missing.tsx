import type { ReactNode } from "react";

/**
 * 缺資料的短橫線（使用者 2026-11-28：全站缺資料一律用短的「–」並置中）。
 * 預設 `block text-center`：在表格格子、固定寬度的欄位（`w-12 text-right` 之類）裡會置中於整格，
 * 不跟著數字靠左或靠右。夾在一行文字中間時（例如「– → 365.8」）用 `inline`，維持行內排列。
 * 純文字場合（懸停說明、title、aria-label、模板字串）不能放元素，用 `MISSING` 字串。
 */
export const MISSING = "–";

export function Missing({
  inline = false,
  className = "",
}: {
  /** 行內（夾在文字中間）時不改成區塊，避免換行。 */
  inline?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-label="無資料"
      // data-missing-block：外層若是 Tip（inline-flex、只有內容寬），Tip 會偵測到並撐滿整格，橫線才置中。
      data-missing-block={inline ? undefined : ""}
      className={`${inline ? "" : "block text-center"} text-muted ${className}`.trim()}
    >
      {MISSING}
    </span>
  );
}

/** 字串型的值若就是 `MISSING`，渲染成置中的 `<Missing />`；其他值原樣回傳（title、label 仍用原字串）。 */
export function orMissing(value: ReactNode, inline = false): ReactNode {
  return value === MISSING ? <Missing inline={inline} /> : value;
}
