import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LOL 觀賽分析系統",
  description: "個人自用的英雄聯盟職業賽第二螢幕分析工具。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-Hant-TW" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
