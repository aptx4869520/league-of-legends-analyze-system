import { parseItemText, type TextRun, type TextTone } from "@/lib/catalog/item-text";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { matchWikiEffects, wikiToRuns } from "@/lib/catalog/wiki-text";
import type { WikiItem } from "@/lib/domain/catalog";
import { NoteTip } from "@/features/common/tip";

/** 語氣 → 文字色（globals.css --kw-*）；類別字串需完整寫出，Tailwind 才掃得到。 */
const TONE_CLASS: Record<TextTone, string> = {
  physical: "text-kw-physical",
  magic: "text-kw-magic",
  true: "font-semibold text-kw-true",
  heal: "text-kw-heal",
  shield: "text-kw-shield",
  mana: "text-kw-mana",
  speed: "text-kw-speed",
  attack: "text-kw-attack",
  armor: "text-kw-armor",
  mr: "text-kw-mr",
  keyword: "text-kw-keyword",
  gold: "text-kw-gold",
  title: "font-semibold text-accent",
};

const KIND_LABEL = { passive: "被動", active: "主動" } as const;

/**
 * 裝備說明（參考 LoL Wiki 資訊卡）：屬性綠色數值、效果左欄標示主動／被動、
 * 關鍵字依傷害與資源類型上色（治療綠、魔法紫、魔力藍、物理橘、攻速暴擊黃）。
 * 有 Wiki 資料（已通過一致性檢查）時，在對應效果下方加英文原句補係數；對不上時另列。
 */
export function ItemTextView({
  description,
  showStats = true,
  wiki,
  wikiDate,
  className,
}: {
  description: string;
  wiki?: WikiItem;
  /** Wiki 資料的來源更新日期（YYYY-MM-DD），顯示在來源註記。 */
  wikiDate?: string | null;
  /** 詳細頁另有屬性面板時設為 false。 */
  showStats?: boolean;
  className?: string;
}) {
  const text = parseItemText(description);
  const matched = wiki ? matchWikiEffects(text.effects, wiki) : null;
  const unmatched = wiki && !matched ? wiki.effects : [];
  // 來源附註接在最後一段文字末端（風味文字 → 未對上的英文 → 最後一個效果），不另起一行。
  const note = wiki ? (
    <NoteTip
      className="ml-1.5"
      label={`係數：LoL Wiki（Meraki${wikiDate ? ` · ${wikiDate}` : ""}），可能落後目前版本`}
    />
  ) : null;
  const noteAt = text.flavor ? "flavor" : unmatched.length > 0 ? "unmatched" : "effect";
  return (
    <div className={`space-y-3 text-xs leading-relaxed ${className ?? ""}`}>
      {showStats && text.stats.length > 0 && (
        <ul className="space-y-0.5">
          {text.stats.map((line) => {
            const m = line.match(/^([+-]?\d+(?:\.\d+)?%?)\s*(.*)$/);
            return (
              <li key={line} className="flex justify-between gap-3">
                <span className="text-muted">{m ? m[2] : line}</span>
                {m && <span className="text-win tabular-nums">+{m[1].replace(/^\+/, "")}</span>}
              </li>
            );
          })}
        </ul>
      )}
      {text.effects.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
          {text.effects.map((e, i) => (
            <div key={i} className="contents">
              <dt className="pt-px text-muted">{e.kind ? KIND_LABEL[e.kind] : ""}</dt>
              <dd className="min-w-0 text-foreground/85">
                {e.title && <span className="mr-1.5 font-semibold text-accent">{e.title}</span>}
                {e.lines.map((line, li) => (
                  <span key={li} className={li > 0 ? "block" : undefined}>
                    <Runs runs={line} />
                  </span>
                ))}
                {matched?.[i] && (
                  <span lang="en" className="mt-0.5 block text-[0.6875rem] text-muted">
                    <Runs runs={wikiToRuns(matched[i].text)} />
                    {noteAt === "effect" && i === text.effects.length - 1 && note}
                  </span>
                )}
                {!matched?.[i] && noteAt === "effect" && i === text.effects.length - 1 && note}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {unmatched.length > 0 && (
        <ul lang="en" className="space-y-1 text-[0.6875rem] text-muted">
          {unmatched.map((e, i) => (
            <li key={i}>
              {e.name && <span className="mr-1.5 font-semibold text-foreground/70">{e.name}</span>}
              <Runs runs={wikiToRuns(e.text)} />
              {noteAt === "unmatched" && i === unmatched.length - 1 && note}
            </li>
          ))}
        </ul>
      )}
      {text.flavor && (
        <p className="text-muted/80 italic">
          {text.flavor}
          {note}
        </p>
      )}
      {noteAt === "effect" && text.effects.length === 0 && note}
    </div>
  );
}

export function Runs({ runs }: { runs: TextRun[] }) {
  return runs.map((r, i) =>
    r.tone ? (
      <span key={i} className={TONE_CLASS[r.tone]}>
        {r.text}
      </span>
    ) : (
      // 沒有遊戲配色的文字：數字（秒數、次數、百分比等）依原則 29 加亮。
      <span key={i}>
        <HighlightNumbers text={r.text} />
      </span>
    ),
  );
}
