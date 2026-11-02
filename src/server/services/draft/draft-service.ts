import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import {
  checkNextAction,
  DEFAULT_RULESET_ID,
  getRuleset,
  nextStep,
  type DraftEntry,
  type DraftStep,
  type Ruleset,
} from "@/lib/draft/rules";
import type { Player, Role, SeriesView, Team } from "@/lib/domain/esports";
import { getDatabase } from "@/server/db/client";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { DraftRepository } from "@/server/repositories/draft-repository";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";

export interface PoolChampion {
  championId: string;
  games: number;
  wins: number;
  /** 時間窗內，本隊只有這位選手用過此英雄。 */
  onlyThisPlayer: boolean;
}

export interface PlayerPool {
  player: Player;
  role: Role | "sub" | "coach";
  champions: PoolChampion[];
}

export interface DraftBoard {
  series: SeriesView;
  gameId: string;
  ordinal: number;
  blueTeam: Team | null;
  redTeam: Team | null;
  ruleset: Ruleset;
  entries: DraftEntry[];
  next: (DraftStep & { seq: number }) | null;
  fearlessLocked: string[];
  latestPick: {
    championId: string;
    side: "blue" | "red";
    players: Array<{ handle: string; games: number; wins: number }>;
  } | null;
  pools: { blue: PlayerPool[]; red: PlayerPool[] };
  catalogVersion: string | null;
}

export type DraftResult = { ok: true } | { ok: false; error: string };

export class DraftService {
  private readonly drafts: DraftRepository;
  private readonly esports: EsportsRepository;
  private readonly catalog: CatalogRepository;
  private readonly provenance: ProvenanceRepository;

  constructor(
    private readonly db: Database.Database,
    private readonly now: () => Date = () => new Date(),
    private readonly locale = DEFAULT_LOCALE,
  ) {
    this.drafts = new DraftRepository(db);
    this.esports = new EsportsRepository(db);
    this.catalog = new CatalogRepository(db);
    this.provenance = new ProvenanceRepository(db, now);
  }

  private rulesetFor(gameId: string, competitionId: string): Ruleset {
    const stored = this.drafts.entries(gameId)[0]?.rulesetId;
    const configured = SUPPORTED_COMPETITIONS.find((c) => c.id === competitionId)?.rulesetId;
    return (
      getRuleset(stored ?? configured ?? DEFAULT_RULESET_ID) ?? getRuleset(DEFAULT_RULESET_ID)!
    );
  }

  board(gameId: string, preferredRulesetId?: string | null): DraftBoard | null {
    const game = this.esports.game(gameId);
    if (!game) return null;
    const series = this.esports.series(game.seriesId);
    if (!series) return null;
    const stored = this.drafts.entries(gameId);
    // 尚未有任何 BP 時，可預覽其他規則；開始後固定使用已記錄的規則。
    const ruleset =
      stored.length === 0 && preferredRulesetId && getRuleset(preferredRulesetId)
        ? getRuleset(preferredRulesetId)!
        : this.rulesetFor(gameId, series.competitionId);
    const entries: DraftEntry[] = stored.map(({ seq, side, type, championId }) => ({
      seq,
      side,
      type,
      championId,
    }));
    const locked = ruleset.fearless
      ? this.drafts.pickedInEarlierGames(series.id, game.ordinal)
      : new Set<string>();
    const blueTeam = game.blueTeamId ? this.esports.team(game.blueTeamId) : null;
    const redTeam = game.redTeamId ? this.esports.team(game.redTeamId) : null;
    const pools = {
      blue: blueTeam ? this.teamPool(blueTeam.id) : [],
      red: redTeam ? this.teamPool(redTeam.id) : [],
    };

    const lastPick = [...entries].reverse().find((e) => e.type === "pick" && e.championId);
    const latestPick = lastPick
      ? {
          championId: lastPick.championId!,
          side: lastPick.side,
          players: pools[lastPick.side]
            .map((p) => {
              const c = p.champions.find((x) => x.championId === lastPick.championId);
              return c ? { handle: p.player.handle, games: c.games, wins: c.wins } : null;
            })
            .filter((x): x is { handle: string; games: number; wins: number } => x !== null),
        }
      : null;

    return {
      series: this.esports.view(series),
      gameId,
      ordinal: game.ordinal,
      blueTeam,
      redTeam,
      ruleset,
      entries,
      next: nextStep(ruleset, entries),
      fearlessLocked: [...locked],
      latestPick,
      pools,
      catalogVersion: this.catalog.activePatch(this.locale)?.version ?? null,
    };
  }

  act(gameId: string, championId: string | null, rulesetId?: string | null): DraftResult {
    const board = this.board(gameId, rulesetId);
    if (!board) return { ok: false, error: "找不到對局" };
    if (championId !== null) {
      const version = board.catalogVersion;
      const known = version ? this.catalog.championNames(version, this.locale) : new Map();
      if (!known.has(championId)) return { ok: false, error: "未知的英雄" };
    }
    const check = checkNextAction(
      board.ruleset,
      board.entries,
      championId,
      new Set(board.fearlessLocked),
    );
    if (!check.ok) return check;
    this.drafts.insert(gameId, { seq: check.seq, ...check.step, championId }, board.ruleset.id);
    return { ok: true };
  }

  undo(gameId: string): DraftResult {
    const entries = this.drafts.entries(gameId);
    const last = entries.at(-1);
    if (!last) return { ok: false, error: "尚無 BP 紀錄" };
    this.db.transaction(() => {
      this.drafts.deleteSeq(gameId, last.seq);
      this.provenance.recordManualEdit({
        entityType: "draft_action",
        entityId: `${gameId}#${last.seq}`,
        field: "championId",
        before: last.championId,
        after: null,
        reason: "復原 BP",
      });
    })();
    return { ok: true };
  }

  /** 已匯入比賽中，本隊目前名單的英雄池（含「只有他會用」）。 */
  teamPool(teamId: string): PlayerPool[] {
    const today = this.now().toISOString().slice(0, 10);
    const roster = this.esports.roster(teamId, today).filter((r) => r.role !== "coach");
    const raw = roster.map((r) => {
      const counts = new Map<string, { games: number; wins: number }>();
      for (const g of this.esports.playerGames(r.playerId)) {
        if (g.teamId !== teamId || !g.championId || g.won === null) continue;
        const c = counts.get(g.championId) ?? { games: 0, wins: 0 };
        c.games++;
        if (g.won) c.wins++;
        counts.set(g.championId, c);
      }
      return { roster: r, counts };
    });
    const usage = new Map<string, number>();
    for (const p of raw) for (const id of p.counts.keys()) usage.set(id, (usage.get(id) ?? 0) + 1);
    return raw.map(({ roster: r, counts }) => ({
      player: r.player,
      role: r.role,
      champions: [...counts.entries()]
        .map(([championId, c]) => ({
          championId,
          ...c,
          onlyThisPlayer: usage.get(championId) === 1,
        }))
        .sort((a, b) => b.games - a.games || a.championId.localeCompare(b.championId)),
    }));
  }
}

export function getDraftService(): DraftService {
  return new DraftService(getDatabase());
}
