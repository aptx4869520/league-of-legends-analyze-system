import Link from "next/link";
import { GameImage } from "@/features/catalog/game-image";
import { ChampionHover } from "@/features/catalog/champion-icon";
import { ObjectiveCount, ObjectiveIcon, RoleBadge, SplitBar } from "@/features/common/viz";
import { ROLES, type Team } from "@/lib/domain/esports";
import { damageShares, formatKda, formatThousands, kdaRatio } from "@/lib/stats/kda";
import type { GameDetail } from "@/server/services/esports/schedule-service";
import { Missing, orMissing } from "@/features/common/missing";

type Participant = GameDetail["participants"][number];
type TeamStat = GameDetail["teamStats"][number];

interface Side {
  team: Team | null;
  teamId: string | null;
  color: "blue" | "red";
  won: boolean;
  players: Participant[];
  stat: TeamStat | null;
}

const ROLE_ORDER = new Map(ROLES.map((r, i) => [r, i]));

function sides(game: GameDetail, teams: Map<string, Team>): [Side, Side] {
  const make = (teamId: string | null, color: "blue" | "red"): Side => ({
    team: teamId ? (teams.get(teamId) ?? null) : null,
    teamId,
    color,
    won: !!teamId && game.winnerTeamId === teamId,
    players: game.participants
      .filter((p) => p.teamId === teamId)
      .sort((a, b) => (ROLE_ORDER.get(a.role) ?? 9) - (ROLE_ORDER.get(b.role) ?? 9)),
    stat: game.teamStats.find((t) => t.teamId === teamId) ?? null,
  });
  return [make(game.blueTeamId, "blue"), make(game.redTeamId, "red")];
}

/** 隊伍擊殺：優先用隊伍數據，否則由選手加總（任一未知則為 null）。 */
function teamKills(side: Side): number | null {
  if (side.stat?.kills !== null && side.stat?.kills !== undefined) return side.stat.kills;
  if (side.players.length === 0) return null;
  const ks = side.players.map((p) => p.stats?.kills ?? null);
  return ks.some((k) => k === null) ? null : (ks as number[]).reduce((a, b) => a + b, 0);
}

function teamGold(side: Side): number | null {
  if (side.stat?.gold !== null && side.stat?.gold !== undefined) return side.stat.gold;
  if (side.players.length === 0) return null;
  const gs = side.players.map((p) => p.stats?.gold ?? null);
  return gs.some((g) => g === null) ? null : (gs as number[]).reduce((a, b) => a + b, 0);
}

/** 藍方、紅方擊殺（收合列用）；未知時為 null。 */
export function gameKills(game: GameDetail): [number | null, number | null] {
  const [blue, red] = sides(game, new Map());
  return [teamKills(blue), teamKills(red)];
}

export function hasPostGameStats(game: GameDetail): boolean {
  return game.teamStats.length > 0 || game.participants.some((p) => p.stats);
}

/** 單局賽後數據（H-10，參考 Sheep Summary／Game Stats／Damage Distribution）。 */
export function GameStats({ game, teams }: { game: GameDetail; teams: Map<string, Team> }) {
  const [blue, red] = sides(game, teams);
  return (
    <div className="mt-1 space-y-6">
      <Summary blue={blue} red={red} />
      {[blue, red]
        .sort((a, b) => Number(b.won) - Number(a.won))
        .map((side) => (
          <PlayerTable key={side.color} side={side} />
        ))}
      <DamageDistribution blue={blue} red={red} />
    </div>
  );
}

function SideName({ side }: { side: Side }) {
  return (
    <span className={`font-semibold ${side.color === "blue" ? "text-blue-side" : "text-red-side"}`}>
      {side.team?.code ?? "TBD"}
    </span>
  );
}

function Summary({ blue, red }: { blue: Side; red: Side }) {
  const bk = teamKills(blue);
  const rk = teamKills(red);
  const bg = teamGold(blue);
  const rg = teamGold(red);
  const objective = (side: Side, reverse: boolean) => (
    <div className={`flex flex-wrap gap-x-4 gap-y-2 ${reverse ? "justify-end" : ""}`}>
      <ObjectiveCount kind="tower" value={side.stat?.towers ?? null} reverse={reverse} dimZero />
      <ObjectiveCount
        kind="inhibitor"
        value={side.stat?.inhibitors ?? null}
        reverse={reverse}
        dimZero
      />
      <ObjectiveCount kind="dragon" value={side.stat?.dragons ?? null} reverse={reverse} dimZero />
      <ObjectiveCount kind="grubs" value={side.stat?.grubs ?? null} reverse={reverse} dimZero />
      <ObjectiveCount kind="herald" value={side.stat?.heralds ?? null} reverse={reverse} dimZero />
      <ObjectiveCount kind="baron" value={side.stat?.barons ?? null} reverse={reverse} dimZero />
    </div>
  );
  return (
    <div className="text-sm">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border py-3">
        <p className="flex items-center gap-2">
          <SideName side={blue} />
          <ObjectiveIcon kind="kill" className={blue.won ? "text-win" : "text-muted"} />
          <span className={`text-2xl font-bold tabular-nums ${blue.won ? "text-win" : ""}`}>
            {bk ?? <Missing />}
          </span>
        </p>
        <span className="text-xs text-muted">Kills</span>
        <p className="flex items-center justify-end gap-2">
          <span className={`text-2xl font-bold tabular-nums ${red.won ? "text-win" : ""}`}>
            {rk ?? <Missing />}
          </span>
          <ObjectiveIcon kind="kill" className={red.won ? "text-win" : "text-muted"} />
          <SideName side={red} />
        </p>
      </div>
      {blue.stat?.bans.length || red.stat?.bans.length ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border py-2">
          <BanList bans={blue.stat?.bans ?? []} />
          <span className="text-xs text-muted">Bans</span>
          <BanList bans={red.stat?.bans ?? []} reverse />
        </div>
      ) : null}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border py-3">
        {objective(blue, false)}
        <span className="text-xs text-muted">Objectives</span>
        {objective(red, true)}
      </div>
      <div className="py-3">
        <div className="flex items-baseline justify-between tabular-nums">
          <span className="font-semibold">{formatThousands(bg)}</span>
          <span className="text-xs text-muted">Gold</span>
          <span className="font-semibold">{formatThousands(rg)}</span>
        </div>
        <div className="mt-2">
          <SplitBar left={bg} right={rg} leftClass="bg-blue-side" rightClass="bg-red-side" />
        </div>
      </div>
    </div>
  );
}

function BanList({ bans, reverse = false }: { bans: TeamStat["bans"]; reverse?: boolean }) {
  if (bans.length === 0) return <Missing className="text-xs" />;
  return (
    <ul className={`flex flex-wrap gap-1 ${reverse ? "justify-end" : ""}`}>
      {bans.map((b, i) => (
        <li key={`${b.id}-${i}`} className="opacity-60 grayscale" title={b.name ?? b.id}>
          {b.image ? (
            <ChampionHover src={b.image}>
              <GameImage src={b.image} alt={b.name ?? b.id} label={b.name ?? "?"} size={24} />
            </ChampionHover>
          ) : (
            <span className="text-xs text-muted">{b.name ?? b.id}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function PlayerTable({ side }: { side: Side }) {
  if (side.players.length === 0) return null;
  // 同隊最高暗黃色（UI_DESIGN 第 9 條）。
  const best = (pick: (s: NonNullable<Participant["stats"]>) => number | null | undefined) => {
    const top = Math.max(0, ...side.players.map((p) => (p.stats ? (pick(p.stats) ?? 0) : 0)));
    return (value: number | null | undefined) =>
      top > 0 && value === top ? "font-semibold text-warn/85" : "";
  };
  const bestCs = best((s) => s.cs);
  const bestGold = best((s) => s.gold);
  const bestDamage = best((s) => s.damage);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] table-fixed text-sm">
        <caption className="border-b border-border pb-2 text-left">
          <SideName side={side} />
          <span className="ml-2 text-muted">{side.team?.name}</span>
          {side.won && <span className="ml-2 text-xs font-semibold text-win">Victory</span>}
        </caption>
        {/* 固定欄寬：兩隊的表才會上下對齊。 */}
        <colgroup>
          <col />
          <col className="w-32" />
          <col className="w-20" />
          <col className="w-24" />
          <col className="w-24" />
        </colgroup>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="py-1.5 pr-3 text-left font-normal">
              Player
            </th>
            <th scope="col" className="px-2 py-1.5 text-center font-normal">
              K / D / A
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-normal">
              CS
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-normal">
              Gold
            </th>
            <th scope="col" className="py-1.5 pl-2 text-right font-normal">
              Damage
            </th>
          </tr>
        </thead>
        <tbody>
          {side.players.map((p) => {
            const st = p.stats;
            const kda =
              st && st.kills !== null && st.deaths !== null && st.assists !== null
                ? kdaRatio(st.kills, st.deaths, st.assists)
                : null;
            return (
              <tr key={p.playerId} className="border-t border-border">
                <td className="py-1.5 pr-3">
                  <span className="flex items-center gap-2">
                    <RoleBadge role={p.role} />
                    {p.championImage ? (
                      <ChampionHover src={p.championImage}>
                        <GameImage
                          src={p.championImage}
                          alt=""
                          label={p.championName ?? "?"}
                          size={28}
                        />
                      </ChampionHover>
                    ) : (
                      <span className="h-7 w-7 shrink-0 rounded bg-surface-raised" />
                    )}
                    <span className="min-w-0">
                      <Link
                        href={`/players/${p.playerId}`}
                        className="block truncate font-medium hover:text-warn"
                      >
                        {p.handle}
                      </Link>
                      <span className="block truncate text-xs text-muted">
                        {p.championName ?? <Missing />}
                      </span>
                    </span>
                  </span>
                </td>
                <td className="px-2 py-1.5 text-center tabular-nums">
                  {st && st.kills !== null && st.deaths !== null && st.assists !== null ? (
                    <>
                      <span className="font-semibold">
                        {st.kills}
                        <span className="text-muted">/</span>
                        <span className="text-loss">{st.deaths}</span>
                        <span className="text-muted">/</span>
                        {st.assists}
                      </span>
                      <span className="block text-xs text-muted">{formatKda(kda)} KDA</span>
                    </>
                  ) : (
                    <Missing />
                  )}
                </td>
                <td className={`px-2 py-1.5 text-right tabular-nums ${bestCs(st?.cs)}`}>
                  {st?.cs ?? <Missing />}
                </td>
                <td className={`px-2 py-1.5 text-right tabular-nums ${bestGold(st?.gold)}`}>
                  {formatThousands(st?.gold ?? null)}
                </td>
                <td className={`py-1.5 pl-2 text-right tabular-nums ${bestDamage(st?.damage)}`}>
                  {formatThousands(st?.damage ?? null)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** 傷害分布：各路線佔隊伍總傷害的比例，雙方並列（以長條取代雷達圖，數字可直接比較）。 */
function DamageDistribution({ blue, red }: { blue: Side; red: Side }) {
  const byRole = (side: Side) => {
    const shares = damageShares(side.players.map((p) => p.stats?.damage ?? null));
    return new Map(side.players.map((p, i) => [p.role, shares[i]]));
  };
  const b = byRole(blue);
  const r = byRole(red);
  if ([...b.values(), ...r.values()].every((v) => v === null || v === undefined)) return null;
  const max = Math.max(...[...b.values(), ...r.values()].map((v) => v ?? 0), 0.01);
  const pct = (v: number | null | undefined) =>
    v === null || v === undefined ? "–" : `${Math.round(v * 1000) / 10}%`;
  return (
    <div className="text-sm">
      <p className="border-b border-border pb-2 text-xs text-muted">傷害分布（佔隊伍總傷害）</p>
      <ul className="divide-y divide-border">
        {ROLES.map((role) => (
          <li
            key={role}
            className="grid grid-cols-[minmax(0,1fr)_3.5rem_minmax(0,1fr)] items-center gap-2 py-1.5"
          >
            <span className="flex items-center justify-end gap-2">
              <span className="shrink-0 tabular-nums">{orMissing(pct(b.get(role)))}</span>
              <span
                className="h-2 w-full max-w-40 min-w-0 flex-1 rounded-full bg-surface-raised"
                aria-hidden="true"
              >
                <span
                  className="bar-grad-rev ml-auto block h-1 rounded-full bg-blue-side"
                  style={{ width: `${((b.get(role) ?? 0) / max) * 100}%` }}
                />
              </span>
            </span>
            <span className="flex items-center justify-center">
              <RoleBadge role={role} size={14} />
            </span>
            <span className="flex items-center gap-2">
              <span
                className="h-2 w-full max-w-40 min-w-0 flex-1 rounded-full bg-surface-raised"
                aria-hidden="true"
              >
                <span
                  className="bar-grad block h-1 rounded-full bg-red-side"
                  style={{ width: `${((r.get(role) ?? 0) / max) * 100}%` }}
                />
              </span>
              <span className="shrink-0 tabular-nums">{orMissing(pct(r.get(role)))}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between py-1.5 text-xs text-muted">
        <SideName side={blue} />
        <SideName side={red} />
      </p>
    </div>
  );
}
