import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import type { SourceProvider } from "@/lib/domain/provenance";
import {
  PARTICIPANT_STAT_KEYS,
  type Competition,
  type Game,
  type GameParticipant,
  type ParticipantStats,
  type Player,
  type RosterEntry,
  type Series,
  type Team,
  type TeamGameStats,
} from "@/lib/domain/esports";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import { importBundleSchema, type ImportBundle } from "@/lib/esports/import-schema";
import { knownVoidGrubs } from "@/lib/esports/void-grubs";

/**
 * 賽事匯入（AGENTS：parse → map → preview → validate → confirm → write）。
 * previewImport 不寫入任何資料；applyImport 只寫入預覽中已解析的紀錄。
 */
export type EntityType = "competition" | "team" | "player" | "series" | "game";
export type Action = "create" | "update" | "unchanged";

export interface ImportIssue {
  path: string;
  message: string;
}

export interface ImportPreview {
  providerId: string;
  ok: boolean;
  errors: ImportIssue[];
  counts: Record<EntityType | "roster", Record<Action, number>>;
  /** 已解析、可直接寫入的紀錄（只有 ok 時存在）。 */
  plan: ImportPlan | null;
}

interface ImportPlan {
  competitions: Competition[];
  teams: Team[];
  players: Player[];
  rosters: RosterEntry[];
  series: Series[];
  games: Array<Game & { participants: GameParticipant[]; teamStats: TeamGameStats[] }>;
  links: Array<{ entityType: EntityType; externalId: string; internalId: string }>;
}

// 試算表公式注入（AC-08）：以 = + @ 開頭的文字值。
const FORMULA = /^[=+@]/;

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "x"
  );
}

const emptyCounts = () => ({ create: 0, update: 0, unchanged: 0 });

/** 既有別名在前、新別名附加在後，去除重複。 */
function mergeAliases(existing: readonly string[] | undefined, incoming: readonly string[]) {
  return [...new Set([...(existing ?? []), ...incoming])];
}

export function parseImportFile(text: string): {
  bundle: ImportBundle | null;
  errors: ImportIssue[];
} {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return {
      bundle: null,
      errors: [{ path: "(file)", message: `不是有效的 JSON：${(error as Error).message}` }],
    };
  }
  const result = importBundleSchema.safeParse(raw);
  if (!result.success) {
    return {
      bundle: null,
      errors: result.error.issues.map((i) => ({
        path: i.path.join(".") || "(root)",
        message: i.message,
      })),
    };
  }
  return { bundle: result.data, errors: [] };
}

export function previewImport(
  db: Database.Database,
  bundle: ImportBundle,
  providerId = "manual-import",
  /**
   * 預先對好的外部 ID（`類型|外部 ID` → 內部 ID），例如歷史匯入時 OE 隊伍對到本機既有隊伍。
   * 參照時優先使用，並在寫入時建立對應；這些實體不必出現在匯入檔的 teams／players 中。
   */
  knownLinks: ReadonlyMap<string, string> = new Map(),
): ImportPreview {
  const repo = new EsportsRepository(db);
  const provenance = new ProvenanceRepository(db);
  const errors: ImportIssue[] = [];
  const counts: ImportPreview["counts"] = {
    competition: emptyCounts(),
    team: emptyCounts(),
    player: emptyCounts(),
    series: emptyCounts(),
    game: emptyCounts(),
    roster: emptyCounts(),
  };
  const links: ImportPlan["links"] = [];

  // 公式注入檢查：走訪所有字串值。
  const walk = (value: unknown, path: string) => {
    if (typeof value === "string" && FORMULA.test(value)) {
      errors.push({ path, message: "疑似試算表公式（以 = + @ 開頭），請確認資料來源" });
    } else if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}.${i}`));
    else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, path ? `${path}.${k}` : k);
    }
  };
  walk(bundle, "");

  // 檔內重複的 externalId。
  const checkDuplicates = (list: Array<{ externalId: string }>, section: string) => {
    const seen = new Set<string>();
    list.forEach((x, i) => {
      if (seen.has(x.externalId)) {
        errors.push({
          path: `${section}.${i}.externalId`,
          message: `重複的 externalId：${x.externalId}`,
        });
      }
      seen.add(x.externalId);
    });
  };
  checkDuplicates(bundle.competitions, "competitions");
  checkDuplicates(bundle.teams, "teams");
  checkDuplicates(bundle.players, "players");
  checkDuplicates(bundle.series, "series");

  // 外部 ID → 內部 ID：已映射者沿用，否則產生新的穩定 ID（避免與既有不同來源的 ID 衝突）。
  const taken = new Map<EntityType, Set<string>>();
  for (const [key, internalId] of knownLinks) {
    const [entityType, externalId] = [
      key.slice(0, key.indexOf("|")),
      key.slice(key.indexOf("|") + 1),
    ];
    const existing = provenance.resolveExternalId(providerId, entityType, externalId);
    if (existing === null)
      links.push({ entityType: entityType as EntityType, externalId, internalId });
    else if (existing !== internalId)
      errors.push({
        path: `links.${entityType}.${externalId}`,
        message: `已對應到 ${existing}，與預先對應的 ${internalId} 不同`,
      });
  }
  const resolve = (entityType: EntityType, externalId: string, exists: (id: string) => boolean) => {
    const known = knownLinks.get(`${entityType}|${externalId}`);
    if (known) return { id: known, isNew: false };
    const mapped = provenance.resolveExternalId(providerId, entityType, externalId);
    if (mapped) return { id: mapped, isNew: false };
    const used = taken.get(entityType) ?? new Set<string>();
    taken.set(entityType, used);
    const base = slug(externalId);
    let candidate = base;
    for (let n = 2; exists(candidate) || used.has(candidate); n++) candidate = `${base}-${n}`;
    used.add(candidate);
    links.push({ entityType, externalId, internalId: candidate });
    return { id: candidate, isNew: true };
  };
  const tally = <T>(type: keyof ImportPreview["counts"], existing: T | null, next: T) => {
    if (!existing) counts[type].create++;
    else if (JSON.stringify(existing) === JSON.stringify(next)) counts[type].unchanged++;
    else counts[type].update++;
  };

  const competitionIds = new Map<string, string>();
  const competitions = bundle.competitions.map((c) => {
    // 首版賽事（LCK／LPL／Worlds）是全系統共用的實體：不論來源都對應到同一個 id。
    const canonical = SUPPORTED_COMPETITIONS.some((x) => x.id === c.externalId);
    const { id } = canonical
      ? { id: c.externalId }
      : resolve("competition", c.externalId, (x) => !!repo.competition(x));
    if (canonical && !provenance.resolveExternalId(providerId, "competition", c.externalId)) {
      links.push({ entityType: "competition", externalId: c.externalId, internalId: c.externalId });
    }
    competitionIds.set(c.externalId, id);
    const existing = repo.competition(id);
    // 來源沒提供的欄位（null）不覆蓋既有值。
    const next: Competition = {
      id,
      name: c.name,
      code: c.code,
      kind: c.kind,
      region: c.region ?? existing?.region ?? null,
      season: c.season ?? existing?.season ?? null,
    };
    tally("competition", existing, next);
    return next;
  });

  const teamIds = new Map<string, string>();
  const teams = bundle.teams.map((t) => {
    const { id } = resolve("team", t.externalId, (x) => !!repo.team(x));
    teamIds.set(t.externalId, id);
    const existing = repo.team(id);
    const next: Team = {
      id,
      name: t.name,
      code: t.code,
      // 別名只增不減：合併隊伍、改名留下的舊名不會因重新匯入而消失。
      aliases: mergeAliases(existing?.aliases, t.aliases),
      logoRef: t.logoRef ?? existing?.logoRef ?? null,
    };
    tally("team", existing, next);
    return next;
  });

  const playerIds = new Map<string, string>();
  const players = bundle.players.map((p) => {
    const { id } = resolve("player", p.externalId, (x) => !!repo.player(x));
    playerIds.set(p.externalId, id);
    const existing = repo.player(id);
    const next: Player = {
      id,
      handle: p.handle,
      realName: p.realName ?? existing?.realName ?? null,
      nationality: p.nationality ?? existing?.nationality ?? null,
      aliases: mergeAliases(existing?.aliases, p.aliases),
    };
    tally("player", existing, next);
    return next;
  });

  // 參照：先找本檔，再找資料庫中同來源已映射的實體。
  const ref = (
    map: Map<string, string>,
    type: EntityType,
    externalId: string | null | undefined,
    path: string,
  ): string | null => {
    if (!externalId) return null;
    const id =
      map.get(externalId) ??
      knownLinks.get(`${type}|${externalId}`) ??
      provenance.resolveExternalId(providerId, type, externalId);
    if (!id) errors.push({ path, message: `找不到 ${type}：${externalId}` });
    return id;
  };

  const rosters: RosterEntry[] = bundle.rosters.map((r, i) => {
    const next: RosterEntry = {
      teamId: ref(teamIds, "team", r.team, `rosters.${i}.team`) ?? "",
      playerId: ref(playerIds, "player", r.player, `rosters.${i}.player`) ?? "",
      role: r.role,
      startDate: r.startDate,
      endDate: r.endDate ?? null,
    };
    tally("roster", repo.rosterEntry(next.teamId, next.playerId, next.startDate), next);
    return next;
  });

  const series: Series[] = [];
  const games: ImportPlan["games"] = [];
  bundle.series.forEach((s, i) => {
    const p = `series.${i}`;
    const { id } = resolve("series", s.externalId, (x) => !!repo.series(x));
    const team1Id = ref(teamIds, "team", s.team1, `${p}.team1`);
    const team2Id = ref(teamIds, "team", s.team2, `${p}.team2`);
    if (team1Id && team1Id === team2Id) errors.push({ path: p, message: "同一隊不能對戰自己" });
    const wins = Math.ceil(s.bestOf / 2);
    if ((s.team1Score ?? 0) > wins || (s.team2Score ?? 0) > wins) {
      errors.push({ path: p, message: `BO${s.bestOf} 比分不可超過 ${wins}` });
    }
    const next: Series = {
      id,
      competitionId: ref(competitionIds, "competition", s.competition, `${p}.competition`) ?? "",
      stage: s.stage ?? null,
      scheduledAt: s.scheduledAt,
      bestOf: s.bestOf,
      team1Id,
      team2Id,
      team1Score: s.team1Score ?? null,
      team2Score: s.team2Score ?? null,
      status: s.status,
      dataMode: bundle.dataMode,
    };
    tally("series", repo.series(id), next);
    series.push(next);

    const ordinals = new Set<number>();
    s.games.forEach((g, j) => {
      const gp = `${p}.games.${j}`;
      if (ordinals.has(g.ordinal)) errors.push({ path: gp, message: `重複的局數 ${g.ordinal}` });
      ordinals.add(g.ordinal);
      if (g.ordinal > s.bestOf)
        errors.push({ path: gp, message: `BO${s.bestOf} 沒有第 ${g.ordinal} 局` });
      const gameId = `${id}-g${g.ordinal}`;
      const game: Game = {
        id: gameId,
        seriesId: id,
        ordinal: g.ordinal,
        patchVersion: g.patch ?? null,
        status: g.status,
        blueTeamId: ref(teamIds, "team", g.blue, `${gp}.blue`),
        redTeamId: ref(teamIds, "team", g.red, `${gp}.red`),
        winnerTeamId: ref(teamIds, "team", g.winner, `${gp}.winner`),
        startedAt: g.startedAt ?? null,
        endedAt: g.endedAt ?? null,
        dataMode: bundle.dataMode,
      };
      if (game.winnerTeamId && ![game.blueTeamId, game.redTeamId].includes(game.winnerTeamId)) {
        errors.push({ path: `${gp}.winner`, message: "勝方必須是藍方或紅方" });
      }
      tally("game", repo.game(gameId), game);
      games.push({
        ...game,
        participants: g.participants.map((x, k) => ({
          gameId,
          playerId: ref(playerIds, "player", x.player, `${gp}.participants.${k}.player`) ?? "",
          teamId: ref(teamIds, "team", x.team, `${gp}.participants.${k}.team`) ?? "",
          role: x.role,
          championId: x.champion ?? null,
          stats: x.stats ? toParticipantStats(x.stats) : null,
          items: x.items ?? null,
          spells: x.spells ?? null,
        })),
        teamStats: (g.teamStats ?? []).map((t, k) => {
          const teamId = ref(teamIds, "team", t.team, `${gp}.teamStats.${k}.team`) ?? "";
          if (teamId && ![game.blueTeamId, game.redTeamId].includes(teamId)) {
            errors.push({
              path: `${gp}.teamStats.${k}.team`,
              message: "隊伍數據必須屬於該局藍方或紅方",
            });
          }
          return {
            gameId,
            teamId,
            kills: t.kills ?? null,
            towers: t.towers ?? null,
            inhibitors: t.inhibitors ?? null,
            dragons: t.dragons ?? null,
            barons: t.barons ?? null,
            heralds: t.heralds ?? null,
            grubs: knownVoidGrubs(t.grubs ?? null, s.scheduledAt),
            gold: t.gold ?? null,
            goldDiff15: t.goldDiff15 ?? null,
            firstBlood: t.firstBlood ?? null,
            firstDragon: t.firstDragon ?? null,
            firstHerald: t.firstHerald ?? null,
            firstBaron: t.firstBaron ?? null,
            firstTower: t.firstTower ?? null,
            bans: t.bans,
          };
        }),
      });
    });
  });

  const ok = errors.length === 0;
  return {
    providerId,
    ok,
    errors,
    counts,
    plan: ok ? { competitions, teams, players, rosters, series, games, links } : null,
  };
}

/** 寫入已確認的預覽（單一交易；失敗整批回滾）。 */
export function applyImport(
  db: Database.Database,
  preview: ImportPreview,
  now: () => Date = () => new Date(),
  provider?: SourceProvider,
): { runId: number } {
  if (!preview.ok || !preview.plan) throw new Error("預覽有錯誤，不可寫入");
  const plan = preview.plan;
  const repo = new EsportsRepository(db);
  const provenance = new ProvenanceRepository(db, now);
  provenance.upsertProvider(
    provider ?? {
      id: preview.providerId,
      name: preview.providerId === "esports-fixture" ? "賽事示範資料（自製）" : "手動匯入",
      kind: preview.providerId === "esports-fixture" ? "fixture" : "manual",
      licenseStatus: "approved",
      termsUrl: null,
      checkedAt: null,
    },
  );
  const runId = provenance.startSyncRun(preview.providerId, "esports");
  try {
    repo.transaction(() => {
      plan.competitions.forEach((c) => repo.upsertCompetition(c));
      plan.teams.forEach((t) => repo.upsertTeam(t));
      plan.players.forEach((p) => repo.upsertPlayer(p));
      plan.rosters.forEach((r) => repo.upsertRosterEntry(r));
      plan.series.forEach((s) => repo.upsertSeries(s));
      for (const { participants, teamStats, ...game } of plan.games) {
        repo.upsertGame(game);
        repo.replaceParticipants(game.id, participants);
        // 匯入檔沒有隊伍數據時保留既有資料（例如先匯入賽程、之後才補數據）。
        if (teamStats.length > 0) repo.replaceTeamStats(game.id, teamStats);
      }
      for (const l of plan.links) {
        provenance.linkExternalId(preview.providerId, l.entityType, l.externalId, l.internalId);
      }
      const fetchedAt = now().toISOString();
      for (const s of plan.series) {
        provenance.recordObservation({
          providerId: preview.providerId,
          syncRunId: runId,
          entityType: "series",
          entityId: s.id,
          dataMode: s.dataMode,
          confidence: s.dataMode === "simulated" ? "simulated" : "manual",
          licenseStatus: "approved",
          fetchedAt,
        });
      }
    });
  } catch (error) {
    provenance.finishSyncRun(runId, { status: "failed", error: (error as Error).message });
    throw error;
  }
  const written =
    plan.competitions.length +
    plan.teams.length +
    plan.players.length +
    plan.series.length +
    plan.games.length;
  provenance.finishSyncRun(runId, { status: "succeeded", itemsWritten: written });
  return { runId };
}

function toParticipantStats(
  x: NonNullable<ImportBundle["series"][number]["games"][number]["participants"][number]["stats"]>,
): ParticipantStats {
  return Object.fromEntries(
    PARTICIPANT_STAT_KEYS.map((k) => [k, x[k] ?? null]),
  ) as unknown as ParticipantStats;
}
