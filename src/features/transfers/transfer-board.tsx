import { FitText } from "@/features/common/fit-text";
import Link from "next/link";
import { connection } from "next/server";
import {
  ArrowRight,
  CircleEllipsis,
  FileSignature,
  FileText,
  Plane,
  TornContract,
} from "@/features/common/icons";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { TransferCardGlow } from "@/features/transfers/transfer-card-glow";
import { TransferViews } from "@/features/transfers/transfer-views";
import { TransferFilters } from "@/features/transfers/transfer-filters";
import { TransferNewsList } from "@/features/transfers/transfer-news-list";
import { TransferTable } from "@/features/transfers/transfer-table";
import { FreeAgentSection } from "@/features/transfers/transfer-free-agents";
import {
  RosterCardBody,
  RosterSetMark,
  RowCardBody,
  rosterSettled,
  TeamScoreCard,
  deltaTone,
  signed,
} from "@/features/transfers/transfer-insight-cards";
import {
  transferInsights,
  type TransferCategory,
  type TransferInsights,
} from "@/server/services/esports/transfer-insights";
import { TransferRoleIcon, transferRoleName } from "@/features/transfers/transfer-role-icon";
import {
  normName,
  rowFindKey,
  type TransferSearchEntry,
} from "@/features/transfers/transfer-search-key";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { lab, tr, zhTip, type Lang } from "@/features/transfers/transfer-i18n";
import { CompetitionMark } from "@/features/schedule/competition-mark";
import { TeamMark } from "@/features/schedule/team-mark";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { formatDateTime } from "@/lib/format";
import {
  TRANSFER_LEAGUES,
  getTransfersService,
  teamCodesByName,
  teamIdsByName,
  type TransferPerson,
  type TransferRow,
  type TransferTeam,
} from "@/server/services/esports/transfers-service";
import { Missing } from "@/features/common/missing";

/**
 * 轉會看板（ADR-055）：私人頁 `/transfers` 與公開頁 `/transfers/[league]/[view]`（ADR-485）共用。
 * `mode`：app＝站內版（隊伍、選手可點進個人頁，賽區用賽區 Logo）；public＝公開快照版
 * （不連到任何私人頁、賽區用文字代碼不用 Riot 商標、說明不提站內指令）。
 */
export async function TransferBoard({
  league,
  view,
  mode = "app",
  year,
  layout = "cards",
  lang = "zh",
}: {
  /** 介面語言（公開站可切中英，使用者 2026-11-24）；站內版一律中文。 */
  lang?: Lang;
  league: string;
  /** 歷年轉會期的上季年份（ADR-500）；省略為本季。 */
  year?: number;
  /** 整頁切換（使用者 2026-11-06）：in＝看位置換誰（預設）；out＝看上季選手去哪。 */
  view: "in" | "out";
  mode?: "app" | "public";
  /** 卡片或表格檢視（ADR-514，`?layout=table`）；表格只在站內版本季轉會期。 */
  layout?: "cards" | "table";
}) {
  await connection();
  const linked = mode === "app";
  const t$ = tr(lang);
  const svc = getTransfersService();
  const years = svc.years(league);
  // 本季不帶年份（網址與按鈕都把本季當成預設）；選到本季年份也一樣。
  const pastYear = year !== undefined && year !== years[0] ? year : null;
  const board = svc.board(league, pastYear ?? undefined);
  const historical = !!board?.historical;
  const code = (id: string) => SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id;
  const codes = teamCodesByName();
  // 去向隊伍的 Logo（隊名前，大小同文字，ADR-495）：只查畫面上會出現的隊名。
  const ids = teamIdsByName();
  const logos: Record<string, string | null> = {};
  for (const t of board?.teams ?? [])
    for (const r of t.rows) {
      if (r.out.team && !(r.out.team in logos))
        logos[r.out.team] = ids[r.out.team] ? teamLogoSrc(ids[r.out.team]) : null;
      // 新簽入選手原本所屬戰隊的 Logo（ADR-498）：本機比賽資料查到的直接用隊伍 ID，名單異動的隊名再查 ID。
      if (r.from && !(r.from.name in logos)) {
        const id = r.from.teamId ?? ids[r.from.name];
        logos[r.from.name] = id ? teamLogoSrc(id) : null;
      }
    }
  // 轉會評分、懸停卡、分類與消息（ADR-512）：使用者 2026-11-24 確認後公開版也放（消息只列標題、來源與原文連結）。
  // 公開版的歷年轉會期不放：每頁會從約 0.3 MB 變成 2 MB，幾十個年份頁讓整站超過 500 MB，每天上傳太重。
  const insights =
    board && board.teams.length > 0 && (linked || !historical) ? transferInsights(board) : null;
  const counts = Object.fromEntries(
    (["new", "stay", "expired", "pending", "maybe", "rumor", "left"] as TransferCategory[]).map(
      (c) => [c, Object.values(insights?.categories ?? {}).filter((x) => x.includes(c)).length],
    ),
  ) as Record<TransferCategory, number>;
  // 兩種檢視都先在伺服器產生，切換只在瀏覽器換清單，點擊後立即翻轉（使用者 2026-11-06：原本要等伺服器回應）。
  const list = (v: "in" | "out") =>
    !board || board.teams.length === 0 ? (
      <NoteTip
        label={
          pastYear
            ? t$(
                `這個賽區沒有 ${pastYear} 年的轉會期資料。`,
                `No ${pastYear} transfer window data for this league.`,
              )
            : t$("這個賽區還沒有比賽資料。", "No match data for this league yet.")
        }
      />
    ) : (
      <div className="space-y-8">
        {insights ? (
          <TransferFilters counts={counts} lang={lang}>
            {grid(v)}
          </TransferFilters>
        ) : (
          grid(v)
        )}
        {insights && !historical && insights.freeAgents.length > 0 && (
          <FreeAgentSection
            agents={insights.freeAgents}
            href={linked ? "/transfers/fa" : undefined}
            linked={linked}
            lang={lang}
          />
        )}
        {insights && !historical && (
          <TransferNewsList
            items={insights.news}
            fetchedAt={insights.newsFetchedAt}
            sources={insights.newsSources}
            lang={lang}
            linked={linked}
          />
        )}
      </div>
    );
  // 表格檢視（ADR-514）：同樣包在分類篩選裡，下面接消息清單（FA 已是表格最後一列）。
  const table =
    insights && board && !historical ? (
      <div className="space-y-8">
        <TransferFilters counts={counts} lang={lang}>
          <TransferTable teams={board.teams} insights={insights} linked={linked} lang={lang} />
        </TransferFilters>
        <TransferNewsList
          items={insights.news}
          fetchedAt={insights.newsFetchedAt}
          sources={insights.newsSources}
          lang={lang}
          linked={linked}
        />
      </div>
    ) : null;
  const grid = (v: "in" | "out") => (
    <ul className="transfer-grid grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3">
      {(board?.teams ?? []).map((t, i) => (
        <TeamCard
          key={t.team.id}
          t={t}
          index={i}
          view={v}
          codes={codes}
          logos={logos}
          linked={linked}
          historical={historical}
          insights={insights}
          lang={lang}
        />
      ))}
    </ul>
  );
  return (
    // key 帶賽區與檢視：站內版用 router.push 換賽區或檢視（搜尋跳轉）時重新建立，檢視狀態跟著網址（ADR-495）。
    <TransferViews
      key={`${league}|${view}|${pastYear ?? ""}`}
      initial={view}
      league={league}
      year={pastYear}
      years={years}
      nextLabel={board?.next ? `${board.next.year} ${board.next.split ?? ""}`.trim() : null}
      leagues={TRANSFER_LEAGUES.map((id) => ({
        id,
        code: code(id),
        // 公開版與站內版相同：賽區 Logo，名稱懸停才展開（使用者 2026-11-20，ADR-492）。
        // 賽區 Logo 屬 Riot 商標，Legal Jibber Jabber 未授權使用，風險由使用者決定承擔（ADR-491）。
        mark: <CompetitionMark competition={{ id }} size={22} />,
        years: id === league ? years : svc.years(id),
      }))}
      period={board ? `${board.previous.year} ${board.previous.split ?? ""}` : null}
      mode={mode}
      // 搜尋索引是本季的人員；歷年轉會期不放搜尋（ADR-500）。
      search={board?.historical ? [] : searchIndex(codes)}
      note={
        board?.historical ? (
          <InfoTip
            align="right"
            label={t$(
              `歷年轉會期：左欄為 ${board.previous.year} ${board.previous.split ?? ""} 實際上場最多的選手，右欄為 ${board.next?.year} ${board.next?.split ?? ""} 同一隊實際上場最多的選手（本機比賽資料）。Outgoing 顯示上季選手在下一季開打後 150 天內出場最多的隊伍，查不到為「–」（退休、替補或資料沒收錄的聯賽）。隊名是目前的名稱；教練、合約與傳言只有本季轉會期才有。`,
              `Past transfer window: the left column is the player who played the most for each team in ${board.previous.year} ${board.previous.split ?? ""}, the right column the one who played the most for the same team in ${board.next?.year} ${board.next?.split ?? ""} (match data). Outgoing shows the team a player appeared for most within 150 days after the next season started; "–" if not found (retired, substitute, or a league not covered). Team names are current names; coaches, contracts and rumors exist only for the current window.`,
            )}
          />
        ) : (
          board && (
            <InfoTip
              align="right"
              label={
                lang === "en"
                  ? `Left column: the player who played the most last season (${board.previous.year} ${board.previous.split ?? ""}). Right column: official roster changes recorded by Leaguepedia since ${board.since} (leaving and rejoining on the same day = re-signed). The small year after a name is when the contract ends (Leaguepedia Contracts); a player with no change whose contract runs more than 60 days longer is treated as staying. For roles without an official pick, a rumor recorded by Leaguepedia is shown in faded italics (not officially confirmed; hover for date and source); otherwise "–". Hover a player for ratings and news, hover a team for the roster comparison.${board.fetchedAt ? ` Data fetched ${formatDateTime(board.fetchedAt)}, updated daily.` : " Not synced yet."}`
                  : `左欄為上季（${board.previous.year} ${board.previous.split ?? ""}）實際上場最多的選手，右欄為 ${board.since} 之後 Leaguepedia 記錄的官方異動（同一天離隊又加入＝續約，綠色循環圖示）。名字後的小字年份為合約到期年（Leaguepedia Contracts）；沒有異動但合約在 60 天後才到期的選手視為留隊。還沒有官方人選的位置（沒有消息，或上季選手已離隊但還沒補人），若 Leaguepedia 收錄了傳言，以暗黃色省略號圖示＋淡色斜體顯示（未經官方證實，懸停看日期與消息來源）；都沒有顯示「–」。懸停選手看評分與消息，懸停隊伍看陣容對照。${board.fetchedAt ? `資料取得時間 ${formatDateTime(board.fetchedAt)}${linked ? "（npm run sync:transfers 更新）" : "，每天更新"}。` : linked ? "尚未同步，請執行 npm run sync:transfers。" : "尚未同步。"}`
              }
            />
          )
        )
      }
      views={{ in: list("in"), out: list("out") }}
      table={table}
      initialLayout={layout}
      lang={lang}
    />
  );
}

function TeamCard({
  t,
  index,
  view,
  codes,
  logos,
  linked,
  historical,
  insights,
  lang,
}: {
  lang: Lang;
  t: TransferTeam;
  index: number;
  insights: TransferInsights | null;
  view: "in" | "out";
  codes: Record<string, string>;
  logos: Record<string, string | null>;
  /** 站內版連到隊伍、選手頁；公開版不連（私人頁）。 */
  linked: boolean;
  /** 歷年轉會期（ADR-500）：去向是比賽資料推得，不是官方公告。 */
  historical: boolean;
}) {
  const header = (
    <>
      <TeamMark team={t.team} size={26} />
      {/* 卡片標題用戰隊縮寫（使用者 2026-11-26：全名太長會被截斷），全名放 title。 */}
      <span className="truncate font-semibold" title={t.team.name}>
        {("code" in t.team && t.team.code) || codes[t.team.name] || t.team.name}
      </span>
      {/* 標題整塊已有陣容對照的懸停，這裡只畫圖示（陣容對照卡標題也有同一個勾勾）。 */}
      {rosterSettled(insights?.teams[t.team.id]) && <RosterSetMark plain lang={lang} />}
    </>
  );
  const score = insights?.teams[t.team.id];
  // 隊伍轉會評分（ADR-512）：卡片標題右側，懸停看每路的新人−舊人與續留加分。
  // 全部位置都還沒宣布時不顯示（0 分會誤以為已經算過）。
  const scoreBadge = score && score.lines.length > 0 && (
    <Tip
      label={`Team transfer score ${signed(score.total)}`}
      mode="float"
      align="right"
      card={<TeamScoreCard s={score} lang={lang} />}
      side="auto"
      className="ml-auto shrink-0 pl-2"
    >
      <span className={`text-sm font-semibold tabular-nums ${deltaTone(score.total)}`}>
        {signed(score.total)}
      </span>
    </Tip>
  );
  return (
    <li
      // 切換檢視時卡片依序翻轉進場（transfer-flip，使用者 2026-11-06）；外層 key 帶檢視，切換即重新播放。
      className="transfer-flip relative isolate rounded-xl bg-surface"
      style={{ "--i": index } as React.CSSProperties}
    >
      <TransferCardGlow src={teamLogoSrc(t.team.id)} />
      {insights ? (
        <div className="flex items-center border-b border-border/60 pr-4">
          {/* 懸停顯示今年與明年的陣容對照，點擊照舊進隊伍頁（使用者 2026-11-24，ADR-514）；公開版沒有隊伍頁，只懸停。 */}
          <Tip
            label={lang === "en" ? `${t.team.name}: roster comparison` : `${t.team.name}：陣容對照`}
            mode="float"
            side="auto"
            card={
              insights.rosterCards[t.team.id] ? (
                <RosterCardBody
                  card={insights.rosterCards[t.team.id]}
                  score={score}
                  lang={lang}
                  linked={linked}
                />
              ) : undefined
            }
            wide
            className="min-w-0"
          >
            {linked ? (
              <Link
                href={`/teams/${t.team.id}`}
                className="flex min-w-0 items-center gap-2.5 px-4 py-3 hover-glow"
              >
                {header}
              </Link>
            ) : (
              <span className="flex min-w-0 items-center gap-2.5 px-4 py-3">{header}</span>
            )}
          </Tip>
          {scoreBadge}
        </div>
      ) : (
        <div className="flex items-center gap-2.5 border-b border-border/60 px-4 py-3">
          {header}
        </div>
      )}
      {/* 欄寬由整張卡共用（transfer-rows，subgrid）：左欄依最長的上季名字決定、最多 42%，各列箭頭仍對齊（使用者 2026-12-10）。 */}
      <ul className="transfer-rows divide-y divide-border/40">
        {/* 「去哪」只看上季的人：沒有上季人員的 BP／其他教練列（新加入、傳言）在這裡只會是「— → —」，不顯示（ADR-499）。 */}
        {t.rows
          .map((r, i) => ({ r, i }))
          .filter(
            ({ r }) => view === "in" || !!r.prev || (r.role !== "strategic" && r.role !== "staff"),
          )
          .map(({ r, i }) => (
            <Row
              key={`${r.role}-${i}`}
              rowKey={`${t.team.id}|${i}`}
              r={r}
              view={view}
              team={t.team.name}
              codes={codes}
              logos={logos}
              linked={linked}
              historical={historical}
              insights={insights}
              lang={lang}
            />
          ))}
      </ul>
    </li>
  );
}

function Person({
  p,
  strong,
  linked,
  card,
  align = "right",
  lang,
}: {
  lang: Lang;
  p: TransferPerson;
  strong: boolean;
  linked: boolean;
  /** 選手懸停卡（ADR-512，轉會頁例外）；沒有就只顯示名字。 */
  card?: TransferInsights["rowCards"][string];
  align?: "left" | "right";
}) {
  // 顏色對應上方分類篩選列（使用者 2026-11-26，同表格檢視）：New 綠色粗體、留隊與續約白色、上季名字灰色。
  const cls = strong
    ? "font-semibold text-win"
    : align === "left"
      ? "text-muted"
      : "text-foreground";
  const name =
    linked && p.playerId ? (
      <Link href={`/players/${p.playerId}`} className={`truncate hover:text-warn ${cls}`}>
        {p.name}
      </Link>
    ) : (
      <span className={`truncate ${cls}`}>{p.name}</span>
    );
  if (!card) return name;
  return (
    <Tip
      label={`${p.name}${lang === "en" ? ": " : "："}${card.team.name} ${card.role}`}
      mode="float"
      align={align}
      card={<RowCardBody card={card} lang={lang} />}
      side="auto"
      className="min-w-0 max-w-full"
    >
      {name}
    </Tip>
  );
}

/**
 * 一個位置：上季（淡色）→ 新賽季（換人白字加粗；續約加 Re-signed；離隊紅字 Left；
 * 沒有官方消息但有傳言時淡色斜體加 Rumor，懸停列出所有傳言與來源；都沒有「–」）。
 */
function Row({
  r,
  view,
  team,
  codes,
  logos,
  linked,
  historical,
  rowKey,
  insights,
  lang,
}: {
  lang: Lang;
  /** 懸停卡與分類的鍵（`${隊伍ID}|${列序}`）。 */
  rowKey: string;
  insights: TransferInsights | null;
  r: TransferRow;
  view: "in" | "out";
  /** 這張卡的正式隊名（搜尋時只標選中隊伍的列）。 */
  team: string;
  codes: Record<string, string>;
  logos: Record<string, string | null>;
  linked: boolean;
  /** 歷年轉會期（ADR-500）：去向是比賽資料推得，不是官方公告。 */
  historical: boolean;
}) {
  return (
    // 欄寬由外層 transfer-rows 決定（subgrid），欄最小都是 0，傳言或長隊名只會截斷、不會溢出到左欄。
    // data-find：選手搜尋用的名字清單（上季、新賽季、傳言人選，ADR-495）。
    <li
      data-find={rowFindKey([r.prev?.name, r.next?.name, r.rumors[0]?.name])}
      data-team={normName(team)}
      data-cat={insights?.categories[rowKey]?.join(" ")}
      className="transition-[opacity,filter] duration-200 items-center gap-y-2 px-4 py-2 text-sm"
    >
      <Tip label={zhTip(transferRoleName(r.role, lang), lang)} mode="float">
        <TransferRoleIcon role={r.role} />
      </Tip>
      {/* 左欄寬度跟著整張卡最長的上季名字，上限 42%，其餘給右欄的去向（隊名、傳言較長，使用者 2026-11-12：Nongshim RedForce 放不下）。 */}
      {/* 合約內離隊（ADR-495）：上季選手名字後加撕開的合約圖示。 */}
      <span className="flex min-w-0 items-center gap-1.5">
        {r.prev && insights?.rowCards[rowKey] ? (
          <Person
            p={r.prev}
            strong={false}
            linked={false}
            align="left"
            card={insights.rowCards[rowKey]}
            lang={lang}
          />
        ) : (
          <span className="min-w-0 truncate text-muted">{r.prev?.name ?? <Missing />}</span>
        )}
        {r.released && (
          <Tip
            label={zhTip(
              lang === "en"
                ? `Released: left before the contract ended. Left on ${r.released.date.slice(5).replace("-", "/")}, contract was until ${r.released.contractEnd}. The data cannot tell a termination, mutual release or buyout apart (Leaguepedia)`
                : `Released：合約內離隊。${r.released.date.slice(5).replace("-", "/")} 離隊，原合約至 ${r.released.contractEnd}。資料分不出是解約、合意解約或被買斷（Leaguepedia）`,
              lang,
            )}
            mode="float"
            className="shrink-0"
          >
            <TornContract size={12} aria-hidden="true" className="text-loss/80" />
            <span className="sr-only">Released</span>
          </Tip>
        )}
      </span>
      <ArrowRight size={12} aria-hidden="true" className="text-muted/50" />
      {/* 右欄分三欄：名字｜狀態圖示｜尾端註記（合約年、+N）（使用者 2026-11-17 選 A，ADR-484）。
          名字靠右（原本位置），圖示緊貼名字右邊、固定一欄所以上下對齊；沒有圖示的列也留同樣寬度，
          名字右緣一致；註記欄固定寬度，維持同一條右緣（使用者 2026-11-08）。 */}
      <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_0.75rem_1.25rem] items-center gap-1.5">
        <span className="flex min-w-0 items-center justify-end gap-1.5 text-right">
          {view === "out" ? (
            <OutCell r={r} codes={codes} logos={logos} lang={lang} />
          ) : r.next ? (
            <>
              {/* 已確認簽約的新人：名字前放原本所屬戰隊的 Logo（使用者 2026-11-21，ADR-498）。 */}
              {r.from && logos[r.from.name] && (
                <Tip
                  label={zhTip(
                    lang === "en" ? `From: ${r.from.name}` : `From：原屬 ${r.from.name}`,
                    lang,
                  )}
                  mode="float"
                  align="right"
                  className="shrink-0"
                >
                  <AdaptiveLogo src={logos[r.from.name]!} size={14} />
                  <span className="sr-only">From {r.from.name}</span>
                </Tip>
              )}
              <Person
                p={r.next}
                strong={r.status === "new"}
                linked={linked}
                card={insights?.rowCards[rowKey]}
                lang={lang}
              />
            </>
          ) : r.rumors.length > 0 ? (
            // 上季選手已離隊、還沒官方補人時也列傳言（ADR-500），懸停說明會註明上季選手已離隊。
            <RumorCell r={r} card={insights?.rowCards[rowKey]} lang={lang} />
          ) : r.status === "left" ? (
            <span className="text-xs text-loss">{lab("Left", lang)}</span>
          ) : (
            <Missing className="opacity-60" />
          )}
        </span>
        <StatusIcon
          r={r}
          view={view}
          historical={historical}
          maybe={!!insights?.categories[rowKey]?.includes("maybe")}
          lang={lang}
        />
        <Suffix r={r} view={view} lang={lang} />
      </span>
    </li>
  );
}

/** 狀態圖示欄（固定寬度，圖示上下對齊）：續約為綠色簽約圖示、合約中為灰色文件圖示、傳言為省略號圖示，其他留空。 */
function StatusIcon({
  r,
  view,
  historical,
  maybe = false,
  lang,
}: {
  lang: Lang;
  r: TransferRow;
  view: "in" | "out";
  historical: boolean;
  /** 可能轉會（ADR-514）：人還在名單上，但傳出要去其他隊。 */
  maybe?: boolean;
}) {
  if (maybe && view === "in")
    return (
      <Tip
        label={zhTip(
          lang === "en"
            ? "May leave: still on the roster (stays or under contract), but reported to be moving to another team. Hover the name for news"
            : "May leave：可能轉會。人還在名單上（續留或合約中），但傳出要去其他隊，懸停選手名看消息",
          lang,
        )}
        mode="float"
        align="right"
        className="shrink-0 justify-center"
      >
        <Plane size={12} aria-hidden="true" className="text-kw-magic" />
        <span className="sr-only">May leave</span>
      </Tip>
    );
  const renewed = view === "in" && !!r.next && r.status === "renewed";
  const rumor = view === "out" ? r.out.kind === "rumor" : !r.next && r.rumors.length > 0;
  // 簽約（ADR-495）：「去哪」檢視中官方加入他隊、「換誰」檢視中新簽入的選手；與續約同一個綠色簽約圖示，說明不同。
  const signed =
    (view === "out" && r.out.kind === "joined") ||
    (view === "in" && !!r.next && r.status === "new");
  if (signed)
    return (
      <Tip
        label={zhTip(
          lang === "en"
            ? historical
              ? view === "out"
                ? `Joined: played for ${r.out.team} next season (match data)`
                : "Joined: new to the team next season (match data)"
              : view === "out"
                ? `Signed: officially joined ${r.out.team}`
                : "Signed: newly signed"
            : historical
              ? view === "out"
                ? `Joined：下一季效力 ${r.out.team}（比賽資料）`
                : "Joined：下一季新加入（比賽資料）"
              : view === "out"
                ? `Signed：官方宣布加入 ${r.out.team}`
                : "Signed：新簽約加入",
          lang,
        )}
        mode="float"
        align="right"
        className="shrink-0 justify-center"
      >
        <FileSignature size={12} aria-hidden="true" className="text-win" />
        <span className="sr-only">Signed</span>
      </Tip>
    );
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
        label={zhTip(
          lang === "en"
            ? `Under contract until ${r.contractEnd} (Leaguepedia)`
            : `Under contract：合約中，至 ${r.contractEnd}（Leaguepedia）`,
          lang,
        )}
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
      <Tip
        label={zhTip(
          lang === "en" ? "Rumor: not officially confirmed" : "Rumor：傳言，未經官方證實",
          lang,
        )}
        mode="float"
        align="right"
        className="shrink-0"
      >
        <CircleEllipsis size={12} aria-hidden="true" className="text-warn/80" />
      </Tip>
    );
  return <span />;
}

/** 尾端註記：合約到期年（'28，懸停看完整日期）或傳言還有幾筆（+N）；沒有就留空，欄寬不變。 */
function Suffix({ r, view, lang }: { r: TransferRow; view: "in" | "out"; lang: Lang }) {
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
      : !r.next
        ? r.rumors.length - 1
        : 0;
  if (contract)
    return (
      <Tip
        label={zhTip(
          lang === "en"
            ? `Contract until ${contract} (Leaguepedia)`
            : `合約至 ${contract}（Leaguepedia）`,
          lang,
        )}
        mode="float"
        align="right"
      >
        {/* 續約的到期年綠色（使用者 2026-11-26 選 E：名字白、合約圖示與年份綠），合約中留隊灰色。 */}
        <span
          className={`text-[0.625rem] tabular-nums ${view === "in" && r.status === "renewed" ? "text-win" : "text-muted"}`}
        >{`'${contract.slice(2, 4)}`}</span>
      </Tip>
    );
  if (more > 0) return <span className="text-[0.625rem] text-muted tabular-nums">+{more}</span>;
  return <span />;
}

/**
 * 「去哪」檢視的右欄：留隊（Stays＋合約年）、官方確定加入他隊（白字隊名）、傳言（省略號圖示＋淡色斜體，
 * 懸停列出全部與來源）、確定離隊去向未知（Left）、沒有消息（—）。
 */
function OutCell({
  r,
  codes,
  logos,
  lang,
}: {
  r: TransferRow;
  codes: Record<string, string>;
  logos: Record<string, string | null>;
  lang: Lang;
}) {
  const o = r.out;
  // 隊名前的隊伍 Logo，大小同文字（14px，ADR-495）；查不到 Logo 時只顯示隊名。
  const logo = o.team ? logos[o.team] : null;
  const mark = logo ? (
    <span className="flex shrink-0">
      <AdaptiveLogo src={logo} size={14} />
    </span>
  ) : null;
  if (o.kind === "stay") return <span className="text-xs text-win">{lab("Stays", lang)}</span>;
  if (o.kind === "joined")
    return (
      <span className="flex min-w-0 items-center justify-end gap-1.5">
        {mark}
        <FitText
          className="min-w-0 text-right font-semibold text-foreground"
          fallback={codes[o.team ?? ""]}
        >
          {shortTeam(o.team ?? "")}
        </FitText>
      </span>
    );
  if (o.kind === "rumor") {
    const lines = o.rumors.map((x) =>
      lang === "en"
        ? `${x.date.slice(5).replace("-", "/")} → ${x.self ? "stays" : shortTeam(x.team)}${LEAGUE_CODES[x.team] ? " (team undecided)" : ""}${x.site ? `, source: ${x.site}` : ""}`
        : `${x.date.slice(5).replace("-", "/")} → ${x.self ? "續留" : shortTeam(x.team)}${LEAGUE_CODES[x.team] ? "（隊伍未定）" : ""}${x.site ? `，消息來源：${x.site}` : ""}`,
    );
    // 最新一筆是續留本隊的傳言（ADR-500）：顯示淡色斜體 Stays，不重複本隊隊名與 Logo。
    const self = o.rumors[0]?.self ?? false;
    return (
      <Tip
        label={zhTip(
          lang === "en"
            ? `Rumor: not officially confirmed. ${lines.join(". ")}.${o.contractEnd ? ` Current contract until ${o.contractEnd}.` : ""} Source: rumors recorded by Leaguepedia`
            : `Rumor：傳言，未經官方證實。${lines.join("。")}。${o.contractEnd ? `目前合約至 ${o.contractEnd}。` : ""}來源：Leaguepedia 收錄的傳聞`,
          lang,
        )}
        mode="float"
        align="right"
        nowrap
        className="min-w-0 max-w-full"
      >
        <span className="flex min-w-0 items-center justify-end gap-1.5 text-muted italic">
          {!self && mark}
          <span className="sr-only">{lab("Rumor", lang)}</span>
          {self ? (
            <span className="text-xs">{lab("Stays", lang)}</span>
          ) : (
            // 放不下先縮小字級，最小 11px 才截斷（使用者 2026-11-12：Nongshim RedForce 衝出卡片）。
            <FitText className="min-w-0 text-right" fallback={codes[o.team ?? ""]}>
              {shortTeam(o.team ?? "")}
            </FitText>
          )}
        </span>
      </Tip>
    );
  }
  if (o.kind === "left") return <span className="text-xs text-loss">{lab("Left", lang)}</span>;
  return <Missing className="opacity-60" />;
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
function RumorCell({
  r,
  card,
  lang,
}: {
  r: TransferRow;
  card?: TransferInsights["rowCards"][string];
  lang: Lang;
}) {
  const top = r.rumors[0]!;
  const lines = r.rumors.map((x) =>
    lang === "en"
      ? `${x.date.slice(5).replace("-", "/")} ${x.name} (from ${shortTeam(x.team)})${x.site ? `, source: ${x.site}` : ""}`
      : `${x.date.slice(5).replace("-", "/")} ${x.name}（自 ${shortTeam(x.team)}）${x.site ? `，消息來源：${x.site}` : ""}`,
  );
  return (
    <Tip
      label={zhTip(
        lang === "en"
          ? `Rumor: not officially confirmed. ${r.status === "left" && r.prev ? `Last season's ${r.prev.name} has left. ` : ""}${lines.join(". ")}. Source: rumors recorded by Leaguepedia`
          : `Rumor：傳言，未經官方證實。${r.status === "left" && r.prev ? `上季的 ${r.prev.name} 已確定離隊。` : ""}${lines.join("。")}。來源：Leaguepedia 收錄的傳聞`,
        lang,
      )}
      mode="float"
      align="right"
      // 每筆傳言維持一行（使用者 2026-11-06：斷行不好讀），提示放寬到 30rem。
      nowrap
      // 站內版改顯示這個位置的懸停卡（傳言人選、來自哪隊、相關消息，ADR-514）。
      card={card ? <RowCardBody card={card} lang={lang} /> : undefined}
      side={card ? "auto" : "top"}
      className="min-w-0 max-w-full"
    >
      {/* 傳言黃色斜體，對應篩選列的 Rumor（使用者 2026-11-26）。 */}
      <span className="flex min-w-0 items-center justify-end text-warn/85 italic">
        <span className="sr-only">{lab("Rumor", lang)}</span>
        <FitText className="min-w-0 text-right">{top.name}</FitText>
      </span>
    </Tip>
  );
}

/**
 * 選手搜尋索引（使用者 2026-11-21，ADR-495）：所有賽區的上季選手（prev，開「去哪」）與新賽季新加入的人
 * （next，開「換誰」；同一人續留不重複列）。每個請求或匯出各算一次，六個賽區約數百筆。
 */
function searchIndex(codes: Record<string, string>): TransferSearchEntry[] {
  const svc = getTransfersService();
  const out: TransferSearchEntry[] = [];
  for (const id of TRANSFER_LEAGUES) {
    const b = svc.board(id);
    if (!b) continue;
    const leagueCode = SUPPORTED_COMPETITIONS.find((c) => c.id === id)?.code ?? id;
    for (const t of b.teams) {
      const base = {
        league: id,
        leagueCode,
        team: codes[t.team.name] && t.team.name.length > 16 ? codes[t.team.name] : t.team.name,
        teamKey: normName(t.team.name),
        teamLogo: teamLogoSrc(t.team.id),
      };
      for (const r of t.rows) {
        if (r.prev) out.push({ ...base, name: r.prev.name, role: r.role, where: "prev" });
        if (r.next && r.next.name !== r.prev?.name)
          out.push({ ...base, name: r.next.name, role: r.role, where: "next" });
      }
    }
  }
  return out;
}
