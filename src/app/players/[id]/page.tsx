import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageShell } from "@/features/shell/page-shell";
import { RateText } from "@/features/teams/rate-text";
import { ROLE_LABELS, type Role } from "@/lib/domain/esports";
import { getTeamService } from "@/server/services/esports/team-service";

export default function PlayerPage(props: PageProps<"/players/[id]">) {
  return (
    <Suspense
      fallback={
        <PageShell>
          <p className="text-sm text-muted">載入中…</p>
        </PageShell>
      }
    >
      <PlayerView {...props} />
    </Suspense>
  );
}

async function PlayerView({ params }: PageProps<"/players/[id]">) {
  await connection();
  const { id } = await params;
  const p = getTeamService().player(id);
  if (!p) notFound();

  return (
    <PageShell>
      {p.team && (
        <Link href={`/teams/${p.team.id}`} className="text-sm text-muted hover:text-foreground">
          ← {p.team.name}
        </Link>
      )}
      <header className="mt-4 rounded-lg border border-border bg-surface p-6">
        <h1 className="text-3xl font-bold tracking-tight">{p.player.handle}</h1>
        <p className="mt-1 text-sm text-muted">
          {[
            p.team?.code,
            p.role && (p.role in ROLE_LABELS ? ROLE_LABELS[p.role as Role] : p.role),
            p.player.realName,
            p.player.nationality,
          ]
            .filter(Boolean)
            .join(" · ") || "無其他資料"}
        </p>
        <p className="mt-3 text-sm">
          戰績 <RateText value={p.record} />
        </p>
      </header>

      <section aria-labelledby="pool-heading" className="mt-6">
        <h2 id="pool-heading" className="mb-2 text-sm text-muted">
          英雄池（已匯入的比賽）
        </h2>
        {p.champions.length === 0 ? (
          <p className="rounded-lg border border-border bg-surface p-6 text-sm text-muted">
            尚無出賽英雄資料
          </p>
        ) : (
          <table className="w-full overflow-hidden rounded-lg border border-border bg-surface text-sm">
            <thead>
              <tr className="text-xs text-muted">
                <th scope="col" className="px-4 py-2 text-left font-normal">
                  英雄
                </th>
                <th scope="col" className="px-4 py-2 text-right font-normal">
                  場數
                </th>
                <th scope="col" className="px-4 py-2 text-right font-normal">
                  勝率
                </th>
              </tr>
            </thead>
            <tbody>
              {p.champions.map((c) => (
                <tr key={c.championId} className="border-t border-border">
                  <td className="px-4 py-2">
                    {c.slug ? (
                      <Link href={`/champions/${c.slug}`} className="hover:underline">
                        {c.name}
                      </Link>
                    ) : (
                      <span className="text-muted">英雄 #{c.championId}</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{c.games}</td>
                  <td className="px-4 py-2 text-right">
                    <RateText value={c} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-muted">
          KDA 與評分需匯入賽後統計；單排資料待 Riot key（ADR-015）。
        </p>
      </section>
    </PageShell>
  );
}
