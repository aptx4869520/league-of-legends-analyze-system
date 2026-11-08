import type { Metadata } from "next";
import { PageSkeleton } from "@/features/common/page-skeleton";
import { connection } from "next/server";
import { Suspense } from "react";
import { CatalogEmptyState } from "@/features/catalog/catalog-status-bar";
import { BpSimulator } from "@/features/draft/bp-simulator";
import { bpChampions, bpTeams, bpPlayedPatch, bpVersion } from "@/server/services/draft/bp-data";

export const metadata: Metadata = { title: "BP · LOL A.S" };

export default function BpPage() {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6">
      <main id="main">
        <h1 className="sr-only">BP</h1>
        <Suspense fallback={<PageSkeleton />}>
          <BpContent />
        </Suspense>
      </main>
    </div>
  );
}

async function BpContent() {
  await connection();
  const version = bpVersion();
  if (!version) return <CatalogEmptyState />;
  return (
    <div className="mt-4">
      <BpSimulator
        champions={bpChampions(version)}
        teams={bpTeams()}
        version={bpPlayedPatch(version)}
      />
    </div>
  );
}
