import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { connection } from "next/server";
import { Suspense } from "react";
import { CatalogEmptyState } from "@/features/catalog/catalog-status-bar";
import { BpSimulator } from "@/features/draft/bp-simulator";
import { BpRecordsView, RECORD_LIMITS, type RecordQuery } from "@/features/draft/bp-records-view";
import { BpTabs, bpTabOf } from "@/features/draft/bp-tabs";
import { bpChampions, bpTeams, bpPlayedPatch, bpVersion } from "@/server/services/draft/bp-data";
import { bpRecords, recordOptions } from "@/server/services/draft/bp-records";
import { teamLogoSrc } from "@/server/services/media/media-service";

export const metadata: Metadata = { title: "BP · Wardlight" };

export default function BpPage({ searchParams }: PageProps<"/bp">) {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6">
      <main id="main">
        <h1 className="sr-only">BP</h1>
        <Suspense fallback={<PageSkeleton />}>
          <BpContent searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function BpContent({ searchParams }: Pick<PageProps<"/bp">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const tab = bpTabOf(sp.tab);
  const version = bpVersion();
  if (!version) return <CatalogEmptyState />;
  const teams = bpTeams();
  const query: RecordQuery = {
    team: str(sp.team),
    comp: str(sp.comp),
    season: str(sp.season),
    patch: str(sp.patch),
    from: DATE.test(str(sp.from)) ? str(sp.from) : "",
    to: DATE.test(str(sp.to)) ? str(sp.to) : "",
    n: RECORD_LIMITS.some((n) => n > 0 && String(n) === str(sp.n)) ? str(sp.n) : "",
  };
  const hrefOf = (patch: Partial<RecordQuery>) => {
    const p = new URLSearchParams({ tab: "records" });
    for (const [k, v] of Object.entries({ ...query, ...patch })) if (v) p.set(k, v);
    return `/bp?${p.toString()}`;
  };
  // 回到 Records 時保留上次的隊伍（只帶隊伍，其他篩選重設）。
  const recordsHref = query.team
    ? `/bp?tab=records&team=${encodeURIComponent(query.team)}`
    : "/bp?tab=records";
  return (
    <div className="mt-1">
      <BpTabs active={tab} recordsHref={recordsHref} />
      {tab === "simulator" ? (
        <div className="mt-3">
          <BpSimulator
            champions={bpChampions(version)}
            teams={teams}
            version={bpPlayedPatch(version)}
          />
        </div>
      ) : (
        <BpRecords query={query} hrefOf={hrefOf} version={version} teams={teams} />
      )}
    </div>
  );
}

function BpRecords({
  query,
  hrefOf,
  version,
  teams,
}: {
  query: RecordQuery;
  hrefOf: (patch: Partial<RecordQuery>) => string;
  version: string;
  teams: ReturnType<typeof bpTeams>;
}) {
  const options = query.team ? recordOptions(query.team) : null;
  // 賽季預設該隊最近一季；「all」＝不限。
  const season = query.season === "all" ? null : query.season || options?.seasons[0] || null;
  const effective = { ...query, season: query.season || (season ?? "") };
  const data = query.team
    ? bpRecords({
        teamId: query.team,
        competitionId: query.comp || null,
        season,
        patch: query.patch || null,
        from: query.from || null,
        to: query.to || null,
        limit: query.n ? Number(query.n) : null,
      })
    : null;
  const picker = teams.map((t) => ({
    id: t.id,
    code: t.code,
    name: t.name,
    logo: t.logo ?? null,
  }));
  // 不在近一年隊伍清單裡的隊伍（舊隊名）仍可用網址查看。
  const listed = picker.find((t) => t.id === query.team) ?? null;
  const first = data?.series[0];
  const current =
    listed ??
    (query.team && first
      ? {
          id: query.team,
          code: (first.left.id === query.team ? first.left : first.right).code,
          name: query.team,
          logo: null,
        }
      : null);
  const champions = new Map(
    bpChampions(version).map((c) => [c.id, { name: c.name, slug: c.slug, image: c.image }]),
  );
  // 隊名全部用 Logo（ADR-465）：資料裡出現的每一隊都查本機 Logo，不只近一年出賽的隊伍。
  const logos = new Map<string, string | null>(teams.map((t) => [t.id, t.logo ?? null]));
  for (const s of data?.series ?? [])
    for (const id of [s.left.id, s.right.id, ...s.games.map((g) => g.them.teamId)])
      if (!logos.get(id)) logos.set(id, teamLogoSrc(id));
  return (
    <BpRecordsView
      query={effective}
      hrefOf={hrefOf}
      teams={picker}
      team={current}
      options={options}
      data={data}
      champions={champions}
      version={version}
      logos={logos}
    />
  );
}
