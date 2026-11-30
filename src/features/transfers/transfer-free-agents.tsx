/**
 * 自由球員（FA，ADR-512 階段 4）：依位置分五欄，每欄依轉會評分高到低。
 * 轉會看板下方的賽區 FA 列與 `/transfers/fa` 全賽區分頁共用；全賽區時名字前加賽區 Logo。
 */
import { faStatus, NAME_TONE } from "@/features/transfers/transfer-table";
import Link from "next/link";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { CircleEllipsis, UserRound } from "@/features/common/icons";
import { InfoTip, Tip } from "@/features/common/tip";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { PlayerCardBody, transferScoreTone } from "@/features/transfers/transfer-insight-cards";
import {
  TRANSFER_ROLE_NAMES,
  TransferRoleIcon,
  roleShort,
} from "@/features/transfers/transfer-role-icon";
import type { FreeAgent } from "@/server/services/esports/transfer-insights";
import { lab, moreLabel, type Lang } from "@/features/transfers/transfer-i18n";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { Missing } from "@/features/common/missing";

const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;

export const FA_NOTE =
  "自由球員：上季的先發選手還沒有新隊伍。紅點＝已確定離開原隊（官方離隊，或位置已由別人補上）、沒有官方加入他隊；灰點＝還沒有任何官方消息、合約也沒有延到下季之後（到期或 Leaguepedia 查不到），去留未定。依選手評分＋成就（淡金色小字）高到低排列；省略號圖示＝有去向傳言。";

export const FA_NOTE_EN =
  "Free agents: last season's starters who don't have a new team yet. Red dot = confirmed to have left (officially left, or the role was filled by someone else) without officially joining another team; gray dot = no official news and no contract beyond next season (expired or not found on Leaguepedia). Sorted by player rating + honors (small light-gold number); the ellipsis icon means there are rumors about where they are going.";

export function FreeAgentColumns({
  agents,
  showLeague = false,
  limit,
  linked = true,
  lang = "zh",
}: {
  /** 站內版名字連到選手頁；公開版不連。 */
  linked?: boolean;
  lang?: Lang;
  agents: FreeAgent[];
  /** 全賽區分頁：名字前加賽區 Logo。 */
  showLeague?: boolean;
  /** 每個位置最多列幾位（賽區列用，避免太長）；省略＝全部。 */
  limit?: number;
}) {
  return (
    // 一個位置一張卡片（使用者 2026-11-24：比照隊伍卡片）：標題列是路線圖示、位置與人數，
    // 下面一列一位選手，列與列之間細線分隔；排法同轉會看板的隊伍卡片。
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
      {ROLES.map((role) => {
        const list = agents.filter((a) => a.role === role);
        const shown = limit ? list.slice(0, limit) : list;
        return (
          <li
            key={role}
            aria-label={TRANSFER_ROLE_NAMES[role]}
            className="min-w-0 overflow-hidden rounded-xl bg-surface"
          >
            {/* 表頭靠左、人數靠右（使用者 2026-11-24 試過置中後改回）：和下面各列「名字左、分數右」同一結構，也同看板隊伍卡的標題。 */}
            <h3 className="flex items-center gap-2.5 border-b border-border/60 px-4 py-3">
              <TransferRoleIcon role={role} size={18} />
              <span className="font-semibold">{roleShort(role, lang)}</span>
              <span className="ml-auto text-xs text-muted tabular-nums">{list.length}</span>
            </h3>
            {shown.length === 0 ? (
              <Missing className="px-4 py-3 text-xs opacity-60" />
            ) : (
              <ul className="divide-y divide-border/40">
                {shown.map((a) => (
                  <FreeAgentRow
                    key={a.key}
                    a={a}
                    showLeague={showLeague}
                    linked={linked}
                    lang={lang}
                  />
                ))}
              </ul>
            )}
            {limit && list.length > limit && (
              <p className="border-t border-border/40 px-4 py-1.5 text-center text-[10px] text-muted tabular-nums">
                {moreLabel(list.length - limit, lang)}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function FreeAgentRow({
  a,
  showLeague,
  linked,
  lang,
}: {
  a: FreeAgent;
  showLeague: boolean;
  linked: boolean;
  lang: Lang;
}) {
  const en = lang === "en";
  const logo = teamLogoSrc(a.teamId);
  const name =
    linked && a.playerId ? (
      <Link href={`/players/${a.playerId}`} className="truncate hover:text-warn">
        {a.name}
      </Link>
    ) : (
      <span className="truncate">{a.name}</span>
    );
  return (
    <li className="flex min-w-0 items-center gap-1.5 px-4 py-2 text-sm hover-glow">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${a.kind === "fa" ? "bg-loss" : "bg-muted/60"}`}
      />
      <span className="sr-only">
        {a.kind === "fa" ? (en ? "Left" : "已離隊") : en ? "Unannounced" : "未宣布"}
      </span>
      {showLeague && (
        <span className="flex shrink-0">
          <CompetitionMark competition={{ id: a.league }} size={14} />
        </span>
      )}
      <Tip
        label={en ? `${a.name}, formerly ${a.teamName}` : `${a.name}，原屬 ${a.teamName}`}
        mode="float"
        side="auto"
        card={a.card ? <PlayerCardBody card={a.card} lang={lang} /> : undefined}
        className="min-w-0"
      >
        {/* 名字顏色對應篩選列（使用者 2026-11-26，同表格與卡片）。 */}
        <span className={`flex min-w-0 items-center gap-1.5 ${NAME_TONE[faStatus(a)]}`}>
          {logo && (
            <span className="flex shrink-0">
              <AdaptiveLogo src={logo} size={14} />
            </span>
          )}
          {name}
        </span>
      </Tip>
      {(a.rumorTeams.length > 0 || a.rumorNews > 0) && (
        <Tip
          label={
            en
              ? `Rumor: ${a.rumorTeams.length > 0 ? `linked to ${a.rumorTeams.slice(0, 3).join(", ")}` : ""}${a.rumorTeams.length > 0 && a.rumorNews > 0 ? "; " : ""}${a.rumorNews > 0 ? `mentioned in ${a.rumorNews} news items` : ""}`
              : `Rumor：${a.rumorTeams.length > 0 ? `傳出去向 ${a.rumorTeams.slice(0, 3).join("、")}` : ""}${a.rumorTeams.length > 0 && a.rumorNews > 0 ? "；" : ""}${a.rumorNews > 0 ? `${a.rumorNews} 則消息提到` : ""}`
          }
          mode="float"
          className="shrink-0"
        >
          <CircleEllipsis size={11} aria-hidden="true" className="text-warn/80" />
        </Tip>
      )}
      {/* 選手評分＋成就（淡金色小字）；排序用兩者加總。 */}
      <span className="ml-auto shrink-0 text-xs tabular-nums">
        <span className={transferScoreTone(a.card?.base ?? null)}>
          {a.card?.base == null ? <Missing inline /> : a.card.base.toFixed(0)}
        </span>
        {/* 四捨五入是 0 的成就不顯示（原本會出現「+0」）。 */}
        {(a.card?.intl ?? 0) >= 0.5 && (
          <span className="ml-1 text-[10px] text-accent">+{(a.card?.intl ?? 0).toFixed(0)}</span>
        )}
      </span>
    </li>
  );
}

/** 賽區 FA 區塊（看板下方）：英文主標＋淡色中文副標，說明懸停。 */
export function FreeAgentSection({
  agents,
  href,
  linked = true,
  lang = "zh",
}: {
  agents: FreeAgent[];
  /** 全賽區 FA 分頁連結；公開版沒有這一頁，不放連結。 */
  href?: string;
  linked?: boolean;
  lang?: Lang;
}) {
  return (
    <section aria-labelledby="transfer-fa" className="space-y-4">
      {/* 標題比照站內區塊標題：圖示＋英文主標＋淡色中文副標，後面一條漸淡細線（使用者 2026-11-24）。 */}
      <div className="flex items-center gap-2">
        <h2
          id="transfer-fa"
          className="section-label flex min-w-0 flex-1 items-center gap-1.5 text-sm text-muted"
        >
          <UserRound size={14} aria-hidden="true" />
          {lab("Free Agents", lang)}
          {lang === "zh" && <span className="section-sub">自由球員</span>}
          <span className="text-[10px] tabular-nums">{agents.length}</span>
          <InfoTip label={lang === "en" ? FA_NOTE_EN : FA_NOTE} />
        </h2>
        {href && (
          <Link
            href={href}
            className="ml-auto rounded-full px-2.5 py-1 text-xs text-muted hover-glow"
          >
            All regions
          </Link>
        )}
      </div>
      <FreeAgentColumns agents={agents} limit={8} linked={linked} lang={lang} />
    </section>
  );
}
