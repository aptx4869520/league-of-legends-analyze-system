import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { TeamMark } from "@/features/schedule/team-mark";
import { PageShell } from "@/features/shell/page-shell";
import { getTeamService } from "@/server/services/esports/team-service";

export const metadata: Metadata = { title: "隊伍 · LOL 觀賽分析系統" };

export default function TeamsPage() {
  return (
    <PageShell>
      <h1 className="text-3xl font-bold tracking-tight">隊伍</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-muted">載入中…</p>}>
        <TeamList />
      </Suspense>
    </PageShell>
  );
}

async function TeamList() {
  await connection();
  const teams = getTeamService().teams();
  if (teams.length === 0) {
    return (
      <p className="mt-6 text-sm text-muted">
        尚無隊伍資料。可執行 npm run demo:seed 載入示範資料。
      </p>
    );
  }
  return (
    <ul className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {teams.map((t) => (
        <li key={t.id}>
          <Link
            href={`/teams/${t.id}`}
            className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4 hover:border-muted"
          >
            <TeamMark team={t} size={40} />
            <span className="min-w-0">
              <span className="block truncate font-medium">{t.name}</span>
              <span className="text-sm text-muted">{t.code}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
