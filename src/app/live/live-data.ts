/**
 * 即時分析頁與系列賽頁「分析」分類共用的資料整理（ADR-072）：英雄與符文目錄、隊伍頁連結、
 * 本機賽後資料的補充欄位、虎撲評分卡的選手資料。
 */
import type { ChampionRef } from "@/features/live/live-game-panel";
import type { HupuPerson } from "@/features/live/hupu-score-card";
import type { LiveDraft } from "@/features/draft/bp-simulator";
import type { SeriesDraftGame } from "@/lib/draft/simulator";
import { championImageUrl } from "@/lib/catalog/images";
import {
  ROLE_ORDER,
  type LiveGameView,
  type LivePostGameExtra,
  type LiveScheduleItem,
} from "@/lib/live/live-game";
import type { Team } from "@/lib/domain/esports";
import { DEFAULT_LOCALE, getCatalogService } from "@/server/services/catalog/catalog-service";
import { loadRuneCatalog } from "@/server/services/catalog/rune-catalog";
import { competitionIdForLeague } from "@/server/services/esports/live-game-service";
import { teamMatchesName } from "@/server/services/esports/live-score-service";
import type { getScheduleService } from "@/server/services/esports/schedule-service";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";
import { playerPhotoSrc, teamLogoSrc } from "@/server/services/media/media-service";

/** 英雄（依代稱）、符文、召喚師技能目錄。 */
export async function liveCatalog() {
  const catalog = getCatalogService();
  const version = catalog.resolveVersion().version;
  const champions: Record<string, ChampionRef> = {};
  if (version)
    for (const c of catalog.champions(version))
      champions[c.slug] = {
        id: c.id,
        slug: c.slug,
        version,
        name: c.name,
        image: championImageUrl(version, c.image),
      };
  const runeCatalog = version ? await loadRuneCatalog(version, DEFAULT_LOCALE) : null;
  return {
    version,
    champions,
    runes: runeCatalog?.runes ?? {},
    spells: runeCatalog?.spells ?? {},
  };
}

/** 隊伍頁連結：把 lolesports 的兩隊對應到本機系列賽的兩隊（代碼、名稱或別名），對不到的不連結。 */
export function liveTeamHrefs(
  item: LiveScheduleItem | null,
  local: { team1: Team | null; team2: Team | null } | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of item?.teams ?? []) {
    const team = [local?.team1, local?.team2].find((x) =>
      teamMatchesName(x ?? null, t.code, t.name),
    );
    if (team) out[t.code] = `/teams/${team.id}`;
  }
  return out;
}

/**
 * lolesports 隊伍代碼 → 本機 Logo（/media）。立體光影要用 Logo 當遮罩，lolesports 的圖沒有開放跨來源（CORS）不能用；
 * 本機圖也不必每次從外部載入。對不到本機隊伍或沒有圖片的不列，呼叫端退回 lolesports 的圖。
 */
export function liveLocalLogos(
  item: LiveScheduleItem | null,
  local: { team1: Team | null; team2: Team | null } | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of item?.teams ?? []) {
    const team = [local?.team1, local?.team2].find((x) =>
      teamMatchesName(x ?? null, t.code, t.name),
    );
    const src = team ? teamLogoSrc(team.id) : null;
    if (src) out[t.code] = src;
  }
  return out;
}

export type LocalGame = NonNullable<
  ReturnType<ReturnType<typeof getScheduleService>["seriesDetail"]>
>["games"][number];

/** 本機已匯入賽後資料的對局，整理成即時分析需要的補充欄位（只取有隊伍數據或選手數據者）。 */
export function postGameExtras(games: LocalGame[]): LivePostGameExtra[] {
  return games
    .filter((g) => g.teamStats.length > 0 || g.participants.some((p) => p.stats))
    .map((g) => {
      const side = (teamId: string | null) => {
        const stat = g.teamStats.find((t) => t.teamId === teamId);
        const damageByChampion: Record<string, number> = {};
        const spellsByChampion: Record<string, string[]> = {};
        const visionByChampion: Record<string, number> = {};
        const gd15ByChampion: Record<string, number> = {};
        const dtpmByChampion: Record<string, number> = {};
        const firstBloodByChampion: Record<
          string,
          NonNullable<LocalGame["participants"][number]["firstBlood"]>
        > = {};
        for (const p of g.participants) {
          if (p.teamId !== teamId || !p.championSlug) continue;
          if (p.stats?.damage != null) damageByChampion[p.championSlug] = p.stats.damage;
          if (p.spells) spellsByChampion[p.championSlug] = p.spells;
          if (p.stats?.visionScore != null) visionByChampion[p.championSlug] = p.stats.visionScore;
          if (p.stats?.goldDiff15 != null) gd15ByChampion[p.championSlug] = p.stats.goldDiff15;
          if (p.dtpm != null) dtpmByChampion[p.championSlug] = p.dtpm;
          if (p.firstBlood) firstBloodByChampion[p.championSlug] = p.firstBlood;
        }
        return {
          heralds: stat?.heralds ?? null,
          grubs: stat?.grubs ?? null,
          bans: (stat?.bans ?? []).map((b) => ({ name: b.name ?? b.id, image: b.image })),
          damageByChampion,
          spellsByChampion,
          visionByChampion,
          gd15ByChampion,
          dtpmByChampion,
          firstBloodByChampion,
        };
      };
      const minutes =
        g.startedAt && g.endedAt
          ? (Date.parse(g.endedAt) - Date.parse(g.startedAt)) / 60_000
          : null;
      return {
        gameNumber: g.ordinal,
        minutes: minutes !== null && minutes >= 10 && minutes <= 90 ? minutes : null,
        winner: !g.winnerTeamId
          ? null
          : g.winnerTeamId === g.blueTeamId
            ? "blue"
            : g.winnerTeamId === g.redTeamId
              ? "red"
              : null,
        blue: side(g.blueTeamId),
        red: side(g.redTeamId),
      } satisfies LivePostGameExtra;
    });
}

/**
 * 虎撲評分卡的選手資料（依小寫名字）：位置、Leaguepedia 定裝照與各局英雄取本機匯入的對局；
 * 尚未匯入時位置改用局內選手資料。
 */
export function liveHupuPeople(
  games: LocalGame[],
  players: LiveGameView["players"],
): Record<string, HupuPerson> {
  const people: Record<string, HupuPerson> = {};
  for (const g of games)
    for (const p of g.participants) {
      const person = (people[p.handle.toLowerCase()] ??= {
        role: p.role === "bot" ? "bottom" : p.role,
        photo: playerPhotoSrc(p.playerId),
        champions: {},
      });
      if (p.championName)
        person.champions[g.ordinal] = { name: p.championName, image: p.championImage };
    }
  for (const p of players ?? [])
    people[p.name.toLowerCase()] ??= { role: p.role, photo: null, champions: {} };
  return people;
}

/**
 * LIVE 頁的 BP 區（使用者 2026-11-06）：回傳要顯示 BP 的那一局，系列賽已結束時回傳 null。
 * 這一局有沒有局內資料由 LiveGamePanel 判斷（它每 15 秒更新；伺服器每 60 秒才更新一次，取單局資料還可能逾時，
 * 由這裡判斷會讓 BP 區來不及退場、甚至消失後又出現）。
 * BP 進行中來源通常還沒有這一局，藍紅方先依賽程順序（sidesKnown=false，頁面提示可按 Swap）。
 */
export function liveDraftFor(
  item: LiveScheduleItem | null,
  game: LiveGameView | null,
  local: { team1: Team | null; team2: Team | null } | null,
): LiveDraft | null {
  if (!item || item.state === "completed") return null;
  const target =
    item.games.find((g) => g.state === "inProgress") ??
    item.games.find((g) => g.state === "unstarted");
  if (!target) return null;
  const [a, b] = item.teams;
  if (!a || !b) return null;
  // 對到本機隊伍時用本機代碼（BP 介面的預測、英雄池才查得到名單）。
  const code = (t: { code: string; name: string }) =>
    [local?.team1, local?.team2].find((x) => teamMatchesName(x ?? null, t.code, t.name))?.code ??
    t.code;
  const competitionId = competitionIdForLeague(item.leagueSlug);
  return {
    eventId: item.eventId,
    gameNumber: target.number,
    bestOf: item.bestOf,
    patch: game?.patch ?? null,
    sidesKnown: false,
    startsAt: item.startTime,
    competitionLogo: competitionId ? competitionLogoSrc(competitionId) : null,
    competitionId: competitionId ?? null,
    blue: { code: code(a), name: a.name, wins: a.gameWins },
    red: { code: code(b), name: b.name, wins: b.gameWins },
  };
}

/** 局內資料整理出的最終 BP：雙方隊伍代碼與依位置（上、野、中、下、輔）排好的英雄 ID。 */
export interface LiveDraftFinal {
  eventId: string;
  gameNumber: number;
  blue: { code: string; picks: string[] };
  red: { code: string; picks: string[] };
}

/**
 * 開賽後用局內資料校正存下的 BP（使用者 2026-11-06：BP 結束後選手會換位，存下的順序是選的順序）。
 * 這一局有局內資料時回傳每位選手實際用的英雄（依位置排序）；隊伍代碼與 liveDraftFor 一致（對到本機時用本機代碼）。
 */
export function liveDraftFinal(
  item: LiveScheduleItem | null,
  game: LiveGameView | null,
  local: { team1: Team | null; team2: Team | null } | null,
  champions: Record<string, ChampionRef>,
): LiveDraftFinal | null {
  if (!item || !game || game.state === "unstarted" || !game.blue || !game.red) return null;
  const picks = (side: "blue" | "red") =>
    ROLE_ORDER.map(
      (role) =>
        champions[game.players.find((p) => p.side === side && p.role === role)?.champion ?? ""]
          ?.id ?? "",
    );
  const blue = picks("blue");
  const red = picks("red");
  if ([...blue, ...red].some((id) => !id)) return null;
  const code = (t: { code: string; name: string }) =>
    [local?.team1, local?.team2].find((x) => teamMatchesName(x ?? null, t.code, t.name))?.code ??
    t.code;
  return {
    eventId: item.eventId,
    gameNumber: game.gameNumber,
    blue: { code: code(game.blue), picks: blue },
    red: { code: code(game.red), picks: red },
  };
}

/**
 * 系列賽頁 BP 紀錄（使用者 2026-11-06）：每局的禁選，本機賽後資料優先（禁用只有這裡有），
 * 選用缺的局用賽後存檔補（archive 為 LiveGameView，選手依位置，英雄是代稱）。
 */
export function seriesDraftGames(
  localGames: LocalGame[],
  archived: Record<string, LiveGameView>,
  teamCode: (teamId: string | null) => string | null,
  champions: Record<string, ChampionRef>,
  winners: Readonly<Record<number, string>> = {},
): SeriesDraftGame[] {
  const numbers = new Set([
    ...localGames.map((g) => g.ordinal),
    ...Object.keys(archived).map(Number),
  ]);
  const LOCAL_ROLES = ["top", "jungle", "mid", "bot", "support"];
  const out: SeriesDraftGame[] = [];
  for (const number of [...numbers].sort((a, b) => a - b)) {
    const local = localGames.find((g) => g.ordinal === number);
    const view = archived[String(number)];
    const localPicks = (teamId: string | null) => {
      const list = LOCAL_ROLES.map(
        (role) =>
          local?.participants.find((p) => p.teamId === teamId && p.role === role)?.championId ?? "",
      );
      return list.every(Boolean) ? list : [];
    };
    const viewPicks = (side: "blue" | "red") => {
      const list = ROLE_ORDER.map(
        (role) =>
          champions[view?.players.find((p) => p.side === side && p.role === role)?.champion ?? ""]
            ?.id ?? "",
      );
      return list.every(Boolean) ? list : [];
    };
    const bans = (teamId: string | null) =>
      local?.teamStats.find((t) => t.teamId === teamId)?.bans.map((b) => b.id) ?? [];
    const blueId = local?.blueTeamId ?? null;
    const redId = local?.redTeamId ?? null;
    const blueLocal = localPicks(blueId);
    const redLocal = localPicks(redId);
    const game: SeriesDraftGame = {
      number,
      gameId: local?.id ?? null,
      names: {
        blue: teamCode(blueId) ?? view?.blue?.code ?? "Blue",
        red: teamCode(redId) ?? view?.red?.code ?? "Red",
      },
      bans: { blue: bans(blueId), red: bans(redId) },
      picks: {
        blue: blueLocal.length ? blueLocal : viewPicks("blue"),
        red: redLocal.length ? redLocal : viewPicks("red"),
      },
      winner:
        (local?.winnerTeamId ? teamCode(local.winnerTeamId) : null) ?? winners[number] ?? null,
      patch: view?.patch ?? local?.patchVersion ?? null,
    };
    if ([...game.bans.blue, ...game.bans.red, ...game.picks.blue, ...game.picks.red].length > 0)
      out.push(game);
  }
  return out;
}
