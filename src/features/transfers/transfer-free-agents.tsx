/**
 * 自由球員（FA，ADR-512 階段 4）：依位置分五欄，每欄依轉會評分高到低。
 * 轉會看板下方的賽區 FA 列與 `/transfers/fa` 全賽區分頁共用；全賽區時名字前加賽區 Logo。
 */
import Link from "next/link";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { CircleEllipsis } from "@/features/common/icons";
import { InfoTip, Tip } from "@/features/common/tip";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { PlayerCardBody, transferScoreTone } from "@/features/transfers/transfer-insight-cards";
import { TRANSFER_ROLE_NAMES, TransferRoleIcon } from "@/features/transfers/transfer-role-icon";
import type { FreeAgent } from "@/server/services/esports/transfer-insights";
import { teamLogoSrc } from "@/server/services/media/media-service";

const ROLES = ["top", "jungle", "mid", "bot", "support"] as const;

export const FA_NOTE =
  "自由球員：上季的先發選手還沒有新隊伍。紅點＝已確定離開原隊（官方離隊，或位置已由別人補上）、沒有官方加入他隊；灰點＝還沒有任何官方消息、合約也沒有延到下季之後（到期或 Leaguepedia 查不到），去留未定。依選手評分＋成就（淡金色小字）高到低排列；省略號圖示＝有去向傳言。";

export function FreeAgentColumns({
  agents,
  showLeague = false,
  limit,
}: {
  agents: FreeAgent[];
  /** 全賽區分頁：名字前加賽區 Logo。 */
  showLeague?: boolean;
  /** 每個位置最多列幾位（賽區列用，避免太長）；省略＝全部。 */
  limit?: number;
}) {
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-5">
      {ROLES.map((role) => {
        const list = agents.filter((a) => a.role === role);
        const shown = limit ? list.slice(0, limit) : list;
        return (
          <section key={role} aria-label={TRANSFER_ROLE_NAMES[role]} className="min-w-0">
            <h3 className="mb-1.5 flex items-center gap-1.5 text-xs text-muted">
              <TransferRoleIcon role={role} />
              {TRANSFER_ROLE_NAMES[role]}
              <span className="text-[10px] tabular-nums">{list.length}</span>
            </h3>
            {shown.length === 0 ? (
              <p className="text-xs text-muted/60">—</p>
            ) : (
              <ul className="space-y-0.5">
                {shown.map((a) => (
                  <FreeAgentRow key={a.key} a={a} showLeague={showLeague} />
                ))}
              </ul>
            )}
            {limit && list.length > limit && (
              <p className="mt-1 text-[10px] text-muted">+{list.length - limit}</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function FreeAgentRow({ a, showLeague }: { a: FreeAgent; showLeague: boolean }) {
  const logo = teamLogoSrc(a.teamId);
  const name = a.playerId ? (
    <Link href={`/players/${a.playerId}`} className="truncate hover:text-warn">
      {a.name}
    </Link>
  ) : (
    <span className="truncate">{a.name}</span>
  );
  return (
    <li className="flex min-w-0 items-center gap-1.5 rounded px-1 py-0.5 text-sm hover-glow">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${a.kind === "fa" ? "bg-loss" : "bg-muted/60"}`}
      />
      <span className="sr-only">{a.kind === "fa" ? "已離隊" : "未宣布"}</span>
      {showLeague && (
        <span className="flex shrink-0">
          <CompetitionMark competition={{ id: a.league }} size={14} />
        </span>
      )}
      <Tip
        label={`${a.name}，原屬 ${a.teamName}`}
        mode="float"
        side="auto"
        card={a.card ? <PlayerCardBody card={a.card} /> : undefined}
        className="min-w-0"
      >
        <span className="flex min-w-0 items-center gap-1.5 text-foreground">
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
          label={`Rumor：${a.rumorTeams.length > 0 ? `傳出去向 ${a.rumorTeams.slice(0, 3).join("、")}` : ""}${a.rumorTeams.length > 0 && a.rumorNews > 0 ? "；" : ""}${a.rumorNews > 0 ? `${a.rumorNews} 則消息提到` : ""}`}
          mode="float"
          className="shrink-0"
        >
          <CircleEllipsis size={11} aria-hidden="true" className="text-warn/80" />
        </Tip>
      )}
      {/* 選手評分＋成就（淡金色小字）；排序用兩者加總。 */}
      <span className="ml-auto shrink-0 text-xs tabular-nums">
        <span className={transferScoreTone(a.card?.base ?? null)}>
          {a.card?.base == null ? "–" : a.card.base.toFixed(0)}
        </span>
        {!!a.card?.intl && (
          <span className="ml-1 text-[10px] text-accent">+{a.card.intl.toFixed(0)}</span>
        )}
      </span>
    </li>
  );
}

/** 賽區 FA 區塊（看板下方）：英文主標＋淡色中文副標，說明懸停。 */
export function FreeAgentSection({
  agents,
  href,
}: {
  agents: FreeAgent[];
  /** 全賽區 FA 分頁連結。 */
  href: string;
}) {
  return (
    <section aria-labelledby="transfer-fa" className="space-y-3">
      <div className="flex items-center gap-2">
        <h2 id="transfer-fa" className="text-sm font-semibold">
          Free Agents <span className="ml-1 text-xs font-normal text-muted">自由球員</span>
        </h2>
        <span className="text-[10px] text-muted tabular-nums">{agents.length}</span>
        <InfoTip label={FA_NOTE} />
        <Link
          href={href}
          className="ml-auto rounded-full px-2.5 py-1 text-xs text-muted hover-glow"
        >
          All regions
        </Link>
      </div>
      <FreeAgentColumns agents={agents} limit={8} />
    </section>
  );
}
