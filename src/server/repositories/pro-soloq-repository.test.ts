import { describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import { ProSoloqRepository } from "./pro-soloq-repository";
import { ProvenanceRepository } from "./provenance-repository";
import { RIOT_PROVIDER } from "@/server/services/soloq/soloq-crawl";

function account(repo: ProSoloqRepository, puuid: string, listedAt: string) {
  repo.upsertAccount(
    {
      puuid,
      gameName: puuid,
      tagline: "KR1",
      platform: "kr",
      playerName: puuid,
      teamName: "Team",
      playerId: null,
      teamId: null,
      gprTeamId: null,
      leagueSlug: "lck",
      position: "mid",
      listedAt,
    },
    "opgg",
  );
}

describe("latestCompleteListedAt", () => {
  it("同步中途失敗時仍用上一次完整的名單，已更新的帳號也算進去", () => {
    const db = openDatabase(":memory:");
    let t = "2026-11-09T00:00:00.000Z";
    const provenance = new ProvenanceRepository(db, () => new Date(t));
    provenance.upsertProvider(RIOT_PROVIDER);
    const repo = new ProSoloqRepository(db);

    const ok = provenance.startSyncRun(RIOT_PROVIDER.id, "pro-soloq");
    for (const p of ["a", "b", "c"]) account(repo, p, t);
    provenance.finishSyncRun(ok, { status: "succeeded", itemsWritten: 3 });

    t = "2026-11-10T00:00:00.000Z";
    const bad = provenance.startSyncRun(RIOT_PROVIDER.id, "pro-soloq");
    account(repo, "a", t);
    provenance.finishSyncRun(bad, { status: "failed", error: "401" });

    expect(repo.latestListedAt()).toBe(t);
    const since = repo.latestCompleteListedAt()!;
    expect(since).toBe("2026-11-09T00:00:00.000Z");
    expect(
      repo
        .accounts(since)
        .map((a) => a.puuid)
        .sort(),
    ).toEqual(["a", "b", "c"]);
  });

  it("從沒成功過時退回最新的名單時間", () => {
    const db = openDatabase(":memory:");
    const repo = new ProSoloqRepository(db);
    account(repo, "a", "2026-11-10T00:00:00.000Z");
    expect(repo.latestCompleteListedAt()).toBe("2026-11-10T00:00:00.000Z");
  });

  it("換 PUUID 時帳號與已存的對局一起改成新 ID", () => {
    const db = openDatabase(":memory:");
    const repo = new ProSoloqRepository(db);
    account(repo, "old", "2026-11-10T00:00:00.000Z");
    repo.saveGame({
      matchId: "KR_1",
      puuid: "old",
      platform: "kr",
      gameStart: "2026-11-09T00:00:00.000Z",
      durationS: 1800,
      championId: "ahri",
      position: "mid",
      win: true,
      kills: 1,
      deaths: 0,
      assists: 2,
      fetchedAt: "2026-11-10T00:00:00.000Z",
    });
    repo.renamePuuid("old", "new");
    expect(repo.accounts("").map((a) => a.puuid)).toEqual(["new"]);
    expect(repo.hasGame("KR_1", "new")).toBe(true);
    expect(repo.hasGame("KR_1", "old")).toBe(false);
  });
});
