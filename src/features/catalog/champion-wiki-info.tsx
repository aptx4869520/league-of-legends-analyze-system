import {
  abilityConsistent,
  ADAPTIVE_TYPE_LABELS,
  ATTACK_TYPE_LABELS,
  CHAMPION_ROLE_LABELS,
  formatLeveling,
  levelingLabel,
  POSITION_ROLES,
  RESOURCE_LABELS,
} from "@/lib/catalog/champion-wiki";
import type { Ability, WikiAbility, WikiChampion } from "@/lib/domain/catalog";
import { BlueEssenceIcon, RiotPointsIcon } from "@/features/common/currency-icons";
import { Tip } from "@/features/common/tip";
import { RoleBadge } from "@/features/common/viz";
import { formatDateSlash } from "@/lib/format";
import { Runs } from "./item-text-view";

// 英文標籤、中文懸停（使用者 2026-11-12：這區也改成英文；UI_DESIGN 第 36 條）。
const RATINGS: Array<[keyof NonNullable<WikiChampion["ratings"]>, string, string]> = [
  ["damage", "Damage", "傷害"],
  ["toughness", "Toughness", "坦度"],
  ["control", "Control", "控制"],
  ["mobility", "Mobility", "機動"],
  ["utility", "Utility", "輔助"],
  ["difficulty", "Difficulty", "難度"],
];

/** Meraki 的英文代碼轉顯示用英文：BATTLEMAGE → Battlemage、BLOOD_WELL → Blood Well、PHYSICAL_DAMAGE → Physical。 */
const english = (code: string) =>
  code
    .replace(/_DAMAGE$/, "")
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** 英文值，懸停顯示中文。 */
function En({ code, zh }: { code: string; zh?: string }) {
  return zh ? (
    <Tip label={zh} mode="float" focusable>
      {english(code)}
    </Tip>
  ) : (
    <>{english(code)}</>
  );
}

/** 三格評分條（Riot 官方 1–3 分）。 */
function RatingBar({ value }: { value: number }) {
  return (
    <span className="flex gap-0.5" aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          className={`h-1 w-5 rounded-full ${n <= value ? "bg-accent/80" : "bg-surface-raised"}`}
        />
      ))}
    </span>
  );
}

/** 英雄資訊（參考 LoL Wiki 資訊框）：子職業、定位、資源、攻擊類型、上市日期、價格、能力評分。 */
export function ChampionInfoPanel({ wiki }: { wiki: WikiChampion }) {
  // [英文標籤, 中文（懸停）, 值]
  const rows: Array<[string, string, React.ReactNode]> = [
    [
      "Class",
      "子職業",
      <span key="class" className="inline-flex flex-wrap justify-end gap-x-1">
        {wiki.roles.map((r, i) => (
          <span key={r}>
            <En code={r} zh={CHAMPION_ROLE_LABELS[r]} />
            {i < wiki.roles.length - 1 ? " ·" : ""}
          </span>
        ))}
      </span>,
    ],
    [
      "Position",
      "定位",
      <span key="pos" className="inline-flex gap-1.5">
        {wiki.positions.map((p) => (
          <RoleBadge key={p} role={POSITION_ROLES[p] ?? p.toLowerCase()} size={14} />
        ))}
      </span>,
    ],
    ["Resource", "資源", <En key="res" code={wiki.resource} zh={RESOURCE_LABELS[wiki.resource]} />],
    [
      "Attack Type",
      "攻擊類型",
      <En key="atk" code={wiki.attackType} zh={ATTACK_TYPE_LABELS[wiki.attackType]} />,
    ],
    [
      "Adaptive",
      "適性傷害",
      <En key="ada" code={wiki.adaptiveType} zh={ADAPTIVE_TYPE_LABELS[wiki.adaptiveType]} />,
    ],
    [
      "Release",
      "上市日期",
      <span key="date" className="tabular-nums">
        {formatDateSlash(wiki.releaseDate)}
      </span>,
    ],
    [
      "Price",
      "價格",
      wiki.price ? (
        <span key="price" className="inline-flex items-center gap-3 tabular-nums">
          <Tip label="Blue Essence（藍色精萃）" mode="float" focusable className="gap-1">
            <span className="inline-flex items-center gap-1">
              <BlueEssenceIcon />
              <span className="text-kw-mana">{wiki.price.blueEssence}</span>
            </span>
          </Tip>
          <Tip label="RP" mode="float" focusable>
            <span className="inline-flex items-center gap-1">
              <RiotPointsIcon />
              <span className="text-kw-gold">{wiki.price.rp}</span>
            </span>
          </Tip>
        </span>
      ) : (
        "—"
      ),
    ],
  ];
  return (
    <div className="space-y-4 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
        {rows.map(([label, zh, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">
              <Tip label={zh} mode="float" focusable>
                {label}
              </Tip>
            </dt>
            <dd className="min-w-0 text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {wiki.ratings && (
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs">
          {RATINGS.map(([key, label, zh]) => (
            <div key={key} className="contents">
              <dt className="text-muted">
                <Tip label={zh} mode="float" focusable>
                  {label}
                </Tip>
              </dt>
              <dd className="flex items-center justify-end gap-2">
                <span className="sr-only">{wiki.ratings![key]} / 3</span>
                <RatingBar value={wiki.ratings![key]} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * 技能分級數值：冷卻與消耗都和目前版本一致才顯示；不一致時註明未顯示，避免把舊數字當現行數值。
 */
export function AbilityLeveling({ ability, wiki }: { ability: Ability; wiki?: WikiAbility }) {
  if (!wiki || ability.key === "P") return null;
  // 不一致時不顯示，說明改在技能名稱的懸停（使用者 2026-11-12：註解改到技能懸停、刪圖示）。
  if (!abilityConsistent(ability, wiki)) return null;
  if (wiki.leveling.length === 0) return null;
  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
      {wiki.leveling.map((l, i) => {
        const label = levelingLabel(l.attribute);
        return (
          <div key={i} className="contents">
            <dt className="text-muted" lang={label.english ? "en" : undefined}>
              {label.text}
            </dt>
            <dd className="tabular-nums">
              <Runs runs={formatLeveling(l)} />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
