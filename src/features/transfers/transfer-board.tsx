import { FitText } from "@/features/common/fit-text";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  CircleEllipsis,
  UserRound,
  FileSignature,
  FileText,
} from "@/features/common/icons";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { TransferCardGlow } from "@/features/transfers/transfer-card-glow";
import { TransferViews } from "@/features/transfers/transfer-views";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { RoleIcon } from "@/features/common/viz";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { formatDateTime } from "@/lib/format";
import {
  TRANSFER_LEAGUES,
  getTransfersService,
  teamCodesByName,
  type TransferPerson,
  type TransferRow,
  type TransferTeam,
} from "@/server/services/esports/transfers-service";

const ROLE_NAMES: Record<string, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
  coach: "教練",
};

/**
 * 轉會看板（ADR-055）：私人頁 `/transfers` 與公開頁 `/transfers/[league]/[view]`（ADR-485）共用。
 * `mode`：app＝站內版（隊伍、選手可點進個人頁，賽區用賽區 Logo）；public＝公開快照版
 * （不連到任何私人頁、賽區用文字代碼不用 Riot 商標、說明不提站內指令）。
 */
export async function TransferBoard({
  league,
  view,
  mode = "app",
}: {
  league: string;
  /** 整頁切換（使用者 2026-11-06）：in＝看位置換誰（預設）；out＝看上季選手去哪。 */
  view: "in" | "out";
  mode?: "app" | "public";
}) {
  await connection();
  const linked = mode === "app";
  const board = getTransfersService().board(league);
  const code = (id: string) => SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id;
  const codes = teamCodesByName();
  // 兩種檢視都先在伺服器產生，切換只在瀏覽器換清單，點擊後立即翻轉（使用者 2026-11-06：原本要等伺服器回應）。
  const list = (v: "in" | "out") =>
    !board || board.teams.length === 0 ? (
      <NoteTip label="這個賽區還沒有比賽資料。" />
    ) : (
      <ul className="transfer-grid grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3">
        {board.teams.map((t, i) => (
          <TeamCard key={t.team.id} t={t} index={i} view={v} codes={codes} linked={linked} />
        ))}
      </ul>
    );
  return (
    <TransferViews
      initial={view}
      league={league}
      leagues={TRANSFER_LEAGUES.map((id) => ({
        id,
        code: code(id),
        // 公開版平常是文字代碼，懸停時從左側展開賽區 Logo（使用者 2026-11-20 指定，ADR-491；
        // 賽區 Logo 屬 Riot 商標，Legal Jibber Jabber 未授權使用，風險由使用者決定承擔）。
        mark: linked ? (
          <CompetitionMark competition={{ id }} size={22} />
        ) : (
          <span className="inline-flex items-center">
            <span
              aria-hidden="true"
              className="inline-flex w-0 overflow-hidden opacity-0 transition-[width,opacity,margin] duration-200 ease-out group-hover:mr-1.5 group-hover:w-[22px] group-hover:opacity-100 group-focus-visible:mr-1.5 group-focus-visible:w-[22px] group-focus-visible:opacity-100"
            >
              <CompetitionMark competition={{ id }} size={22} />
            </span>
            <span className="text-xs font-semibold tracking-wide">{code(id)}</span>
          </span>
        ),
      }))}
      period={board ? `${board.previous.year} ${board.previous.split ?? ""}` : null}
      mode={mode}
      note={
        board && (
          <InfoTip
            align="right"
            label={`左欄為上季（${board.previous.year} ${board.previous.split ?? ""}）實際上場最多的選手，右欄為 ${board.since} 之後 Leaguepedia 記錄的官方異動（同一天離隊又加入＝續約，綠色循環圖示）。名字後的小字年份為合約到期年（Leaguepedia Contracts）；沒有異動但合約在 60 天後才到期的選手視為留隊。沒有官方消息的位置，若 Leaguepedia 收錄了傳言，以暗黃色省略號圖示＋淡色斜體顯示（未經官方證實，懸停看日期與消息來源）；都沒有顯示「—」。${board.fetchedAt ? `資料取得時間 ${formatDateTime(board.fetchedAt)}${linked ? "（npm run sync:transfers 更新）" : "，每天更新"}。` : linked ? "尚未同步，請執行 npm run sync:transfers。" : "尚未同步。"}`}
          />
        )
      }
      views={{ in: list("in"), out: list("out") }}
    />
  );
}

function TeamCard({
  t,
  index,
  view,
  codes,
  linked,
}: {
  t: TransferTeam;
  index: number;
  view: "in" | "out";
  codes: Record<string, string>;
  /** 站內版連到隊伍、選手頁；公開版不連（私人頁）。 */
  linked: boolean;
}) {
  const header = (
    <>
      <TeamMark team={t.team} size={26} />
      <span className="truncate font-semibold">{t.team.name}</span>
    </>
  );
  return (
    <li
      // 切換檢視時卡片依序翻轉進場（transfer-flip，使用者 2026-11-06）；外層 key 帶檢視，切換即重新播放。
      className="transfer-flip relative isolate rounded-xl bg-surface"
      style={{ "--i": index } as React.CSSProperties}
    >
      <TransferCardGlow src={teamLogoSrc(t.team.id)} />
      {linked ? (
        <Link
          href={`/teams/${t.team.id}`}
          className="flex items-center gap-2.5 border-b border-border/60 px-4 py-3 hover-glow"
        >
          {header}
        </Link>
      ) : (
        <div className="flex items-center gap-2.5 border-b border-border/60 px-4 py-3">
          {header}
        </div>
      )}
      <ul className="divide-y divide-border/40">
        {t.rows.map((r) => (
          <Row key={r.role} r={r} view={view} codes={codes} linked={linked} />
        ))}
      </ul>
    </li>
  );
}

function Person({ p, strong, linked }: { p: TransferPerson; strong: boolean; linked: boolean }) {
  const cls = strong ? "font-semibold text-foreground" : "text-muted";
  return linked && p.playerId ? (
    <Link href={`/players/${p.playerId}`} className={`truncate hover:text-warn ${cls}`}>
      {p.name}
    </Link>
  ) : (
    <span className={`truncate ${cls}`}>{p.name}</span>
  );
}

/**
 * 一個位置：上季（淡色）→ 新賽季（換人白字加粗；續約加 Re-signed；離隊紅字 Left；
 * 沒有官方消息但有傳言時淡色斜體加 Rumor，懸停列出所有傳言與來源；都沒有「—」）。
 */
function Row({
  r,
  view,
  codes,
  linked,
}: {
  r: TransferRow;
  view: "in" | "out";
  codes: Record<string, string>;
  linked: boolean;
}) {
  return (
    // 欄寬都設最小 0，傳言或長隊名只會截斷、不會溢出到左欄；新賽季欄稍寬（使用者 2026-11-06）。
    <li className="grid grid-cols-[1.25rem_minmax(0,0.9fr)_0.75rem_minmax(0,1.6fr)] items-center gap-2 px-4 py-2 text-sm">
      <Tip label={ROLE_NAMES[r.role]} mode="float">
        {r.role === "coach" ? (
          <UserRound size={16} aria-hidden="true" className="text-muted" />
        ) : (
          <RoleIcon role={r.role} size={16} />
        )}
      </Tip>
      {/* 左欄選手名通常短，右欄去向（隊名、傳言）較長，比例 0.9：1.6（使用者 2026-11-12：Nongshim RedForce 放不下）。 */}
      <span className="min-w-0 truncate text-muted">{r.prev?.name ?? "—"}</span>
      <ArrowRight size={12} aria-hidden="true" className="text-muted/50" />
      {/* 右欄分三欄：名字｜狀態圖示｜尾端註記（合約年、+N）（使用者 2026-11-17 選 A，ADR-484）。
          名字靠右（原本位置），圖示緊貼名字右邊、固定一欄所以上下對齊；沒有圖示的列也留同樣寬度，
          名字右緣一致；註記欄固定寬度，維持同一條右緣（使用者 2026-11-08）。 */}
      <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_0.75rem_1.25rem] items-center gap-1.5">
        <span className="flex min-w-0 items-center justify-end gap-1.5 text-right">
          {view === "out" ? (
            <OutCell r={r} codes={codes} />
          ) : r.next ? (
            <Person p={r.next} strong={r.status === "new"} linked={linked} />
          ) : r.status === "left" ? (
            <span className="text-xs text-loss">Left</span>
          ) : r.rumors.length > 0 ? (
            <RumorCell r={r} />
          ) : (
            <span className="text-muted/60">—</span>
          )}
        </span>
        <StatusIcon r={r} view={view} />
        <Suffix r={r} view={view} />
      </span>
    </li>
  );
}

/** 狀態圖示欄（固定寬度，圖示上下對齊）：續約為綠色簽約圖示、合約中為灰色文件圖示、傳言為省略號圖示，其他留空。 */
function StatusIcon({ r, view }: { r: TransferRow; view: "in" | "out" }) {
  const renewed = view === "in" && !!r.next && r.status === "renewed";
  const rumor =
    view === "out" ? r.out.kind === "rumor" : !r.next && r.status !== "left" && r.rumors.length > 0;
  if (renewed)
    return (
      <Tip label="Re-signed" mode="float" align="right" className="shrink-0 justify-center">
        <FileSignature size={12} aria-hidden="true" className="text-win" />
        <span className="sr-only">Re-signed</span>
      </Tip>
    );
  // 合約中（使用者 2026-11-17，ADR-484）：同一人、沒有續約、合約還沒到期。灰色文件圖示，與綠色的續約簽字圖示區分。
  // 狀態 same（官方名單同一人、未標續約）或 unknown（沒有異動、靠未到期合約推定留隊，見 transfers-service）。
  const underContract =
    view === "in" && !!r.next && (r.status === "same" || r.status === "unknown") && !!r.contractEnd;
  if (underContract)
    return (
      <Tip
        label={`Under contract：合約中，至 ${r.contractEnd}（Leaguepedia）`}
        mode="float"
        align="right"
        className="shrink-0 justify-center"
      >
        <FileText size={12} aria-hidden="true" className="text-muted" />
        <span className="sr-only">Under contract</span>
      </Tip>
    );
  if (rumor)
    return (
      <Tip label="Rumor：傳言，未經官方證實" mode="float" align="right" className="shrink-0">
        <CircleEllipsis size={12} aria-hidden="true" className="text-warn/80" />
      </Tip>
    );
  return <span />;
}

/** 尾端註記：合約到期年（'28，懸停看完整日期）或傳言還有幾筆（+N）；沒有就留空，欄寬不變。 */
function Suffix({ r, view }: { r: TransferRow; view: "in" | "out" }) {
  const contract =
    view === "out"
      ? r.out.kind === "stay"
        ? r.out.contractEnd
        : null
      : r.next
        ? r.contractEnd
        : null;
  const more =
    view === "out"
      ? r.out.kind === "rumor"
        ? r.out.rumors.length - 1
        : 0
      : !r.next && r.status !== "left"
        ? r.rumors.length - 1
        : 0;
  if (contract)
    return (
      <Tip label={`合約至 ${contract}（Leaguepedia）`} mode="float" align="right">
        <span className="text-[0.625rem] text-muted tabular-nums">{`'${contract.slice(2, 4)}`}</span>
      </Tip>
    );
  if (more > 0) return <span className="text-[0.625rem] text-muted tabular-nums">+{more}</span>;
  return <span />;
}

/**
 * 「去哪」檢視的右欄：留隊（Stays＋合約年）、官方確定加入他隊（白字隊名）、傳言（省略號圖示＋淡色斜體，
 * 懸停列出全部與來源）、確定離隊去向未知（Left）、沒有消息（—）。
 */
function OutCell({ r, codes }: { r: TransferRow; codes: Record<string, string> }) {
  const o = r.out;
  if (o.kind === "stay") return <span className="text-xs text-win">Stays</span>;
  if (o.kind === "joined")
    return (
      <FitText
        className="min-w-0 text-right font-semibold text-foreground"
        fallback={codes[o.team ?? ""]}
      >
        {shortTeam(o.team ?? "")}
      </FitText>
    );
  if (o.kind === "rumor") {
    const lines = o.rumors.map(
      (x) =>
        `${x.date.slice(5).replace("-", "/")} → ${shortTeam(x.team)}${LEAGUE_CODES[x.team] ? "（隊伍未定）" : ""}${x.site ? `，消息來源：${x.site}` : ""}`,
    );
    return (
      <Tip
        label={`Rumor：傳言，未經官方證實。${lines.join("。")}。${o.contractEnd ? `目前合約至 ${o.contractEnd}。` : ""}來源：Leaguepedia 收錄的傳聞`}
        mode="float"
        align="right"
        nowrap
        className="min-w-0 max-w-full"
      >
        <span className="flex min-w-0 items-center justify-end text-muted italic">
          <span className="sr-only">Rumor</span>
          {/* 放不下先縮小字級，最小 11px 才截斷（使用者 2026-11-12：Nongshim RedForce 衝出卡片）。 */}
          <FitText className="min-w-0 text-right" fallback={codes[o.team ?? ""]}>
            {shortTeam(o.team ?? "")}
          </FitText>
        </span>
      </Tip>
    );
  }
  if (o.kind === "left") return <span className="text-xs text-loss">Left</span>;
  return <span className="text-muted/60">—</span>;
}

/** 傳言的原隊伍只寫到聯賽時，改用聯賽代碼。 */
const LEAGUE_CODES: Record<string, string> = {
  "LoL Pro League": "LPL",
  "LoL Champions Korea": "LCK",
  "LoL EMEA Championship": "LEC",
  "League of Legends Championship Series": "LCS",
  "LoL Championship Series": "LCS",
  "League of Legends Championship Pacific": "LCP",
  "LoL Championship Pacific": "LCP",
  "Campeonato Brasileiro de League of Legends": "CBLOL",
};
const shortTeam = (team: string) => LEAGUE_CODES[team] ?? team;

/** 傳言（未經官方證實）：顯示傳出要加入的最新一人，懸停列出全部（日期、原隊伍、消息來源網站）。 */
function RumorCell({ r }: { r: TransferRow }) {
  const top = r.rumors[0]!;
  const lines = r.rumors.map(
    (x) =>
      `${x.date.slice(5).replace("-", "/")} ${x.name}（自 ${shortTeam(x.team)}）${x.site ? `，消息來源：${x.site}` : ""}`,
  );
  return (
    <Tip
      label={`Rumor：傳言，未經官方證實。${lines.join("。")}。來源：Leaguepedia 收錄的傳聞`}
      mode="float"
      align="right"
      // 每筆傳言維持一行（使用者 2026-11-06：斷行不好讀），提示放寬到 30rem。
      nowrap
      className="min-w-0 max-w-full"
    >
      <span className="flex min-w-0 items-center justify-end text-muted italic">
        <span className="sr-only">Rumor</span>
        <FitText className="min-w-0 text-right">{top.name}</FitText>
      </span>
    </Tip>
  );
}
