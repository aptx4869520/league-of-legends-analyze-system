import Link from "next/link";
import { championImageUrl } from "@/lib/catalog/images";
import { itemTier } from "@/lib/catalog/item-groups";
import type { Champion, Item, WikiChampion } from "@/lib/domain/catalog";
import { pct } from "@/lib/stats/rates";
import type {
  ChampionPlayerStat,
  ChampionItemsResult,
  ChampionStat,
  MatchupStat,
  StatsResult,
} from "@/server/services/stats/stats-service";
import { Ban, type LucideIcon, Percent, Pointer, ClipboardList } from "@/features/common/icons";
import { NoteTip, Tip } from "@/features/common/tip";
import { MiniBar, rateTone, RoleBadge, gamesLabel } from "@/features/common/viz";
import type { WinRateTrend } from "@/lib/stats/champion-insights";
import { WinRateTrendMark } from "./champion-insights-view";
import { PlayerPhoto } from "@/features/common/player-photo";
import { LogoGlow } from "@/features/common/logo-glow";
import { TeamMark } from "@/features/schedule/team-mark";
import { ItemIcon } from "./item-icon";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { formatKda, kdaRatio } from "@/lib/stats/kda";
import { GameImage } from "./game-image";
import { FitText } from "@/features/common/fit-text";
import { RadarChart } from "@/features/common/radar-chart";
import type { RadarAxis } from "@/lib/stats/radar";
import { Missing, orMissing } from "@/features/common/missing";

/** 剋星／克制至少要有的對位場次（職業賽樣本少，避免 1 場就排名）。 */
export const MIN_MATCHUP_GAMES = 3;

function Tile({
  icon: Icon,
  label,
  value,
  sub,
  bar,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  sub: React.ReactNode;
  bar?: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="text-muted">
        <Tip label={label} mode="float" focusable>
          <Icon size={14} />
        </Tip>
      </p>
      <p className="mt-1 text-xl font-semibold whitespace-nowrap tabular-nums">
        {orMissing(value)}
      </p>
      {bar && <div className="mt-1">{bar}</div>}
      <p className="mt-0.5 text-[0.6875rem] whitespace-nowrap text-muted tabular-nums">{sub}</p>
    </div>
  );
}

/** 標題旁的職業賽數字：勝率（紅綠，樣本不足灰色）、選用率、禁用率、BP%（Fearless：選、禁或被鎖定）。 */
export function ProStatTiles({
  stat,
  result,
  trend = null,
}: {
  stat: ChampionStat | undefined;
  result: StatsResult;
  trend?: WinRateTrend | null;
}) {
  if (result.games === 0) return <NoteTip label="此範圍尚無已匯入的比賽資料。" />;
  const picks = stat?.picks ?? 0;
  const rate = stat?.winRate.rate ?? null;
  return (
    // 依數據區自身寬度切換：不足 36rem 兩欄兩列，夠寬才四欄一排，副行不換行也不擠到隔壁格（使用者 2026-11-12）。
    // 最後一欄（BP% 的位置統計）至少等於內容寬，預留五個位置都出現的空間；前面幾欄平分剩餘寬度。
    <div className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(max-content,1fr)] gap-x-5 gap-y-3 @[36rem]:grid-cols-[repeat(3,minmax(0,1fr))_minmax(max-content,1.25fr)]">
        <Tile
          icon={Percent}
          label="勝率"
          value={
            <>
              <span className={rateTone(rate, picks)}>
                {rate === null ? <Missing /> : pct(rate)}
              </span>
              <WinRateTrendMark trend={trend} />
            </>
          }
          // 與右邊三格一樣附比例線條（使用者 2026-11-12），50% 以上綠、以下紅。
          bar={
            <MiniBar
              ratio={rate}
              className={rate !== null && rate >= 0.5 ? "fade-win" : "fade-loss"}
              width="w-full"
            />
          }
          sub={`${stat?.wins ?? 0} W / ${gamesLabel(picks)}`}
        />
        <Tile
          icon={Pointer}
          label="選用率"
          value={pct(stat?.pickRate ?? 0)}
          bar={<MiniBar ratio={stat?.pickRate ?? 0} className="bg-series-1" width="w-full" />}
          sub={`${picks} / ${gamesLabel(result.games)}`}
        />
        <Tile
          icon={Ban}
          label="禁用率"
          value={result.gamesWithBans === 0 ? "–" : pct(stat?.banRate ?? 0)}
          bar={<MiniBar ratio={stat?.banRate ?? 0} className="fade-loss" width="w-full" />}
          sub={
            result.gamesWithBans === 0
              ? "No Bans"
              : `${stat?.bans ?? 0} / ${gamesLabel(result.gamesWithBans)}`
          }
        />
        <Tile
          icon={ClipboardList}
          label="BP%（Fearless：被選、被禁，或被同系列前面的局選走而鎖定）"
          value={pct(stat?.presence ?? 0)}
          bar={<MiniBar ratio={stat?.presence ?? 0} className="bg-accent" width="w-full" />}
          sub={
            stat?.roles.length ? (
              // 位置統計不換行，最小寬度預留五個位置（使用者 2026-11-12：跑版了，對齊且維持一行；預留五路圖示和數字）。
              <span className="inline-flex min-w-[10.75rem] flex-nowrap gap-1.5">
                {stat.roles.map((r) => (
                  <span key={r.role} className="inline-flex items-center gap-1">
                    <RoleBadge role={r.role} size={12} />
                    {r.picks}
                  </span>
                ))}
              </span>
            ) : (
              "No Picks"
            )
          }
        />
      </div>
    </div>
  );
}

const RATING_AXES: Array<[keyof NonNullable<WikiChampion["ratings"]>, string]> = [
  // 軸名用遊戲用戶端的英文（使用者 2026-11-12：改成英文），中文寫在資訊卡的主體列。
  ["damage", "Damage"],
  ["toughness", "Toughness"],
  ["control", "Control"],
  ["mobility", "Mobility"],
  ["utility", "Utility"],
];

/**
 * 五角能力圖（參考遊戲用戶端）：Riot 官方 1–3 分，三圈代表 1、2、3。
 * 用全站共用的 RadarChart（使用者 2026-11-12）：頂點圓點、懸停吸附最近的軸並以資訊卡顯示分數。
 */
export function RatingPentagon({ ratings }: { ratings: NonNullable<WikiChampion["ratings"]> }) {
  const axes: RadarAxis[] = RATING_AXES.map(([k, label]) => ({
    key: k,
    label,
    value: ratings[k],
    display: `${ratings[k]}／3`,
    percentile: ratings[k] / 3,
    rank: null,
    total: 0,
    median: null,
  }));
  return (
    <RadarChart
      axes={axes}
      size={120}
      pad={30}
      padX={80}
      // SVG 左側留白較多，往左拉 24px 讓數據格有空間（使用者 2026-11-12：Games 擠到第二行）。
      className="-ml-6 h-auto w-60 shrink-0"
      medianLabel={false}
      subject="官方評分"
      values={false}
      labelSize={11}
    />
  );
}

/** 常用裝備：只列傳說裝備與鞋子，依出現場次排序；勝率樣本不足時灰色。 */
export function CommonItems({
  result,
  catalog,
}: {
  result: ChampionItemsResult;
  catalog: Map<string, Item>;
}) {
  const rows = result.items
    .map((u) => ({ ...u, item: catalog.get(u.itemId) }))
    .filter(
      (u): u is typeof u & { item: Item } =>
        !!u.item && ["legendary", "boots"].includes(itemTier(u.item)),
    )
    .slice(0, 8);
  if (result.games === 0)
    return <p className="text-xs text-muted">此範圍沒有出裝資料（需重新匯入含出裝的比賽）。</p>;
  return (
    <ul className="flex flex-wrap gap-3">
      {rows.map((u) => {
        const rate = u.wins / u.games;
        return (
          <li key={u.itemId} className="flex w-14 flex-col items-center gap-1 text-center">
            {/* 懸停顯示道具資訊卡、點擊進入道具頁（UI_DESIGN 原則 22，使用者 2026-11-05）。 */}
            <ItemIcon id={u.itemId} version={u.item.version} size={36} className="rounded-md" />
            <span className="text-xs tabular-nums">{pct(u.games / result.games)}</span>
            <span className={`text-[0.6875rem] tabular-nums ${rateTone(rate, u.games)}`}>
              {pct(rate)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function MatchupList({
  title,
  sub,
  tone,
  rows,
  more,
  baseline,
  champions,
  versionQuery,
}: {
  title: string;
  /** 淡色中文副標（第 36 條）。 */
  sub: string;
  tone: string;
  rows: MatchupStat[];
  more: number;
  baseline: number;
  champions: Map<string, Champion>;
  versionQuery: string;
}) {
  return (
    <div className="min-w-0">
      <h3 className={`section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm ${tone}`}>
        {title}
        <span className="section-sub">{sub}</span>
        {rows.length === 0 && <NoteTip label="樣本不足：沒有對位達到最低場次" />}
      </h3>
      {rows.length === 0 ? null : (
        <ul className="flex flex-wrap gap-2">
          {rows.map((m) => {
            const c = champions.get(m.opponentId);
            const rate = m.winRate.rate ?? 0;
            const delta = (rate - baseline) * 100;
            return (
              <li key={m.opponentId} className="flex w-10 flex-col items-center gap-0.5">
                <Tip
                  mode="float"
                  focusable
                  label={`對上 ${c?.name ?? m.opponentId}：勝率 ${pct(rate)}（${m.wins} 勝 / ${m.games} 場），勝率差 ${delta > 0 ? "+" : ""}${delta.toFixed(1)}`}
                >
                  {c ? (
                    <Link
                      href={`/champions/${c.slug}${versionQuery}`}
                      className="motion-lift block"
                    >
                      <GameImage
                        src={championImageUrl(c.version, c.image)}
                        alt=""
                        label={c.name}
                        size={36}
                      />
                    </Link>
                  ) : (
                    <span className="block h-9 w-9 rounded bg-surface-raised" />
                  )}
                </Tip>
                <span
                  className={`text-[0.6875rem] tabular-nums ${
                    m.games < MIN_MATCHUP_GAMES
                      ? "text-muted"
                      : delta > 0
                        ? "text-win"
                        : delta < 0
                          ? "text-loss"
                          : ""
                  }`}
                >
                  {delta > 0 ? "+" : ""}
                  {delta.toFixed(1)}
                </span>
              </li>
            );
          })}
          {more > 0 && (
            <li className="flex h-9 items-center rounded-md bg-surface-raised px-2 text-xs text-muted tabular-nums">
              +{more}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * 同路線對位（參考常見數據網站的「難打／好打」，站內稱「被克制／克制」）：顯示對位勝率減本英雄整體勝率（百分點）。
 * 被克制＝勝率差最低、克制＝最高，至少 MIN_MATCHUP_GAMES 場；常見對手依場次。詳細數字懸停才出現。
 */
export function Matchups({
  matchups,
  baseline,
  champions,
  versionQuery,
}: {
  matchups: MatchupStat[];
  /** 本英雄在同一範圍的整體勝率（0–1）；沒有時以 50% 計。 */
  baseline: number | null;
  champions: Map<string, Champion>;
  versionQuery: string;
}) {
  const base = baseline ?? 0.5;
  const enough = matchups.filter((m) => m.games >= MIN_MATCHUP_GAMES && m.winRate.rate !== null);
  const hard = enough
    .filter((m) => m.winRate.rate! < base)
    .sort((a, b) => a.winRate.rate! - b.winRate.rate! || b.games - a.games);
  const easy = enough
    .filter((m) => m.winRate.rate! > base)
    .sort((a, b) => b.winRate.rate! - a.winRate.rate! || b.games - a.games);
  const common = [...matchups].sort((a, b) => b.games - a.games);
  const props = { champions, versionQuery, baseline: base };
  // 被克制／克制全部列出（使用者 2026-11-12：還有空間可以全部列出），已有最低場次門檻，數量有限。
  // 常見對手依場次排，可能列出幾十隻，維持最多 16 個。
  const SHOW = 16;
  return (
    <div className="space-y-4">
      <MatchupList
        // 對上這些英雄時勝率低於本英雄平均＝被克制；高於平均＝克制（使用者 2026-11-05 改名，原「難打／好打」）。
        title="Weak Against"
        sub="被克制"
        tone="text-loss"
        rows={hard}
        more={0}
        {...props}
      />
      <MatchupList
        title="Strong Against"
        sub="克制"
        tone="text-win"
        rows={easy}
        more={0}
        {...props}
      />
      <MatchupList
        title="Common Matchups"
        sub="常見對手"
        tone="text-muted"
        rows={common.slice(0, SHOW)}
        more={0}
        {...props}
      />
    </div>
  );
}

/** 最常使用本英雄的職業選手前五名：照片、隊伍、場次、勝率、KDA（ChampionPlayerStat）。 */
/** 與英雄整體平均比較的上升／下降箭頭（綠升紅降；差距小於 min 時改灰色，相同才不顯示）。 */
function VsAverage({ diff, min, label }: { diff: number | null; min: number; label: string }) {
  if (diff === null || diff === 0) return <span className="inline-block w-2" aria-hidden />;
  const up = diff > 0;
  const tone = Math.abs(diff) < min ? "text-muted" : up ? "text-win" : "text-loss";
  return (
    <Tip label={label} mode="float" className={`text-[0.5625rem] ${tone}`}>
      <span aria-label={up ? "高於平均" : "低於平均"}>{up ? "▲" : "▼"}</span>
    </Tip>
  );
}

export interface PlayerBaseline {
  /** 同範圍此英雄所有選手的整體勝率與 KDA。 */
  winRate: number | null;
  kda: number | "perfect" | null;
}

/** 由同範圍的所有選手紀錄算出英雄整體勝率與 KDA（箭頭的比較基準）。 */
export function playerBaseline(players: ChampionPlayerStat[]): PlayerBaseline {
  const sum = players.reduce(
    (a, p) => ({
      games: a.games + p.games,
      wins: a.wins + p.wins,
      k: a.k + p.kills,
      d: a.d + p.deaths,
      as: a.as + p.assists,
    }),
    { games: 0, wins: 0, k: 0, d: 0, as: 0 },
  );
  return {
    winRate: sum.games > 0 ? sum.wins / sum.games : null,
    kda: sum.games > 0 ? kdaRatio(sum.k, sum.d, sum.as) : null,
  };
}

/**
 * 最常使用的選手：隊名藏在隊伍 Logo 的懸停提示，Logo 旁直接放場次；
 * 勝率與 KDA 左側箭頭為對英雄整體平均（同範圍）的高低。
 */
export function TopPlayers({
  players,
  baseline,
}: {
  players: ChampionPlayerStat[];
  baseline: PlayerBaseline;
}) {
  if (players.length === 0) return <p className="text-xs text-muted">此範圍沒有選手使用紀錄。</p>;
  return (
    <ol className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(13rem,1fr))]">
      {players.map((p, i) => {
        const rate = p.games > 0 ? p.wins / p.games : null;
        const kda = kdaRatio(p.kills, p.deaths, p.assists);
        const rateDiff =
          rate !== null && baseline.winRate !== null ? (rate - baseline.winRate) * 100 : null;
        const kdaDiff =
          typeof kda === "number" && typeof baseline.kda === "number" ? kda - baseline.kda : null;
        return (
          <li key={p.playerId}>
            {/* 比照選手個人頁：不畫卡片底；滑鼠移上時以隊伍 Logo 主色暈開背景（使用者 2026-11-05）。 */}
            <div className="group relative flex items-center gap-2 overflow-hidden rounded-lg py-2 pr-2.5 pl-2 [&>*:not([aria-hidden])]:relative">
              {p.team && (
                <LogoGlow
                  src={teamLogoSrc(p.team.id)}
                  at="25% 60%"
                  strength={45}
                  reach={80}
                  tone="dark"
                  dim="opacity-0"
                  bright="group-hover:opacity-100"
                />
              )}
              <span className="w-2.5 shrink-0 text-center text-xs text-muted tabular-nums">
                {i + 1}
              </span>
              <Link href={`/players/${p.playerId}`} className="shrink-0">
                <PlayerPhoto playerId={p.playerId} size={32} cutout />
              </Link>
              <span className="min-w-0 flex-1">
                {/* 名字放不下時自動縮小字級，最小 11px 才截斷（使用者 2026-11-12：自適應調整）。 */}
                <Link
                  href={`/players/${p.playerId}`}
                  className="block min-w-0 font-medium hover:text-accent"
                  title={p.handle}
                >
                  <FitText>{p.handle}</FitText>
                </Link>
                <span className="flex items-center gap-1 text-[0.6875rem] whitespace-nowrap text-muted tabular-nums">
                  {p.team && (
                    <Tip label={p.team.name} mode="float">
                      <Link href={`/teams/${p.team.id}`} aria-label={p.team.name}>
                        <TeamMark team={p.team} size={14} />
                      </Link>
                    </Tip>
                  )}
                  {p.games} 場
                </span>
              </span>
              <span className="grid shrink-0 grid-cols-[auto_auto] items-center gap-x-1 text-xs whitespace-nowrap tabular-nums">
                <VsAverage
                  diff={rateDiff}
                  min={1}
                  label={`比此英雄整體勝率${rateDiff !== null && rateDiff > 0 ? "高" : "低"} ${Math.abs(rateDiff ?? 0).toFixed(1)} 個百分點（整體 ${baseline.winRate === null ? "–" : pct(baseline.winRate)}）`}
                />
                <Tip label={`勝率（${p.wins} 勝 / ${p.games} 場）`} mode="float">
                  <span className={`text-sm ${rateTone(rate, p.games, 5)}`}>
                    {rate === null ? <Missing /> : pct(rate)}
                  </span>
                </Tip>
                <VsAverage
                  diff={kdaDiff}
                  min={0.1}
                  label={`比此英雄整體 KDA ${kdaDiff !== null && kdaDiff > 0 ? "高" : "低"} ${Math.abs(kdaDiff ?? 0).toFixed(1)}（整體 ${formatKda(baseline.kda, 1)}）`}
                />
                <Tip label="KDA（(擊殺＋助攻)／死亡）" mode="float">
                  <span className="text-muted">{formatKda(kda, 1)} KDA</span>
                </Tip>
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
