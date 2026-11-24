/**
 * 介面通用圖示（ADR-019）。
 * 只在這裡 import lucide-react，頁面用語意名稱取用；之後換圖示庫只需改這個檔案。
 * 遊戲專屬圖示（位置、物件）仍在 viz.tsx 自繪。圖示一律 aria-hidden，文字或 sr-only 負責語意。
 */
import {
  Activity,
  PlayingCards,
  ScrollText,
  ArrowRight,
  ArrowLeft,
  Newspaper,
  Moon,
  Sun,
  Monitor,
  Languages,
  CircleEllipsis,
  Archive,
  Asterisk,
  Ban,
  BowArrow,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  ChartLine,
  PanelLeft,
  Pencil,
  Circle,
  ExternalLink,
  EyeOff,
  KeyRound,
  LoaderCircle,
  PlugZap,
  Save,
  Trash2,
  ChevronDown,
  FileText,
  CalendarClock,
  Timer,
  TimerReset,
  AlarmClock,
  RotateCw,
  Tag,
  FileSignature,
  Gamepad2,
  User,
  Percent,
  Pointer,
  ClipboardList,
  Award,
  Skull,
  Hammer,
  LayoutDashboard,
  Flag,
  Microscope,
  Equal,
  Handshake,
  Wheat,
  Ruler,
  Lightbulb,
  FastForward,
  Pickaxe,
  HandHeart,
  SquareTerminal,
  CircleCheck,
  Clock,
  Coins,
  Crosshair,
  Crown,
  Database,
  Droplet,
  Eye,
  Flame,
  FlaskConical,
  Footprints,
  Gauge,
  Gem,
  Globe,
  Hand,
  Heart,
  HeartPulse,
  Hourglass,
  Info,
  History,
  Layers,
  Table2,
  ChartScatter,
  Grid3x3,
  LayoutTemplate,
  MoveHorizontal,
  MoveVertical,
  LayoutGrid,
  Medal,
  ListChecks,
  MapPin,
  Network,
  Package,
  Radar,
  Radio,
  Scale,
  Search,
  Shield,
  ShieldPlus,
  Sparkles,
  Sprout,
  Star,
  Sword,
  Swords,
  ThumbsUp,
  Syringe,
  Target,
  Trophy,
  UserRound,
  Tags,
  Users,
  Undo2,
  RotateCcw,
  Eraser,
  ArrowLeftRight,
  ListOrdered,
  MousePointerClick,
  X,
  TriangleAlert,
  Zap,
  TrendingUp,
  TrendingDown,
  ChartCandlestick,
  ArrowDownUp,
  RefreshCw,
  Map as MapIcon,
  Image as ImageIcon,
  ScreenShare,
  Pause,
  Minimize2,
  Maximize2,
  Download,
  Play,
  SquareDashed,
  createLucideIcon,
  SlidersHorizontal,
  ChevronRight,
  House,
  Plane,
  type LucideIcon,
} from "lucide-react";
import type { ItemCategoryKey, ItemTier } from "@/lib/catalog/item-groups";
import type { DataMode } from "@/lib/domain/data-mode";
import type { NavIconKey } from "@/lib/config/navigation";

export type { LucideIcon };
export {
  Moon,
  Sun,
  Monitor,
  Languages,
  Archive,
  House,
  Plane,
  SlidersHorizontal,
  ChevronRight,
  MapIcon,
  PlayingCards,
  RefreshCw,
  ScreenShare,
  Pause,
  Minimize2,
  Maximize2,
  Download,
  Play,
  SquareDashed,
  ArrowLeft,
  TrendingDown,
  TrendingUp,
  ChartCandlestick,
  ImageIcon,
  ArrowRight,
  ScrollText,
  CircleEllipsis,
  Newspaper,
  Hand,
  Undo2,
  RotateCcw,
  Eraser,
  ArrowLeftRight,
  ListOrdered,
  MousePointerClick,
  X,
  TriangleAlert,
  Medal,
  Flame,
  Hourglass,
  Ban,
  Layers,
  Globe,
  Table2,
  ChartScatter,
  Grid3x3,
  LayoutTemplate,
  MoveHorizontal,
  MoveVertical,
  Crosshair,
  Droplet,
  Footprints,
  Heart,
  HeartPulse,
  Shield,
  ShieldPlus,
  Sword,
  Zap,
  Gem,
  Star,
  Activity,
  History,
  Search,
  Sparkles,
  Asterisk,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  ChartLine,
  PanelLeft,
  Pencil,
  Circle,
  ExternalLink,
  EyeOff,
  KeyRound,
  LoaderCircle,
  PlugZap,
  Save,
  Trash2,
  ChevronDown,
  FileText,
  Target,
  CalendarClock,
  Timer,
  TimerReset,
  AlarmClock,
  RotateCw,
  Tag,
  FileSignature,
  Gamepad2,
  User,
  Percent,
  Pointer,
  ClipboardList,
  Award,
  Skull,
  Hammer,
  LayoutDashboard,
  Flag,
  Microscope,
  Equal,
  Handshake,
  Wheat,
  Ruler,
  Lightbulb,
  FastForward,
  Pickaxe,
  HandHeart,
  SquareTerminal,
  CircleCheck,
  Eye,
  Clock,
  Coins,
  Crown,
  Database,
  Gauge,
  Info,
  LayoutGrid,
  ListChecks,
  MapPin,
  Network,
  Package,
  Radar,
  Radio,
  Scale,
  Swords,
  ThumbsUp,
  Trophy,
  UserRound,
  Tags,
  Users,
};

/**
 * 裝備：胸甲（使用者 2026-11-05：方塊像包裹，改成裝甲意象）。lucide 沒有鎧甲圖示，以同樣的 24 格線條自繪：
 * 平直肩膀、內收袖孔、兩道腹甲分節、胸前中線。用在導覽列、改版的裝備段落與裝備頁件數；
 * 「基礎裝備」層級仍用方塊（Package），與「裝備」這個總稱區分。
 */
export const ChestArmor = createLucideIcon("chest-armor", [
  [
    "path",
    {
      d: "M9 3 4 4.8v3.8c1.8.3 3 1.5 3 3.2V19c3.2 1.9 6.8 1.9 10 0v-7.2c0-1.7 1.2-2.9 3-3.2V4.8L15 3c-.8 1.8-5.2 1.8-6 0Z",
      key: "body",
    },
  ],
  ["path", { d: "M7 12.2c3.2 1.2 6.8 1.2 10 0", key: "plate1" }],
  ["path", { d: "M7 15.6c3.2 1.2 6.8 1.2 10 0", key: "plate2" }],
  ["path", { d: "M12 5.8v6.4", key: "ridge" }],
]);

/**
 * 召喚師技能：仿閃現的四角閃光＋衝刺線（使用者 2026-11-05：地圖頁分頁要去背圖示；官方技能圖示都是滿版方形插畫）。
 * 不用 Zap（已代表攻擊速度）、WandSparkles（已代表魔法攻擊裝備）。
 */
export const SummonerSpell = createLucideIcon("summoner-spell", [
  ["path", { d: "M15 3l1.6 4.4L21 9l-4.4 1.6L15 15l-1.6-4.4L9 9l4.4-1.6Z", key: "spark" }],
  ["path", { d: "M3 21l5-5", key: "trail1" }],
  ["path", { d: "M3 15.5l3-3", key: "trail2" }],
  ["path", { d: "M8.5 21l3-3", key: "trail3" }],
]);

/**
 * 合約內離隊（解約、合意解約或被買斷，ADR-495）：被撕成兩半的合約。lucide 沒有對應圖示，以同樣的 24 格線條自繪：
 * 由左到右一道不規則的閃電狀折線把紙撕成上下兩半，上半保留右上摺角，兩半間距 4 單位（12px 仍看得出撕開）
 * （使用者 2026-11-21：先要「直的撕毀，有一點閃電狀」，再改「橫向的」，ADR-497）。
 */
export const TornContract = createLucideIcon("torn-contract", [
  ["path", { d: "M14.5 2H6a2 2 0 0 0-2 2v6.6l3.5 1.8 3-2.4 3.2 2 2.6-2 3.7 1.6V7.5Z", key: "top" }],
  ["path", { d: "M14.5 2v5.5H20", key: "fold" }],
  [
    "path",
    {
      d: "M4 14.6l3.5 1.8 3-2.4 3.2 2 2.6-2 3.7 1.6V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z",
      key: "bottom",
    },
  ],
]);

export const NAV_ICONS: Record<NavIconKey, LucideIcon> = {
  schedule: CalendarDays,
  live: Radio,
  bp: ClipboardList,
  champions: Crown,
  items: ChestArmor,
  rift: MapIcon,
  patches: ScrollText,
  tier: Layers,
  teams: Users,
  players: UserRound,
  transfers: ArrowLeftRight,
  rankings: Medal,
  competitions: Trophy,
  predictions: ChartLine,
};

/** 改版說明的段落（英雄、道具沿用導覽列圖示；符文與召喚師技能、地圖物件）。 */
export const PATCH_KIND_ICONS: Record<"champion" | "item" | "rune" | "map", LucideIcon> = {
  champion: Crown,
  item: ChestArmor,
  rune: Sparkles,
  map: MapIcon,
};

/** 改版分類（加強／削弱／調整／重製）的圖示，名稱懸停才出現。 */
export const PATCH_VERDICT_ICONS: Record<"buff" | "nerf" | "adjust" | "rework", LucideIcon> = {
  buff: TrendingUp,
  nerf: TrendingDown,
  adjust: ArrowDownUp,
  rework: RefreshCw,
};

export const SERIES_STATUS_ICONS: Record<
  "scheduled" | "in_progress" | "completed" | "cancelled",
  LucideIcon
> = {
  scheduled: CalendarClock,
  in_progress: Radio,
  completed: CircleCheck,
  cancelled: Ban,
};

export const DATA_MODE_ICONS: Record<DataMode, LucideIcon> = {
  live: Radio,
  delayed: Hourglass,
  manual: Hand,
  simulated: FlaskConical,
  historical: Archive,
};

/**
 * 自繪圖示（lucide 沒有合適的）：與 lucide 同為 24×24 線條圖示，可和其他圖示混用。
 * 匕首：斜向細長刃＋護手＋握柄＋柄頭；魔法書：攤開的書上方浮著一顆四角星形魔法石；
 * 坦克盾：lucide Shield 外框加一圈內盾（避免和裝備分類的單層盾牌一樣）。
 */
const Dagger = createLucideIcon("dagger", [
  ["path", { d: "M21 3c-.5 4-4 8.5-8.5 12.5L8.5 11.5C12.5 7 17 3.5 21 3z", key: "blade" }],
  ["path", { d: "M6.5 10.5l7 7", key: "guard" }],
  ["path", { d: "M9 15l-3.5 3.5", key: "grip" }],
  ["circle", { cx: "4.5", cy: "19.5", r: "1.2", key: "pommel" }],
]);
const SpellBook = createLucideIcon("spell-book", [
  ["path", { d: "M12 21c-2.5-1.5-6-2-9-1.5V11c3-.5 6.5 0 9 1.5", key: "left" }],
  ["path", { d: "M12 21c2.5-1.5 6-2 9-1.5V11c-3-.5-6.5 0-9 1.5", key: "right" }],
  ["path", { d: "M12 12.5V21", key: "spine" }],
  ["path", { d: "M12 2l1 2.5 2.5 1-2.5 1L12 9l-1-2.5-2.5-1 2.5-1Z", key: "gem" }],
]);

const TankShield = createLucideIcon("tank-shield", [
  [
    "path",
    {
      d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      key: "outer",
    },
  ],
  [
    "path",
    {
      d: "M16 12.5c0 3-2 4.6-4 5.5-2-.9-4-2.5-4-5.5V8.3c1.4-.1 2.8-.7 4-1.6 1.2.9 2.6 1.5 4 1.6z",
      key: "inner",
    },
  ],
]);

/**
 * 使用者 2026-11-07 指定的造型，都用 lucide 的 24 格線條自繪：
 * 鬥士＝交叉雙斧、物穿＝長鐮刀、魔穿＝魔法陣、法強＝魔杖、物防＝雙層盾（TankShield）、魔防＝盾中水晶。
 */
// 刀刃只長在外側並填滿（使用者 2026-11-07：左右對稱的線框看起來像鏟子）；握柄穿過刀刃。
const CrossedAxes = createLucideIcon("crossed-axes", [
  ["path", { d: "M3 21 18.5 5.5", key: "handle-a" }],
  [
    "path",
    {
      d: "M15.5 8.5 20.5 13.5C22.8 10.2 22.5 6 20 3.5L18.5 5.5Z",
      fill: "currentColor",
      key: "blade-a",
    },
  ],
  ["path", { d: "M21 21 5.5 5.5", key: "handle-b" }],
  [
    "path",
    { d: "M8.5 8.5 3.5 13.5C1.2 10.2 1.5 6 4 3.5L5.5 5.5Z", fill: "currentColor", key: "blade-b" },
  ],
]);
const Scythe = createLucideIcon("scythe", [
  ["path", { d: "M7 22 15.5 3", key: "shaft" }],
  ["path", { d: "M15.5 3C10.5 1.5 4.5 4 2.5 10 6 6.8 10 6 13.6 7.2", key: "blade" }],
  ["path", { d: "M8 14.5l4.5 2", key: "grip" }],
]);
const MagicCircle = createLucideIcon("magic-circle", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "outer" }],
  ["circle", { cx: "12", cy: "12", r: "4.5", key: "inner" }],
  [
    "path",
    {
      d: "M12 2c.4 6.5 3.5 9.6 10 10-6.5.4-9.6 3.5-10 10-.4-6.5-3.5-9.6-10-10 6.5-.4 9.6-3.5 10-10Z",
      key: "star",
    },
  ],
]);
const MagicStaff = createLucideIcon("magic-staff", [
  ["path", { d: "M3.5 21.5 13.5 11", key: "shaft" }],
  [
    "path",
    { d: "M13.5 11c-1.8-2.6-1.2-6 1.4-7.6 2.6-1.6 6-.6 7 2 .9 2.3-.2 5-2.6 5.9", key: "crook" },
  ],
  ["circle", { cx: "17", cy: "7.6", r: "1.7", key: "orb" }],
  ["path", { d: "M6.5 3v4.4M4.3 5.2h4.4", key: "spark-a" }],
  ["path", { d: "M20 15.5v3M18.5 17h3", key: "spark-b" }],
]);
const CrystalShield = createLucideIcon("crystal-shield", [
  [
    "path",
    {
      d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      key: "outer",
    },
  ],
  ["path", { d: "M12 6.5 16 11.5 12 17.5 8 11.5Z", key: "crystal" }],
  ["path", { d: "M8 11.5h8", key: "facet" }],
]);

/**
 * 裝備頁的 All Items（使用者 2026-11-07：要圓潤，開蓋不好看就蓋起來）：拱形蓋、兩條金屬帶、圓鎖扣。
 * lucide 沒有寶箱圖示；開蓋的版本在 16px 都像便當盒或背包，所以用蓋起來的。
 */
export const TreasureChest = createLucideIcon("treasure-chest", [
  ["path", { d: "M3 12V10.5C3 6 6.6 3 11 3h2c4.4 0 8 3 8 7.5V12", key: "lid" }],
  ["path", { d: "M3 12h6.5M14.5 12H21", key: "rim" }],
  ["path", { d: "M3 12v6a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-6", key: "body" }],
  ["circle", { cx: "12", cy: "12.5", r: "2.5", key: "lock" }],
  ["path", { d: "M7.5 3.8V12M16.5 3.8V12", key: "bands" }],
]);

/** Data Dragon 英雄職業標籤。 */
export const CHAMPION_TAG_ICONS: Record<string, LucideIcon> = {
  Fighter: CrossedAxes,
  Tank: TankShield,
  // 法師＝魔法書（WandSparkles 已用於 AP 裝備）、刺客＝匕首（Crosshair 已用於暴擊／攻擊距離）、射手＝弓箭。
  Mage: SpellBook,
  Assassin: Dagger,
  Marksman: BowArrow,
  Support: HandHeart,
};

/** 裝備屬性分類（item-groups ITEM_CATEGORIES）。 */
export const ITEM_CATEGORY_ICONS: Record<ItemCategoryKey, LucideIcon> = {
  damage: Sword,
  crit: Crosshair,
  attackSpeed: Zap,
  armorPen: Scythe,
  ap: MagicStaff,
  magicPen: MagicCircle,
  haste: FastForward,
  mana: Droplet,
  health: Heart,
  armor: TankShield,
  mr: CrystalShield,
  lifesteal: Syringe,
  movement: Footprints,
  vision: Eye,
};

/** 裝備等級段落標題。 */
export const ITEM_TIER_ICONS: Record<ItemTier, LucideIcon> = {
  starter: Sprout,
  basic: Package,
  epic: Gem,
  legendary: Star,
  boots: Footprints,
  consumable: FlaskConical,
  trinket: Target,
};

/** 圖示＋文字並排；文字是語意本體，圖示只輔助辨識。 */
export function IconText({
  icon: Icon,
  children,
  size = 14,
  className = "",
  iconClassName = "",
}: {
  icon: LucideIcon;
  children: React.ReactNode;
  size?: number;
  className?: string;
  iconClassName?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <Icon size={size} aria-hidden="true" className={`shrink-0 ${iconClassName}`} />
      {children}
    </span>
  );
}
