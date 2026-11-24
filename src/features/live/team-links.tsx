"use client";

import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";

/** lolesports 隊伍代碼 → 本機隊伍頁網址；即時分析頁由伺服器對應好後提供（對不到的隊伍不列）。 */
const TeamHrefs = createContext<Record<string, string>>({});

export function TeamHrefsProvider({
  hrefs,
  children,
}: {
  hrefs: Record<string, string>;
  children: ReactNode;
}) {
  return <TeamHrefs.Provider value={hrefs}>{children}</TeamHrefs.Provider>;
}

/** 有對應的本機隊伍時把內容（Logo＋隊名）包成隊伍頁連結；沒有時原樣顯示。 */
export function LiveTeamLink({
  code,
  className = "",
  children,
}: {
  code: string | null | undefined;
  className?: string;
  children: ReactNode;
}) {
  const hrefs = useContext(TeamHrefs);
  const href = code ? hrefs[code] : undefined;
  if (!href) return <span className={className}>{children}</span>;
  return (
    <Link
      href={href}
      className={`${className} hover:opacity-80 focus-visible:opacity-80 focus-visible:outline-none`}
    >
      {children}
    </Link>
  );
}
