"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActiveNav, type NavItem } from "@/lib/config/navigation";

export function TopNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="主要分頁" className="min-w-0 flex-1 overflow-x-auto">
      <ul className="flex items-center gap-1 whitespace-nowrap">
        {items.map((item) => {
          const active = isActiveNav(item.href, pathname);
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
    </nav>
  );
}
