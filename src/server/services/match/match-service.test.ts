import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import {
  applyImport,
  parseImportFile,
  previewImport,
} from "@/server/services/esports/import-service";
import { MatchService } from "./match-service";

let db: Database.Database;
let t = 0;
const svc = () => new MatchService(db, () => new Date(Date.UTC(2026, 10, 2, 10, 0, t++)));
const cid = (n: number) => `client-event-${String(n).padStart(4, "0")}`;

beforeEach(() => {
  db = openDatabase(":memory:");
  t = 0;
  const text = readFileSync(path.join(process.cwd(), "data/fixtures/esports/demo.json"), "utf8");
  applyImport(db, previewImport(db, parseImportFile(text).bundle!, "esports-fixture"));
});

// worlds-sf2：BO5，BST 1–0 JDP，第 2 局進行中（藍 JDP、紅 BST）。
const GAME = "worlds-sf2-g2";

describe("MatchService.record (AC-03)", () => {
  it("records events and builds state with manual data mode", () => {
    const s = svc();
    expect(s.state(GAME)!.meta).toMatchObject({ dataMode: "simulated", observedAt: null });
    s.record({
      gameId: GAME,
      clientEventId: cid(1),
      payload: { type: "kill", side: "blue" },
      gameTimeMs: 90_000,
    });
    const state = s.state(GAME)!;
    expect(state.scoreboard.blue.kills).toBe(1);
    expect(state.meta).toMatchObject({ dataMode: "manual", source: "local-operator" });
    expect(state.meta.observedAt).not.toBeNull();
  });

  it("deduplicates retries with the same clientEventId", () => {
    const s = svc();
    const input = {
      gameId: GAME,
      clientEventId: cid(1),
      payload: { type: "kill", side: "red" },
      gameTimeMs: null,
    };
    const first = s.record(input);
    const second = s.record(input);
    expect(second).toEqual({
      ok: true,
      duplicate: true,
      eventId: (first as { eventId: number }).eventId,
    });
    expect(s.state(GAME)!.scoreboard.red.kills).toBe(1);
  });

  it("rejects invalid payloads, ids and unknown games", () => {
    const s = svc();
    expect(
      s.record({ gameId: GAME, clientEventId: cid(1), payload: { type: "kill" }, gameTimeMs: null })
        .ok,
    ).toBe(false);
    expect(
      s.record({
        gameId: GAME,
        clientEventId: "x",
        payload: { type: "kill", side: "red" },
        gameTimeMs: null,
      }).ok,
    ).toBe(false);
    expect(
      s.record({
        gameId: "nope",
        clientEventId: cid(2),
        payload: { type: "kill", side: "red" },
        gameTimeMs: null,
      }).ok,
    ).toBe(false);
  });
});

describe("void and correct (AC-04)", () => {
  it("voids without deleting and keeps an audit trail", () => {
    const s = svc();
    const r = s.record({
      gameId: GAME,
      clientEventId: cid(1),
      payload: { type: "dragon", side: "red", dragon: "infernal" },
      gameTimeMs: 300_000,
    });
    const id = (r as { eventId: number }).eventId;
    s.void(GAME, id, "按錯");
    const state = s.state(GAME)!;
    expect(state.scoreboard.red.dragons).toEqual([]);
    expect(state.events).toHaveLength(1);
    expect(state.events[0].voided).toBe(true);
    expect(s.history(id)).toMatchObject([
      { field: "voided", before: false, after: true, reason: "按錯" },
    ]);
  });

  it("corrects payloads keeping before and after", () => {
    const s = svc();
    const r = s.record({
      gameId: GAME,
      clientEventId: cid(1),
      payload: { type: "dragon", side: "red", dragon: "infernal" },
      gameTimeMs: 300_000,
    });
    const id = (r as { eventId: number }).eventId;
    expect(
      s.correct(GAME, id, { type: "dragon", side: "red", dragon: "ocean" }, 300_000, ""),
    ).toMatchObject({ ok: false });
    s.correct(GAME, id, { type: "dragon", side: "red", dragon: "ocean" }, 305_000, "看錯龍種");
    expect(s.state(GAME)!.scoreboard.red.dragons).toEqual(["ocean"]);
    expect(s.history(id)[0]).toMatchObject({
      before: { payload: { dragon: "infernal" }, gameTimeMs: 300_000 },
      after: { payload: { dragon: "ocean" }, gameTimeMs: 305_000 },
      reason: "看錯龍種",
    });
  });
});

describe("startNextGame", () => {
  it("creates the next game and refuses while one is in progress", () => {
    const s = svc();
    expect(s.startNextGame("worlds-sf2", "bst")).toEqual({ ok: false, error: "上一局尚未結束" });
    s.record({
      gameId: GAME,
      clientEventId: cid(1),
      payload: { type: "end", winner: "blue" },
      gameTimeMs: null,
    });
    expect(s.startNextGame("worlds-sf2", "bst")).toEqual({
      ok: true,
      ordinal: 3,
      gameId: "worlds-sf2-g3",
    });
    expect(new EsportsRepository(db).game("worlds-sf2-g3")).toMatchObject({
      blueTeamId: "bst",
      redTeamId: "jdp",
      status: "in_progress",
      dataMode: "manual",
    });
  });

  it("validates teams, completion and best-of limits", () => {
    const s = svc();
    expect(s.startNextGame("worlds-final", "scm")).toMatchObject({
      ok: false,
      error: "對戰隊伍尚未確定",
    });
    expect(s.startNextGame("worlds-sf1", "scm")).toMatchObject({
      ok: false,
      error: "系列賽已結束",
    });
    expect(s.startNextGame("lck-r1-scm-bst", "hbl")).toMatchObject({ ok: false });
    // 預定 2026-11-04 08:00，測試時間 11-02：太早，不能開始（ADR-306）。
    expect(s.startNextGame("lck-r1-scm-bst", "scm")).toMatchObject({
      ok: false,
      error: "還沒開賽：預定開賽前 30 分鐘內才能開始手動記錄",
    });
    const soon = new MatchService(db, () => new Date("2026-11-04T07:31:00Z"));
    expect(soon.startNextGame("lck-r1-scm-bst", "scm")).toMatchObject({ ok: true, ordinal: 1 });
  });
});

describe("cancelEmptyGame (ADR-306)", () => {
  it("removes an untouched manual game and puts the series back to scheduled", () => {
    const s = new MatchService(db, () => new Date("2026-11-04T07:40:00Z"));
    expect(s.cancellableGame("lck-r1-scm-bst")).toBeNull();
    s.startNextGame("lck-r1-scm-bst", "scm");
    expect(s.cancellableGame("lck-r1-scm-bst")).toMatchObject({ ordinal: 1 });
    expect(s.cancelEmptyGame("lck-r1-scm-bst")).toEqual({ ok: true });
    const repo = new EsportsRepository(db);
    expect(repo.games("lck-r1-scm-bst")).toHaveLength(0);
    expect(repo.series("lck-r1-scm-bst")).toMatchObject({
      status: "scheduled",
      dataMode: "historical",
    });
  });

  it("refuses once an event has been recorded", () => {
    const s = svc();
    s.record({
      gameId: GAME,
      clientEventId: cid(1),
      payload: { type: "end", winner: "blue" },
      gameTimeMs: null,
    });
    expect(s.startNextGame("worlds-sf2", "bst")).toMatchObject({ ok: true, ordinal: 3 });
    s.record({
      gameId: "worlds-sf2-g3",
      clientEventId: cid(2),
      payload: { type: "end", winner: "blue" },
      gameTimeMs: null,
    });
    expect(s.cancellableGame("worlds-sf2")).toBeNull();
    expect(s.cancelEmptyGame("worlds-sf2")).toMatchObject({ ok: false });
  });
});

describe("result sync", () => {
  it("updates the game winner and series score on end, and reverts on void", () => {
    const s = svc();
    const repo = new EsportsRepository(db);
    // 第 2 局：紅方是 BST。
    const r = s.record({
      gameId: GAME,
      clientEventId: cid(1),
      payload: { type: "end", winner: "red" },
      gameTimeMs: 1_900_000,
    });
    expect(repo.game(GAME)).toMatchObject({
      status: "completed",
      winnerTeamId: "bst",
      dataMode: "manual",
    });
    expect(repo.series("worlds-sf2")).toMatchObject({
      team1Score: 2,
      team2Score: 0,
      status: "in_progress",
    });

    s.void(GAME, (r as { eventId: number }).eventId, "記錯勝方");
    expect(repo.game(GAME)).toMatchObject({ status: "in_progress", winnerTeamId: null });
    expect(repo.series("worlds-sf2")).toMatchObject({ team1Score: 1, team2Score: 0 });
  });
});
