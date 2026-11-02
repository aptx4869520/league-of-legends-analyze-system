"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { isActiveNav, type NavItem } from "@/lib/config/navigation";

/**
 * 頂部分頁。usePathname 在動態路由預渲染時會暫停，
 * 因此包在 Suspense 中，fallback 先顯示不含選中狀態的同一組連結。
 */
export function TopNav({ items }: { items: NavItem[] }) {
  return (
    <nav aria-label="主要分頁" className="min-w-0 flex-1 overflow-x-auto">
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
  return (
    <ul className="flex items-center gap-1 whitespace-nowrap">
      {items.map((item) => {
        const active = pathname !== null && isActiveNav(item.href, pathname);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`relative inline-flex h-14 items-center px-3 text-sm transition-colors ${
                active ? "text-foreground" : "text-muted hover:text-foreground"
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-foreground"
                />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
