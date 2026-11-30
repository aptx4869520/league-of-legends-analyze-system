import Link from "next/link";
import { DASH_TINT, LOSS_TINT, WIN_TINT } from "@/features/common/record-text";
import { Tip } from "@/features/common/tip";
import { RoleIcon, roleName } from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import type { Team } from "@/lib/domain/esports";
import { dailyPlayerAnchor, tierLabel } from "@/lib/domain/pro-soloq";
import { FORM_SCORE_TIERS, formScoreTone } from "@/lib/stats/metric-tone";
import { HashTarget } from "@/features/common/hash-target";
import { RankEmblem } from "./rank-emblem";
import type {
  DailyBoard,
  DailyChampion,
  DailyPlayer,
} from "@/server/services/soloq/pro-soloq-daily";
import type { ChampionMeta } from "./pro-soloq-view";
import { Missing, orMissing } from "@/features/common/missing";

const pct = (w: number, g: number) => (g > 0 ? `${Math.round((w / g) * 100)}%` : "–");
const kdaText = (v: number | null) => (v === null ? "–" : v.toFixed(1));
const APEX = ["MASTER", "GRANDMASTER", "CHALLENGER"];
/** 符文 ID → 名稱與圖示。 */
type RuneInfo = Record<number, { name: string; icon: string }>;
const SCORE_NOTE =
  "Score：系統算的近況評分，0–100、50 為普通。勝率占 50%（先加 2 勝 2 敗）、KDA 30%（6 以上滿分）、GD@15 20%（±1000 封頂），場數少時往 50 收。顏色：" +
  FORM_SCORE_TIERS.map((t) => t.label).join("、") +
  "。";
const TEAM_SCORE_NOTE =
  "Team Score：整隊近況評分，各選手評分依場數加權平均（場數多的選手占比重），0–100、50 為普通。顏色：" +
  FORM_SCORE_TIERS.map((t) => t.label).join("、") +
  "。";

/**
 * 排行頁「每日戰況」（ADR-218，參考使用者提供的近期積分戰況）：一隊一張卡，每位選手一列——
 * 路線、名稱、牌位與期間內 LP 變化、KDA、勝敗；下方是用過的英雄（場數多到少），圖示右下角是場數、下方是勝敗。
 * 懸停英雄看勝率、KDA、GD@15、常遇對位與基石。數字只讓該注意的上色（LP 變化、KDA 高、勝率）。
 */
export function DailyBoardView({
  board,
  champions,
  teams,
  runes,
}: {
  board: DailyBoard;
  champions: Record<string, ChampionMeta>;
  teams: Record<string, Team>;
  /** 符文 ID → 名稱（懸停說明的基石）。 */
  runes: RuneInfo;
}) {
  return (
    // 一行 10 隻英雄要夠寬，頭像才維持 32px：寬螢幕最多 3 欄。
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
      <HashTarget />
      {board.teams.map((t) => {
        const team = t.teamId ? (teams[t.teamId] ?? null) : null;
        return (
          // 卡片當搜尋的區塊：搜尋選手時，沒有符合的隊伍整張卡隱藏（TeamSearch 的 data-region）。
          <section
            key={t.gprTeamId}
            data-region
            aria-label={team?.name ?? t.name}
            className="self-start rounded-xl bg-surface p-3"
          >
            <header className="mb-1 flex items-center gap-2 border-b border-border/60 pb-2 text-sm">
              <TeamMark team={team} size={22} />
              {team ? (
                <Link href={`/teams/${team.id}`} className="font-semibold hover:text-warn">
                  {team.code}
                </Link>
              ) : (
                <span className="font-semibold">{t.name}</span>
              )}
              {t.leagueSlug && (
                <span className="opacity-70">
                  <CompetitionMark competition={{ id: t.leagueSlug }} size={14} />
                </span>
              )}
              {/* 勝敗同亮、總場數暗（使用者 2026-11-09，取代第 37 條在這裡的 W 白 L 灰）：戰績要比兩個數字，
                  一樣好讀；總場數只是樣本量參考，暗一階、字小一號並拉開距離。分隔號淡一點。 */}
              <span className="ml-auto flex items-center gap-3 text-xs tabular-nums">
                <span>
                  <span className={WIN_TINT}>{t.wins}</span>
                  <span className={DASH_TINT}>–</span>
                  <span className={LOSS_TINT}>{t.losses}</span>
                </span>
                <span className="text-[0.6875rem] text-muted/70">{t.games} G</span>
                {/* 整隊評分（使用者 2026-11-09）：與選手列的評分圓環同一欄、同大小。 */}
                {t.score !== null && (
                  <span className="flex w-5.5 justify-end">
                    <Tip label={TEAM_SCORE_NOTE} mode="float" align="right">
                      <ScoreRing score={t.score} size={22} />
                    </Tip>
                  </span>
                )}
              </span>
            </header>
            <ul>
              {t.players.map((p) => (
                <PlayerRow
                  key={p.key}
                  p={p}
                  team={team}
                  champions={champions}
                  runes={runes}
                  nameWidth={nameWidth(t.players)}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/**
 * 名字欄寬度＝這隊最長的名字（使用者 2026-11-08：牌位離名字太遠）：同一張卡的牌位仍上下對齊，又盡量貼近名字。
 * 用字元估算 text-sm 的寬度（em），最多 7rem，超過才截斷。
 */
const charEm = (ch: string) =>
  /[\u1100-\uffff]/.test(ch)
    ? 1 // 中日韓
    : /[WM]/.test(ch)
      ? 0.92
      : /[wm]/.test(ch)
        ? 0.8
        : /[A-Z0-9]/.test(ch)
          ? 0.68
          : /[ijlIt.'f]/.test(ch)
            ? 0.32
            : 0.56;

function nameWidth(players: DailyPlayer[]): string {
  const em = Math.max(...players.map((p) => [...p.name].reduce((w, ch) => w + charEm(ch), 0)));
  return `min(${(em + 0.15).toFixed(2)}em, 7rem)`;
}

function PlayerRow({
  p,
  team,
  champions,
  runes,
  nameWidth,
}: {
  p: DailyPlayer;
  team: Team | null;
  champions: Record<string, ChampionMeta>;
  runes: RuneInfo;
  /** 名字欄寬度（CSS 值），同隊一致。 */
  nameWidth: string;
}) {
  const search = [p.name, team?.name, team?.code].filter(Boolean).join(" ").toLowerCase();
  return (
    // id：Pro SoloQ 點場數跳到這位選手（scroll-mt 讓開頂端導覽列）；被指到時名字暗黃色（HashTarget 加 is-target）。
    <li
      id={dailyPlayerAnchor(p.playerId, p.name)}
      data-team-search={search}
      className="scroll-mt-24 border-b border-border/40 py-2 last:border-b-0"
    >
      <div className="flex items-center gap-2 text-xs">
        {p.role ? (
          <Tip label={roleName(p.role, "en")} mode="float">
            <RoleIcon role={p.role} size={14} />
          </Tip>
        ) : (
          <span className="w-3.5" />
        )}
        {p.playerId ? (
          <Link
            href={`/players/${p.playerId}`}
            className="player-name shrink-0 [.is-target_&]:text-warn truncate text-sm font-medium hover:text-warn"
            style={{ width: nameWidth }}
          >
            {p.name}
          </Link>
        ) : (
          <span
            className="player-name shrink-0 [.is-target_&]:text-warn truncate text-sm font-medium"
            style={{ width: nameWidth }}
          >
            {p.name}
          </span>
        )}
        {/* 名字欄固定寬度（超過截斷），牌位緊接在後、各列對齊（使用者 2026-11-08），完整名稱懸停看；大師以下在 LP 前補分級。沒有牌位不顯示。 */}
        {p.tier && (
          <Tip label={`${tierLabel(p.tier, p.division)} ${p.lp ?? 0} LP`} mode="float">
            <span className="flex shrink-0 items-center gap-0.5 text-muted tabular-nums">
              <RankEmblem tier={p.tier} height={18} />
              {!APEX.includes(p.tier) && p.division && <span className="mr-0.5">{p.division}</span>}
              <span>{p.lp ?? 0}</span>
              {p.lpDelta !== null && p.lpDelta !== 0 && (
                <span className={`ml-0.5 ${p.lpDelta > 0 ? "text-win" : "text-loss"}`}>
                  {p.lpDelta > 0 ? "+" : ""}
                  {p.lpDelta}
                </span>
              )}
            </span>
          </Tip>
        )}
        {/* 右側每一項都是固定寬度的欄，各列上下對齊（使用者 2026-11-08）；沒有資料時留空位。 */}
        <span className="ml-auto flex shrink-0 items-center gap-2 tabular-nums">
          <span className="w-12 text-right">
            {p.games > 0 ? (
              <>
                <span className="text-muted">KDA </span>
                <span className={p.kda !== null && p.kda >= 4 ? "font-semibold text-warn" : ""}>
                  {orMissing(kdaText(p.kda), true)}
                </span>
              </>
            ) : (
              <Missing />
            )}
          </span>
          {/* 勝敗以「–」為中心：勝場靠右、敗場靠左，各列的分隔號對齊（使用者 2026-11-08）。 */}
          <span className="flex w-13 justify-center">
            {p.games > 0 && (
              <Tip label={`勝率 ${pct(p.wins, p.games)}`} mode="float" align="right">
                <span className="flex">
                  <span className={`w-5.5 text-right ${WIN_TINT}`}>{p.wins}</span>
                  <span className={DASH_TINT}>–</span>
                  <span className={`w-5.5 text-left ${LOSS_TINT}`}>{p.losses}</span>
                </span>
              </Tip>
            )}
          </span>
          <span className="flex w-5.5 justify-end">
            {p.games > 0 && (
              <Tip label={SCORE_NOTE} mode="float" align="right">
                {/* 22px 與文字列等高，不往上下凸出（使用者 2026-11-08：尾端擁擠）。 */}
                <ScoreRing score={p.score} size={22} />
              </Tip>
            )}
          </span>
        </span>
      </div>
      {p.champions.length > 0 && (
        // 一行固定 10 隻（使用者 2026-11-08），頭像隨卡片寬度縮放、最大 32px。
        <ul className="mt-2 grid grid-cols-10 gap-x-1 gap-y-1.5 pl-5.5">
          {p.champions.map((c) => (
            <ChampionCell key={c.championId} c={c} champions={champions} runes={runes} />
          ))}
        </ul>
      )}
    </li>
  );
}

function ChampionCell({
  c,
  champions,
  runes,
}: {
  c: DailyChampion;
  champions: Record<string, ChampionMeta>;
  runes: RuneInfo;
}) {
  const meta = champions[c.championId];
  const name = meta?.name ?? c.championId;
  // 螢幕閱讀器讀的文字；畫面上是 ChampionCard 的圖示版。
  const label = [
    `${name} · ${c.games} 場 ${c.wins}-${c.losses}（${pct(c.wins, c.games)}）`,
    c.score !== null ? `Score ${c.score.toFixed(1)}` : null,
    c.kda !== null ? `KDA ${c.kda.toFixed(1)}` : null,
    c.goldDiff15 !== null ? `GD@15 ${Math.round(c.goldDiff15)}` : null,
    c.opponents.length
      ? `對位：${c.opponents.map((id) => champions[id]?.name ?? id).join("、")}`
      : null,
    c.runes.length
      ? `基石：${c.runes.map((r) => runes[r.keystone]?.name ?? r.keystone).join("、")}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    // lit-host：懸停整格時頭像淡入立體光感（同 BP 卡片，ADR-166）。
    <li className="lit-host flex min-w-0 flex-col items-center gap-0.5">
      <Tip
        label={label}
        mode="float"
        className="w-full max-w-8 [&>span:first-child]:w-full"
        card={<ChampionCard c={c} meta={meta} name={name} champions={champions} runes={runes} />}
      >
        {/* flex：避免行內光感層產生行高，頭像下方多出空白。 */}
        <span className="relative flex aspect-square w-full max-w-8">
          {meta ? (
            <LitImage src={meta.image} />
          ) : (
            <span className="block size-full rounded-md bg-surface-raised" />
          )}
          {c.games > 1 && (
            // 場數角標往頭像內收一點（使用者 2026-11-08），只露出一小截在框外。
            <span className="absolute -right-0.5 -bottom-0.5 z-10 rounded-tl rounded-br-md bg-background/85 px-0.5 text-[0.5625rem] leading-tight tabular-nums">
              {c.games}
            </span>
          )}
        </span>
      </Tip>
      {/* 勝敗：白灰微染（使用者 2026-11-28 取代 UI_DESIGN 第 37 條的 W 白、L 灰）。 */}
      <span aria-hidden="true" className="text-[0.625rem] leading-none tabular-nums">
        <span className={WIN_TINT}>{c.wins}</span>
        <span className={DASH_TINT}>-</span>
        <span className={LOSS_TINT}>{c.losses}</span>
      </span>
    </li>
  );
}

/**
 * 英雄的懸停卡（使用者 2026-11-08 參考圖）：頭像、名稱與評分；下方場數勝敗，
 * 再來 KDA、GD@15、對位（英雄頭像）、符文（基石圖示，右下角疊副系）。
 */
function ChampionCard({
  c,
  meta,
  name,
  champions,
  runes,
}: {
  c: DailyChampion;
  meta: ChampionMeta | undefined;
  name: string;
  champions: Record<string, ChampionMeta>;
  runes: RuneInfo;
}) {
  // 緊湊版（使用者 2026-11-08）：行高收緊、列距縮小、寬度只留到內容需要。
  // 四列等高（使用者 2026-11-08）：圖示列 18px 圖示＋上下 2px，文字列用最小高度補到一樣。
  const row = "flex min-h-5.5 items-center justify-between gap-4 py-0.5";
  return (
    <span className="block w-56 py-0.5 text-xs leading-tight">
      <span className="flex items-center gap-2 border-b border-border/60 pb-1">
        {meta && (
          // 懸停卡內不用立體光感（使用者 2026-11-08），原圖即可。
          // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄頭像
          <img src={meta.image} alt="" width={28} height={28} className="size-7 rounded-md" />
        )}
        {/* 名字不縮（使用者 2026-11-08：被切掉），評分條讓出空間、寬度在 64–96px 之間伸縮。 */}
        <span className="shrink-0 text-sm font-semibold whitespace-nowrap">{name}</span>
        <span className="ml-auto flex max-w-24 min-w-16 flex-1 justify-end">
          <ScoreBar score={c.score} />
        </span>
      </span>
      {/* 場數改成和下方一樣的「標籤｜數值」列，右緣對齊（使用者 2026-11-08）；括號用半形，與 KDA 的 (2.8) 對齊。 */}
      <span className={`${row} pt-1`}>
        <span className="text-muted">Games</span>
        <span className="text-muted tabular-nums">
          {c.games} G · <span className={WIN_TINT}>{c.wins}</span>-
          <span className={LOSS_TINT}>{c.losses}</span> ({orMissing(pct(c.wins, c.games), true)})
        </span>
      </span>
      {c.kda !== null && (
        <span className={row}>
          <span className="text-muted">KDA</span>
          <span className="tabular-nums">
            {c.kills!.toFixed(1)} / {c.deaths!.toFixed(1)} / {c.assists!.toFixed(1)}
            <span className={`ml-1 ${c.kda >= 4 ? "font-semibold text-warn" : "text-muted"}`}>
              ({c.kda.toFixed(1)})
            </span>
          </span>
        </span>
      )}
      {c.goldDiff15 !== null && (
        <span className={row}>
          <span className="text-muted">GD@15</span>
          <span className={`tabular-nums ${c.goldDiff15 >= 0 ? "text-win" : "text-loss"}`}>
            {c.goldDiff15 > 0 ? "+" : ""}
            {Math.round(c.goldDiff15)}
          </span>
        </span>
      )}
      {c.opponents.length > 0 && (
        <span className={row}>
          <span className="text-muted">vs</span>
          <span className="flex gap-1">
            {c.opponents.map((id) =>
              champions[id] ? (
                // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄頭像
                <img
                  key={id}
                  src={champions[id].image}
                  alt=""
                  width={18}
                  height={18}
                  className="size-4.5 rounded"
                />
              ) : null,
            )}
          </span>
        </span>
      )}
      {c.runes.length > 0 && (
        <span className={row}>
          <span className="text-muted">Runes</span>
          <span className="flex gap-1.5">
            {c.runes.map((r) => {
              const key = runes[r.keystone];
              const sub = r.subStyle ? runes[r.subStyle] : undefined;
              if (!key) return null;
              return (
                <span key={`${r.keystone}-${r.subStyle}`} className="relative block size-4.5">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文圖示 */}
                  <img src={key.icon} alt="" width={18} height={18} className="size-4.5" />
                  {sub && (
                    // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文系圖示
                    <img
                      src={sub.icon}
                      alt=""
                      width={12}
                      height={12}
                      className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-background/90 p-px"
                    />
                  )}
                </span>
              );
            })}
          </span>
        </span>
      )}
    </span>
  );
}

/**
 * 評分圓環（同英雄數據表的 Score 圓環，使用者 2026-11-08）：圈長是分數，顏色依級距（`formScoreTone`）。
 */
function ScoreRing({ score, size }: { score: number | null; size: number }) {
  // 小圓環用細一點的筆畫，數字才放得下。
  const stroke = size <= 24 ? 1.5 : 2;
  const r = size / 2 - stroke;
  const length = 2 * Math.PI * r;
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center ${formScoreTone(score)}`}
      style={{ width: size, height: size }}
    >
      <svg aria-hidden="true" width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-foreground/10"
        />
        {score !== null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(score / 100) * length} ${length}`}
          />
        )}
      </svg>
      <span
        className={`font-semibold tabular-nums ${size <= 24 ? "text-[0.625rem]" : "text-[0.6875rem]"}`}
      >
        {score === null ? <Missing /> : Math.round(score)}
      </span>
    </span>
  );
}

/** 英雄頭像加立體光感（BP 卡片同款 `icon-lit bp-lit`）：平常原圖，懸停外層 `lit-host` 時淡入。 */
function LitImage({
  src,
  size,
}: {
  src: string;
  /** 像素；省略時填滿外層（每日戰況的十欄格線）。 */
  size?: number;
}) {
  const box = size ? { width: size, height: size } : { width: "100%", height: "100%" };
  return (
    <span className="icon-lit bp-lit" style={box}>
      {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄頭像 */}
      <img src={src} alt="" width={size ?? 32} height={size ?? 32} style={box} />
      {/* eslint-disable-next-line @next/next/no-img-element -- 同一張圖的亮部疊層，純裝飾 */}
      <img src={src} alt="" aria-hidden="true" className="icon-lit-bloom" />
      <span aria-hidden="true" className="icon-lit-shade" />
    </span>
  );
}

/**
 * 懸停卡的評分（使用者 2026-11-08）：數字在上、下方一條細長的漸層條（UI_DESIGN 第 38 條），
 * 條長是分數，顏色依級距（`formScoreTone`）；底軌頭尾各一條短刻度標出 0 與 100，同 `MiniBar`。
 */
function ScoreBar({ score }: { score: number | null }) {
  return (
    <span className={`flex w-full flex-col items-end gap-1.5 ${formScoreTone(score)}`}>
      <span className="text-base leading-none font-semibold tabular-nums">
        {score === null ? <Missing /> : score.toFixed(1)}
      </span>
      <span
        aria-hidden="true"
        className="relative block h-0.5 w-full rounded-full bg-foreground/10"
      >
        <span className="absolute top-1/2 left-0 h-[5px] w-px -translate-y-1/2 bg-foreground/15" />
        <span
          className={`absolute top-1/2 right-0 h-[5px] w-px -translate-y-1/2 ${score !== null && score >= 100 ? "bg-current" : "bg-foreground/30"}`}
        />
        {score !== null && (
          <span
            className="block h-0.5 rounded-full"
            style={{
              width: `${Math.min(100, Math.max(0, score))}%`,
              background:
                "linear-gradient(to right, color-mix(in oklab, currentColor 25%, transparent), currentColor)",
            }}
          />
        )}
      </span>
    </span>
  );
}
