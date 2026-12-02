import { OverscrollBounce } from "@/features/common/overscroll-bounce";
import { DecimalFractions } from "@/features/common/decimal-fractions";
import type { Metadata } from "next";
import { DISPLAY_SETTINGS_BOOT_SCRIPT } from "@/lib/config/display-settings";
import { DetailsMotion } from "@/features/shell/details-motion";
import { LitToneFilter } from "@/features/shell/lit-tone-filter";
import { ScrollMotion } from "@/features/shell/scroll-motion";
import { TopBar } from "@/features/shell/top-bar";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wardlight",
  description: "個人自用的英雄聯盟職業賽第二螢幕分析工具。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-theme 由 boot script 在繪製前依使用者設定改寫，故抑制屬性不一致警告。
    <html
      lang="zh-Hant-TW"
      data-theme="dark"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: DISPLAY_SETTINGS_BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--surface)] focus:px-3 focus:py-2"
        >
          跳到主要內容
        </a>
        {/* 立體光感的色階曲線（.bp-lit 懸停時引用）。 */}
        <LitToneFilter />
        <TopBar />
        {/* data-bounce-root：整頁捲到頭尾時回彈的內容（OverscrollBounce，ADR-501）；頂部列不動。 */}
        <div className="flex-1" data-bounce-root>
          {children}
        </div>
        {/* 全站收合元件的彈出動畫（UI_DESIGN 原則 24）。 */}
        <DetailsMotion />
        {/* 頁內錨點平滑捲動、區塊捲入時淡入（UI_DESIGN 原則 27）。 */}
        <ScrollMotion />
        {/* 捲到頂或底時的回彈（ADR-501）。 */}
        <OverscrollBounce />
        {/* 全站小數點後的數字用很淡的顏色區分（使用者 2026-11-23，ADR-507）。 */}
        <DecimalFractions />
      </body>
    </html>
  );
}
