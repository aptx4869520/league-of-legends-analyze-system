"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { NAV_ICONS } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { isActiveNav, type NavItem } from "@/lib/config/navigation";

/**
 * 頂部分頁。usePathname 在動態路由預渲染時會暫停，
 * 因此包在 Suspense 中，fallback 先顯示不含選中狀態的同一組連結。
 */
export function TopNav({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label="主要分頁" className="min-w-0 flex-1">
      <Suspense fallback={<NavList items={items} pathname={null} />}>
        <ActiveNavList items={items} />
      </Suspense>
    </nav>
  );
}

function ActiveNavList({ items }: { items: NavItem[] }) {
  return <NavList items={items} pathname={usePathname()} />;
}

function NavList({ items, pathname }: { items: NavItem[]; pathname: string | null }) {
  // 放不下時在清單內橫向捲動，不撐出整頁、不疊到右邊的版本與時間；換頁時把目前的分頁捲進畫面。
  // 版本與時間比清單晚載入，會把清單擠窄，所以寬度一變就重新對位（只捲一次的話目前分頁會被推出去）。
  const listRef = useRef<HTMLUListElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!listRef.current) return;
    const observer = new ResizeObserver(() =>
      activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" }),
    );
    observer.observe(listRef.current);
    return () => observer.disconnect();
  }, [pathname]);
  return (
    // 連結之間不留 gap，間距放在連結的內距裡：空隙不屬於連結，滑過時游標會在手指與箭頭間跳動（使用者 2026-12-10）。
    <ul
      ref={listRef}
      className="flex items-center overflow-x-auto whitespace-nowrap [scrollbar-width:none]"
    >
      {items.map((item) => {
        const active = pathname !== null && isActiveNav(item.href, pathname);
        const Icon = NAV_ICONS[item.icon];
        return (
          <li key={item.href}>
            <Link
              ref={active ? activeRef : undefined}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex h-14 items-center px-1.5 transition-colors sm:px-3.5 ${
                active ? "glow-on" : "text-muted hover:text-foreground"
              }`}
            >
              {/* 只顯示圖示；名稱在滑鼠移上或聚焦時出現（UI_DESIGN 原則 13）。 */}
              <Tip label={item.en ?? item.label}>
                <Icon size={18} className="shrink-0" />
              </Tip>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
