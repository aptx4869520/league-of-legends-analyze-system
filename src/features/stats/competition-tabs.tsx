import Link from "next/link";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";

/** 賽事篩選（URL `?comp=`），保留其他查詢參數。 */
export function CompetitionTabs({
  basePath,
  current,
  extra = {},
}: {
  basePath: string;
  current: string | null;
  extra?: Record<string, string>;
}) {
  const href = (comp: string | null) => {
    const p = new URLSearchParams(extra);
    if (comp) p.set("comp", comp);
    const q = p.toString();
    return q ? `${basePath}?${q}` : basePath;
  };
  return (
    <ul className="flex flex-wrap gap-1" aria-label="賽事篩選">
      {[null, ...SUPPORTED_COMPETITIONS.map((c) => c.id)].map((id) => (
        <li key={id ?? "all"}>
          <Link
            href={href(id)}
            aria-current={current === id ? "page" : undefined}
            className={`inline-flex h-8 items-center rounded-full px-3 text-xs ${
              current === id
                ? "bg-foreground text-background"
                : "border border-border text-muted hover:text-foreground"
            }`}
          >
            {id ? SUPPORTED_COMPETITIONS.find((c) => c.id === id)!.code : "全部"}
          </Link>
        </li>
      ))}
    </ul>
  );
}
