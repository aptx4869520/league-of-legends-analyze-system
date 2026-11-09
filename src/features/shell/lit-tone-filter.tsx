/**
 * 立體光感用的色階曲線（使用者 2026-11-10：主要提高明度、原本就亮的不再提升、只拉中間調對比）。
 * CSS brightness() 是整張等比放大，亮部一定過曝；這裡用 feComponentTransfer 的查表曲線：
 * 暗部斜率約 1（不動）、中間調提亮且斜率約 1.3（對比變強）、亮部斜率降到約 0.6 收到 1（不截白）。
 * 放在根版面，全站 `.bp-lit` 以 `filter: url(#lit-tone)` 引用。
 *
 * rune-alpha-cut：符文圖示（彗星、相位衝刺等）外圍有一圈幾乎透明的圓盤底，drop-shadow 照透明度畫光暈時
 * 會把圓盤形狀畫出來，看起來像一圈壞掉的光環（使用者 2026-11-10）。透明度低於 0.2 的部分切掉、其餘線性拉回，
 * 光暈只跟著圖案本體。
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
      <filter id="rune-alpha-cut" colorInterpolationFilters="sRGB">
        <feComponentTransfer>
          <feFuncA type="linear" slope="1.25" intercept="-0.25" />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}
