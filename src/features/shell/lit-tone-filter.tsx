/**
 * 立體光感用的色階曲線（使用者 2026-11-10：主要提高明度、原本就亮的不再提升、只拉中間調對比）。
 * CSS brightness() 是整張等比放大，亮部一定過曝；這裡用 feComponentTransfer 的查表曲線：
 * 暗部斜率約 1（不動）、中間調提亮且斜率約 1.3（對比變強）、亮部斜率降到約 0.6 收到 1（不截白）。
 * 放在根版面，全站 `.bp-lit` 以 `filter: url(#lit-tone)` 引用。
 */
export function LitToneFilter() {
  const table = "0 0.14 0.31 0.5 0.67 0.8 0.91 1";
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute" focusable="false">
      <filter id="lit-tone" colorInterpolationFilters="sRGB">
        <feComponentTransfer>
          <feFuncR type="table" tableValues={table} />
          <feFuncG type="table" tableValues={table} />
          <feFuncB type="table" tableValues={table} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}
