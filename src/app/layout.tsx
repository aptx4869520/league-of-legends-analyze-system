import type { Metadata } from "next";
import { DISPLAY_SETTINGS_BOOT_SCRIPT } from "@/lib/config/display-settings";
import { TopBar } from "@/features/shell/top-bar";
import "./globals.css";

export const metadata: Metadata = {
  title: "LOL 觀賽分析系統",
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
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
        >
          跳到主要內容
        </a>
        <TopBar />
        <div className="flex-1">{children}</div>
        <footer className="border-t border-border px-4 py-4 text-center text-xs text-muted sm:px-6">
          本專案為非商用個人作品，未獲 Riot Games 背書。League of Legends 為 Riot Games, Inc.
          之商標。
        </footer>
      </body>
    </html>
  );
}
