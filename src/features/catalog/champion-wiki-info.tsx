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
import { NoteTip, Tip } from "@/features/common/tip";
import { RoleBadge } from "@/features/common/viz";
import { formatDateSlash } from "@/lib/format";
import { Runs } from "./item-text-view";

const RATINGS: Array<[keyof NonNullable<WikiChampion["ratings"]>, string]> = [
  ["damage", "傷害"],
  ["toughness", "坦度"],
  ["control", "控制"],
  ["mobility", "機動"],
  ["utility", "Support"],
  ["difficulty", "難度"],
];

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
export function ChampionInfoPanel({
  wiki,
  wikiDate,
}: {
  wiki: WikiChampion;
  wikiDate: string | null;
}) {
  const rows: Array<[string, React.ReactNode]> = [
    ["子職業", wiki.roles.map((r) => CHAMPION_ROLE_LABELS[r] ?? r).join("・")],
    [
      "定位",
      <span key="pos" className="inline-flex gap-1.5">
        {wiki.positions.map((p) => (
          <RoleBadge key={p} role={POSITION_ROLES[p] ?? p.toLowerCase()} size={14} />
        ))}
      </span>,
    ],
    ["資源", RESOURCE_LABELS[wiki.resource] ?? wiki.resource],
    ["攻擊類型", ATTACK_TYPE_LABELS[wiki.attackType] ?? wiki.attackType],
    ["適性傷害", ADAPTIVE_TYPE_LABELS[wiki.adaptiveType] ?? wiki.adaptiveType],
    [
      "上市日期",
      <span key="date" className="tabular-nums">
        {formatDateSlash(wiki.releaseDate)}
      </span>,
    ],
    [
      "價格",
      wiki.price ? (
        <span key="price" className="inline-flex items-center gap-3 tabular-nums">
          <Tip label="藍色精萃" mode="float" focusable className="gap-1">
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
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd className="min-w-0 text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {wiki.ratings && (
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs">
          {RATINGS.map(([key, label]) => (
            <div key={key} className="contents">
              <dt className="text-muted">{label}</dt>
              <dd className="flex items-center justify-end gap-2">
                <span className="sr-only">{wiki.ratings![key]} / 3</span>
                <RatingBar value={wiki.ratings![key]} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      <NoteTip
        align="right"
        label={`來源：LoL Wiki（Meraki${wikiDate ? ` · ${wikiDate}` : ""}），價格與定位可能已變動`}
      />
    </div>
  );
}

/**
 * 技能分級數值：冷卻與消耗都和目前版本一致才顯示；不一致時註明未顯示，避免把舊數字當現行數值。
 */
export function AbilityLeveling({ ability, wiki }: { ability: Ability; wiki?: WikiAbility }) {
  if (!wiki || ability.key === "P") return null;
  if (!abilityConsistent(ability, wiki)) {
    return <NoteTip className="mt-1" label="Wiki 數值與目前版本的冷卻／消耗不同，未顯示" />;
  }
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
