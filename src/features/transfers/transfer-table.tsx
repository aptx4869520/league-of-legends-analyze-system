/**
 * 轉會頁的表格檢視（使用者 2026-11-24，ADR-514；參考 lol-transfer.pages.dev 的陣容表）：
 * 一列一隊，欄位是五個位置、主教練、後勤（BP 與其他教練），最後是戰隊評分與轉會評分，最下面一列 FA。
 * 格子裡是新賽季的人選（沒有官方人選時列傳言人選），名字依狀態上色；懸停名字是同一張位置卡，懸停隊伍是陣容對照。
 * 只在站內版（需要評分與消息資料）；依戰隊評分高到低排。
 */
import Link from "next/link";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { Tip } from "@/features/common/tip";
import { FileSignature, UserRoundSearch } from "@/features/common/icons";
import {
  RosterCardBody,
  RosterSetMark,
  PlayerCardBody,
  RowCardBody,
  rosterSettled,
  TeamScoreCard,
  deltaTone,
  signed,
} from "@/features/transfers/transfer-insight-cards";
import { TRANSFER_ROLE_NAMES, TransferRoleIcon } from "@/features/transfers/transfer-role-icon";
import type { TransferRole } from "@/lib/esports/transfers";
import type {
  FreeAgent,
  PersonStatus,
  TransferInsights,
} from "@/server/services/esports/transfer-insights";
import type { TransferTeam } from "@/server/services/esports/transfers-service";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { lab, type Lang } from "@/features/transfers/transfer-i18n";
import { Missing } from "@/features/common/missing";

/** 表格的欄：後勤欄合併 BP 教練與其他教練。 */
const COLUMNS: Array<{ key: string; roles: TransferRole[]; label: string }> = [
  { key: "top", roles: ["top"], label: TRANSFER_ROLE_NAMES.top },
  { key: "jungle", roles: ["jungle"], label: TRANSFER_ROLE_NAMES.jungle },
  { key: "mid", roles: ["mid"], label: TRANSFER_ROLE_NAMES.mid },
  { key: "bot", roles: ["bot"], label: TRANSFER_ROLE_NAMES.bot },
  { key: "support", roles: ["support"], label: TRANSFER_ROLE_NAMES.support },
  { key: "coach", roles: ["coach"], label: "Coach" },
  { key: "staff", roles: ["strategic", "staff"], label: "Staff" },
];

/** 名字的顏色：新加入綠、續約淡綠、續留白、可能轉會紫、合約到期未宣布藍、傳言暗黃斜體、未宣布灰。 */
export const NAME_TONE: Record<PersonStatus, string> = {
  new: "text-win font-semibold",
  // 續約名字白色（使用者 2026-11-26 選 E），綠色只放在後面的簽約圖示。
  renewed: "text-foreground",
  stay: "text-foreground",
  maybe: "text-kw-magic",
  expired: "text-kw-mana",
  rumor: "text-warn/85 italic",
  left: "text-muted",
  pending: "text-muted",
};

const TABLE_NOTE_EN =
  "Name colors: green = new signing, light green = re-signed, white = stays, purple = may leave, blue = contract ended and unannounced, italic yellow = rumored pick (not officially confirmed), gray = last season's player with no news yet. Roster = sum of the five starters' player rating + honors; Transfer = the change from this transfer window.";

const TABLE_NOTE =
  "名字顏色：綠＝新加入、淡綠＝續約、白＝續留、紫＝可能轉會、藍＝合約到期未宣布、暗黃斜體＝傳言人選（未經官方證實）、灰＝上季選手去留未宣布。Roster＝五個先發的選手評分＋成就加總；Transfer＝這次轉會的增減。";

export function TransferTable({
  teams,
  insights,
  linked = true,
  lang = "zh",
}: {
  teams: TransferTeam[];
  insights: TransferInsights;
  /** 站內版連到隊伍、選手頁；公開版不連。 */
  linked?: boolean;
  lang?: Lang;
}) {
  const rosterOf = (id: string) =>
    insights.teams[id]?.rosterNext ?? insights.teams[id]?.rosterPrev ?? -1;
  const sorted = [...teams].sort((a, b) => rosterOf(b.team.id) - rosterOf(a.team.id));
  return (
    <div className="overflow-x-auto rounded-xl bg-surface">
      <table className="w-full min-w-[60rem] border-collapse text-sm">
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="px-4 py-2.5 text-left font-normal">
              <span className="sr-only">Team</span>
            </th>
            {COLUMNS.map((c) => (
              <th key={c.key} scope="col" className="px-2 py-2.5 text-center font-normal">
                <span className="inline-flex items-center gap-1.5">
                  <TransferRoleIcon role={c.roles[0]} />
                  {lab(c.label, lang)}
                </span>
              </th>
            ))}
            <th scope="col" className="px-2 py-2.5 text-right font-normal">
              <Tip
                label={lang === "en" ? TABLE_NOTE_EN : TABLE_NOTE}
                mode="float"
                align="right"
                side="bottom"
              >
                <span>{lab("Roster", lang)}</span>
              </Tip>
            </th>
            <th scope="col" className="px-4 py-2.5 text-right font-normal">
              {lab("Transfer", lang)}
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => (
            <TeamRow key={t.team.id} t={t} insights={insights} linked={linked} lang={lang} />
          ))}
          <FreeAgentRow agents={insights.freeAgents} linked={linked} lang={lang} />
        </tbody>
      </table>
    </div>
  );
}

function TeamRow({
  t,
  insights,
  linked,
  lang,
}: {
  t: TransferTeam;
  insights: TransferInsights;
  linked: boolean;
  lang: Lang;
}) {
  const score = insights.teams[t.team.id];
  const roster = insights.rosterCards[t.team.id];
  const logo = teamLogoSrc(t.team.id);
  const complete = score?.rosterNext != null;
  return (
    <tr className="border-t border-border/40">
      <th scope="row" className="px-4 py-2 text-left font-normal">
        {/* 陣容已確定的勾號垂直置中、靠格子右側（使用者 2026-11-24），各隊的勾號排成一直欄，好掃。 */}
        <span className="flex items-center justify-between gap-3">
          <Tip
            label={lang === "en" ? `${t.team.name}: roster comparison` : `${t.team.name}：陣容對照`}
            mode="float"
            side="auto"
            card={
              roster ? (
                <RosterCardBody card={roster} score={score} lang={lang} linked={linked} />
              ) : undefined
            }
            wide
          >
            {linked ? (
              <Link href={`/teams/${t.team.id}`} className="flex items-center gap-2 hover-glow">
                {logo && <AdaptiveLogo src={logo} size={20} />}
                <span className="font-semibold whitespace-nowrap">
                  {roster?.team.code ?? t.team.name}
                </span>
              </Link>
            ) : (
              <span className="flex items-center gap-2">
                {logo && <AdaptiveLogo src={logo} size={20} />}
                <span className="font-semibold whitespace-nowrap">
                  {roster?.team.code ?? t.team.name}
                </span>
              </span>
            )}
          </Tip>
          {rosterSettled(score) ? (
            <span className="flex shrink-0">
              <RosterSetMark lang={lang} />
            </span>
          ) : (
            // 沒確定的隊也留同樣寬度，隊名欄寬才不會因為有沒有勾號而不同。
            <span aria-hidden="true" className="invisible flex shrink-0">
              <RosterSetMark lang={lang} />
            </span>
          )}
        </span>
      </th>
      {COLUMNS.map((c) => (
        <td key={c.key} className="px-2 py-2 text-center">
          <Cell t={t} roles={c.roles} insights={insights} linked={linked} lang={lang} />
        </td>
      ))}
      <td className="px-2 py-2 text-right tabular-nums">
        {/* 陣容還沒補齊時顯示今年的戰隊評分（淡色），懸停看明細。 */}
        {score && (score.rosterNext ?? score.rosterPrev) != null ? (
          <Tip
            label={`Roster ${(score.rosterNext ?? score.rosterPrev)!.toFixed(0)}`}
            mode="float"
            align="right"
            side="auto"
            card={<TeamScoreCard s={score} lang={lang} />}
          >
            <span className={complete ? "font-semibold text-foreground" : "text-muted"}>
              {complete ? "" : "("}
              {(score.rosterNext ?? score.rosterPrev)!.toFixed(0)}
              {complete ? "" : ")"}
            </span>
          </Tip>
        ) : (
          <Missing className="opacity-60" />
        )}
      </td>
      <td className="px-4 py-2 text-right tabular-nums">
        {score && score.lines.length > 0 ? (
          <span className={`font-semibold ${deltaTone(score.total)}`}>
            {score.pending.length > 0 ? `(${signed(score.total)})` : signed(score.total)}
          </span>
        ) : (
          <Missing className="opacity-60" />
        )}
      </td>
    </tr>
  );
}

/** 一格：這一隊這個位置（後勤欄可能多列）的人，用「/」分隔。 */
function Cell({
  t,
  roles,
  insights,
  linked,
  lang,
}: {
  t: TransferTeam;
  roles: TransferRole[];
  insights: TransferInsights;
  linked: boolean;
  lang: Lang;
}) {
  const people: Array<{
    key: string;
    name: string;
    playerId: string | null;
    status: PersonStatus;
    rowKey: string;
  }> = [];
  t.rows.forEach((r, i) => {
    if (!roles.includes(r.role)) return;
    const rowKey = `${t.team.id}|${i}`;
    const card = insights.rowCards[rowKey];
    if (r.next) {
      const st = card?.entries.find((e) => e.name === r.next!.name)?.status ?? "stay";
      people.push({
        key: `${rowKey}n`,
        name: r.next.name,
        playerId: r.next.playerId,
        status: st,
        rowKey,
      });
    } else if (r.rumors.length > 0) {
      for (const x of r.rumors.slice(0, 2))
        people.push({
          key: `${rowKey}r${x.name}`,
          name: x.name,
          playerId: null,
          status: "rumor",
          rowKey,
        });
    } else if (r.prev && r.status !== "left") {
      // 上季選手還沒有任何消息：灰字列出，表示去留未宣布。
      people.push({
        key: `${rowKey}p`,
        name: r.prev.name,
        playerId: r.prev.playerId,
        status: r.expiredContract ? "expired" : "pending",
        rowKey,
      });
    }
  });
  if (people.length === 0) return <Missing className="opacity-60" />;
  return (
    <span className="inline-flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-0.5">
      {people.map((p, i) => {
        const card = insights.rowCards[p.rowKey];
        const cls = `whitespace-nowrap ${NAME_TONE[p.status]}`;
        return (
          <span
            key={p.key}
            // 分類篩選變暗用（同卡片檢視的列）。
            data-cat={insights.categories[p.rowKey]?.join(" ")}
            className="inline-flex items-baseline gap-1.5 transition-[opacity,filter] duration-200"
          >
            {i > 0 && (
              <span aria-hidden="true" className="text-muted/50">
                /
              </span>
            )}
            <Tip
              label={p.name}
              mode="float"
              side="auto"
              card={card ? <RowCardBody card={card} lang={lang} /> : undefined}
            >
              {linked && p.playerId ? (
                <Link href={`/players/${p.playerId}`} className={`${cls} hover:text-warn`}>
                  {p.name}
                </Link>
              ) : (
                <span className={cls}>{p.name}</span>
              )}
            </Tip>
            {p.status === "renewed" && (
              <FileSignature
                size={10}
                aria-label="Re-signed"
                className="shrink-0 self-center text-win"
              />
            )}
          </span>
        );
      })}
    </span>
  );
}

const FA_ROLES: TransferRole[] = ["top", "jungle", "mid", "bot", "support"];

/** 表格最下面的 FA 列：每個位置評分最高的幾位自由球員（紅＝已離隊為白字、未宣布為灰字），連到 FA 分頁。 */
/** 自由球員對應的分類（同篩選列）：有傳出去向＝Rumor、已離隊＝Left、合約到期還沒宣布＝Unannounced。 */
export function faStatus(a: Pick<FreeAgent, "kind" | "rumorTeams">): PersonStatus {
  if (a.rumorTeams.length > 0) return "rumor";
  return a.kind === "fa" ? "left" : "pending";
}

function FreeAgentRow({
  agents,
  linked,
  lang,
}: {
  agents: FreeAgent[];
  linked: boolean;
  lang: Lang;
}) {
  if (agents.length === 0) return null;
  return (
    <tr className="border-t border-border/60">
      <th scope="row" className="px-4 py-2.5 text-left font-normal">
        {/* 和隊伍列同樣的「圖示＋代號」排法（使用者 2026-11-26）：自由球員用「找隊伍的人」圖示。 */}
        {linked ? (
          <Link href="/transfers/fa" className="flex items-center gap-2 hover-glow">
            <UserRoundSearch size={20} aria-hidden="true" className="text-muted" />
            <span className="font-semibold whitespace-nowrap">FA</span>
          </Link>
        ) : (
          <span className="flex items-center gap-2">
            <UserRoundSearch size={20} aria-hidden="true" className="text-muted" />
            <span className="font-semibold whitespace-nowrap">FA</span>
          </span>
        )}
      </th>
      {COLUMNS.map((c) => {
        const list = agents.filter((a) => FA_ROLES.includes(c.roles[0]) && a.role === c.roles[0]);
        return (
          <td key={c.key} className="px-2 py-2.5 text-center align-top text-xs">
            {list.length === 0 ? (
              <Missing className="opacity-60" />
            ) : (
              <span className="inline-flex flex-wrap justify-center gap-x-1.5 gap-y-0.5">
                {list.slice(0, 6).map((a, i) => (
                  <span key={a.key} className="inline-flex items-baseline gap-1.5">
                    {i > 0 && (
                      <span aria-hidden="true" className="text-muted/50">
                        /
                      </span>
                    )}
                    {/* 名字套用和隊伍列相同的狀態顏色（使用者 2026-11-26）：有傳出去向＝Rumor、已離隊＝Left、
                        合約到期未宣布＝Contract ended；懸停同樣顯示選手卡。 */}
                    <Tip
                      label={a.name}
                      mode="float"
                      side="auto"
                      card={a.card ? <PlayerCardBody card={a.card} lang={lang} /> : undefined}
                    >
                      {linked && a.playerId ? (
                        <Link
                          href={`/players/${a.playerId}`}
                          className={`whitespace-nowrap ${NAME_TONE[faStatus(a)]} hover:text-warn`}
                        >
                          {a.name}
                        </Link>
                      ) : (
                        <span className={`whitespace-nowrap ${NAME_TONE[faStatus(a)]}`}>
                          {a.name}
                        </span>
                      )}
                    </Tip>
                  </span>
                ))}
                {list.length > 6 && <span className="text-muted">+{list.length - 6}</span>}
              </span>
            )}
          </td>
        );
      })}
      <td />
      <td />
    </tr>
  );
}
