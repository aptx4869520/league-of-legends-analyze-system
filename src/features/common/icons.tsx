/**
 * 介面通用圖示（ADR-019）。
 * 只在這裡 import lucide-react，頁面用語意名稱取用；之後換圖示庫只需改這個檔案。
 * 遊戲專屬圖示（位置、物件）仍在 viz.tsx 自繪。圖示一律 aria-hidden，文字或 sr-only 負責語意。
 */
import {
  Copy,
  Check,
  Link2,
  UserRoundSearch,
  MicVocal,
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
  Minus,
  Plus,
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
  Server,
  UserPlus,
  Users,
  Undo2,
  RotateCcw,
  Eraser,
  ArrowLeftRight,
  ListOrdered,
  Podium,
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
  MapPinned,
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
  ChartBarStacked,
  Columns3,
} from "lucide-react";
import type { ItemCategoryKey, ItemTier } from "@/lib/catalog/item-groups";
import type { DataMode } from "@/lib/domain/data-mode";
import type { NavIconKey } from "@/lib/config/navigation";

export type { LucideIcon };
export {
  Copy,
  Check,
  Link2,
  ChartBarStacked,
  Columns3,
  ArrowDownUp,
  UserRoundSearch,
  MicVocal,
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
  MapPinned,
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
  Podium,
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
  Minus,
  Plus,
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
  Server,
  UserPlus,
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
/**
 * 全部賽事（使用者 2026-11-28 選 C1 並要求調整比例，取代地球圖示）：中間一座大獎盃、兩側各一座小獎盃，
 * 像頒獎台；三座的杯身與底座同一套比例，杯身圓、腳短、中間那座的把手從下往上斜（使用者：細長腳加水平把手看起來像高腳杯），中間高兩側低像頒獎台；中間那座杯身有四角星亮光（先試十字、看起來像醫療符號）（使用者要有星星或亮光），和旁邊 Main／Cups／Show 獎盃分組同份量。
 */
export const TrophyAll = createLucideIcon("trophy-all", [
  ["path", { d: "M7.5 3h9v4.5a4.5 4.5 0 0 1-9 0z", key: "center-cup" }],
  ["path", { d: "M7.5 8.5 5.3 4.5M16.5 8.5l2.2-4", key: "center-handles" }],
  [
    "path",
    {
      d: "M12 4.6c.4 1.6.8 2 2.4 2.4-1.6.4-2 .8-2.4 2.4-.4-1.6-.8-2-2.4-2.4 1.6-.4 2-.8 2.4-2.4z",
      key: "center-glint",
    },
  ],
  ["path", { d: "M12 12v3.5M9.5 15.5h5", key: "center-base" }],
  ["path", { d: "M1.5 12h5.5v2.5a2.75 2.75 0 0 1-5.5 0z", key: "left-cup" }],
  ["path", { d: "M4.25 17.25v3.25M2.5 20.5h3.5", key: "left-base" }],
  ["path", { d: "M17 12h5.5v2.5a2.75 2.75 0 0 1-5.5 0z", key: "right-cup" }],
  ["path", { d: "M19.75 17.25v3.25M18 20.5h3.5", key: "right-base" }],
]);

/** 職業選手單排（排行頁 Pro SoloQ 分頁，使用者 2026-11-28 選 D 並去掉底線）：仿遊戲內段位徽的翅膀。 */
export const RankWings = createLucideIcon("rank-wings", [
  ["path", { d: "M12 3l4.5 5L12 20.5 7.5 8z", key: "gem" }],
  [
    "path",
    {
      d: "M7.5 8C4.5 8 2.6 6 2 3.5c-.4 5 2.2 9.2 7 10.6M16.5 8c3 0 4.9-2 5.5-4.5.4 5-2.2 9.2-7 10.6",
      key: "wings",
    },
  ],
]);

/** 教練（全站，使用者 2026-11-28 選 C）：電競 BP 時戴耳機指揮的耳機麥克風。 */
export const CoachHeadset = createLucideIcon("coach-headset", [
  ["path", { d: "M4 14v-2a8 8 0 0 1 16 0v2", key: "band" }],
  ["rect", { x: "3", y: "13", width: "4", height: "6", rx: "1.5", key: "left" }],
  ["rect", { x: "17", y: "13", width: "4", height: "6", rx: "1.5", key: "right" }],
  ["path", { d: "M19 19c0 1.5-2 2-5 2", key: "mic" }],
]);

/**
 * 排行頁 Coach Rating 分頁（使用者 2026-11-28 從六種草稿選 F）：耳機縮小靠左下，右上角放一顆實心星，
 * 星星不和耳機重疊。只用在這個分頁，其他地方的教練仍用 CoachHeadset。
 */
export const CoachHeadsetStar = createLucideIcon("coach-headset-star", [
  ["path", { d: "M4 15.5v-2a7 7 0 0 1 14 0v2", key: "band" }],
  ["rect", { x: "3", y: "14.5", width: "3.5", height: "5.5", rx: "1.3", key: "left" }],
  ["rect", { x: "14.5", y: "14.5", width: "3.5", height: "5.5", rx: "1.3", key: "right" }],
  ["path", { d: "M16.25 20c0 1.3-1.8 2-4.5 2", key: "mic" }],
  [
    "path",
    {
      d: "M19.5 1.5l.73 1.99 2.12.08-1.66 1.32.57 2.04-1.76-1.18-1.76 1.18.57-2.04-1.66-1.32 2.12-.08z",
      key: "star",
      fill: "currentColor",
      strokeWidth: 1,
    },
  ],
]);

/**
 * 和路線圖示排在一起時用的教練圖示（轉會卡、Rating 表頭、各路前五等）：兩個耳罩填滿路線圖示的暗黃，
 * 其餘跟著外層的灰（使用者 2026-11-28 選 B；單獨出現時用單色的 CoachHeadset）。
 */
export const CoachHeadsetRole = createLucideIcon("coach-headset-role", [
  ["path", { d: "M4 14v-2a8 8 0 0 1 16 0v2", key: "band" }],
  [
    "rect",
    {
      x: "3",
      y: "13",
      width: "4",
      height: "6",
      rx: "1.5",
      key: "left",
      className: "fill-warn stroke-warn",
    },
  ],
  [
    "rect",
    {
      x: "17",
      y: "13",
      width: "4",
      height: "6",
      rx: "1.5",
      key: "right",
      className: "fill-warn stroke-warn",
    },
  ],
  ["path", { d: "M19 19c0 1.5-2 2-5 2", key: "mic" }],
]);

/** 排行頁 Team／Player Rankings 成對圖示（使用者 2026-11-28 選 A，再改成 lucide Medal 的寬緞帶）：同一條緞帶，墜子是雙層盾牌（隊伍）或圓牌人像（選手）。 */
const MEDAL_RIBBON: Parameters<typeof createLucideIcon>[1] = [
  [
    "path",
    {
      d: "M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15",
      key: "ribbon",
    },
  ],
  ["path", { d: "M11 12 5.12 2.2M13 12l5.88-9.8M8 7h8", key: "ribbon-lines" }],
];

export const MedalTeam = createLucideIcon("medal-team", [
  ...MEDAL_RIBBON,
  [
    "path",
    {
      d: "M17.2 17c0 3-2.2 4.4-4.7 5.3a1.4 1.4 0 0 1-1 0C9 21.4 6.8 20 6.8 17v-3.8c1.9 0 3.6-.6 5.2-1.7 1.6 1.1 3.3 1.7 5.2 1.7z",
      key: "shield",
    },
  ],
  [
    "path",
    {
      d: "M14.3 17.3c0 1.5-1.1 2.3-2.3 2.8-1.2-.5-2.3-1.3-2.3-2.8v-1.9c.8 0 1.6-.3 2.3-.8.7.5 1.5.8 2.3.8z",
      key: "shield-inner",
    },
  ],
]);

export const MedalPlayer = createLucideIcon("medal-player", [
  ...MEDAL_RIBBON,
  ["circle", { cx: "12", cy: "17", r: "5", key: "disc" }],
  ["circle", { cx: "12", cy: "15.8", r: "1.4", key: "head" }],
  ["path", { d: "M9.8 19.6a2.4 2.4 0 0 1 4.4 0", key: "body" }],
]);

/** 戰隊評分（排行頁 Team Rating 分頁）：隊徽盾牌裡放評分長條（使用者 2026-11-28 從六種草稿選 A）。 */
export const ShieldScore = createLucideIcon("shield-score", [
  [
    "path",
    {
      d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      key: "shield",
    },
  ],
  ["path", { d: "M9 15v-2M12 15v-5M15 15v-3", key: "bars" }],
]);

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

/**
 * 首頁賽事分組圖示（使用者 2026-11-25：Main 最華麗、Cups 樸素、Show 像造型獎牌，參考實際獎盃）。
 * - Main：仿 Worlds 召喚師盃，翼狀外翻杯口、中間藍寶石（固定藍色）、杯柄圓珠、梯形底座。
 * - Cups：傳統盃賽的雙耳小杯（KeSPA Cup 等沒有公開的獎盃造型，用通用款）。
 * - Show：表演賽沒有獎盃，以 All-Star 的星形為主題，星星立在短柄與底座上。
 * 24 格線條，和 lucide 一致；顏色由使用處決定（平時灰色，選中才亮）。
 */
export const TrophyMain = createLucideIcon("trophy-main", [
  [
    "path",
    {
      d: "M2.5 4.2 7 5.4 9 3.2l3 2.3 3-2.3 2 2.2 4.5-1.2-3.2 5.3Q15.6 12 12 12T5.7 9.5Z",
      key: "bowl",
    },
  ],
  ["path", { d: "M12 12v2.4", key: "stem" }],
  ["circle", { cx: "12", cy: "15.6", r: "1.2", key: "orb" }],
  ["path", { d: "M9 21h6l-1-3.4h-4Z", key: "base" }],
  ["path", { d: "M12 6.6l1.3 1.6-1.3 1.6-1.3-1.6Z", fill: "#4a9ae0", stroke: "none", key: "gem" }],
]);

export const TrophyCup = createLucideIcon("trophy-cup", [
  ["path", { d: "M8 4.5h8v4.2a4 4 0 0 1-8 0Z", key: "bowl" }],
  ["path", { d: "M8 6H6.3a1.8 1.8 0 0 0 1.9 3M16 6h1.7a1.8 1.8 0 0 1-1.9 3", key: "handles" }],
  ["path", { d: "M12 12.7v3.8", key: "stem" }],
  ["path", { d: "M9 20.5h6l-.6-4H9.6Z", key: "base" }],
]);

export const TrophyStar = createLucideIcon("trophy-star", [
  [
    "path",
    {
      d: "M12 2.5l1.9 3.8 4.2.6-3.05 3 .72 4.2L12 12.1l-3.77 2 .72-4.2-3.05-3 4.2-.6Z",
      key: "star",
    },
  ],
  ["path", { d: "M12 13.6v3.2", key: "stem" }],
  ["path", { d: "M8.5 21h7l-.9-4.2H9.4Z", key: "base" }],
]);

/**
 * 通用賽事圖示（使用者 2026-11-25 選 G1）：左右兩枝桂冠托著一顆星，和 Main／Cups／Show 三個獎盃輪廓不同，
 * 用在 Events 標題與找不到 Logo 的賽事（CompetitionMark 的替代圖示）。
 */
export const EventLaurel = createLucideIcon("event-laurel", [
  ["path", { d: "M8 20c-3-2-4.5-5.5-4-10M16 20c3-2 4.5-5.5 4-10", key: "branches" }],
  [
    "path",
    {
      d: "M5.2 15.5l-2-.8M4.3 12.2l-2-.3M4.4 8.8l-1.8.2M18.8 15.5l2-.8M19.7 12.2l2-.3M19.6 8.8l1.8.2",
      key: "leaves",
    },
  ],
  [
    "path",
    { d: "M12 6.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4Z", key: "star" },
  ],
]);

/**
 * 全球排名（GPR Global）標籤圖示（使用者 2026-11-25 選 H6）：簡化的召喚師盃（翼狀杯口、杯柄、梯形底座，
 * 比首頁 Main 的 TrophyMain 少了杯柄圓珠）＋中間一顆藍寶石。
 */
export const GlobalCup = createLucideIcon("global-cup", [
  ["path", { d: "M3 5l4.5 1L12 3.5 16.5 6 21 5l-3 5.2Q15.8 13 12 13T6 10.2Z", key: "bowl" }],
  ["path", { d: "M12 13v4M8.5 21h7l-1.2-4h-4.6Z", key: "base" }],
  ["path", { d: "M12 5.8l1.6 2-1.6 2-1.6-2Z", fill: "#4a9ae0", stroke: "none", key: "gem" }],
]);

/**
 * 各賽事的獎盃輪廓（使用者 2026-11-26：榮譽獎盃改成該賽事獎盃的樣子，採用草稿）：抓特徵的簡化輪廓，
 * 不是照實物描繪；16px 時主要靠外形區分。Worlds 沿用 TrophyMain（召喚師盃），其他賽事用通用 Trophy。
 */
export const TrophyMsi = createLucideIcon("trophy-msi", [
  // MSI（使用者 2026-11-26 附實物照）：頂端圓球、爪托、往下變寬的扭轉柱、雙層底座。
  ["circle", { cx: "12", cy: "4.5", r: "2.5", key: "orb" }],
  ["path", { d: "M9.9 6.4 11 8.5M14.1 6.4 13 8.5", key: "claws" }],
  ["path", { d: "M11 8.5h2l1.5 7.5h-5Z", key: "pillar" }],
  ["path", { d: "M11.4 10.5l2 3.5", key: "twist" }],
  ["path", { d: "M8.5 16h7l.8 2.5H7.7ZM7.7 18.5 7 21h10l-.7-2.5", key: "base" }],
]);

export const TrophyFirstStand = createLucideIcon("trophy-first-stand", [
  ["path", { d: "M12 3l6 2.5v4.5c0 3-2.6 5-6 6.2C8.6 15 6 13 6 10V5.5Z", key: "shield" }],
  ["path", { d: "M12 7.5l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3Z", key: "star" }],
  ["path", { d: "M12 16.2V18M9 21h6l-.8-3H9.8Z", key: "base" }],
]);

export const TrophyEwc = createLucideIcon("trophy-ewc", [
  // EWC（使用者 2026-11-26 附實物照）：大圓環中間一個三角，立在梯形底座上。
  ["circle", { cx: "12", cy: "8.5", r: "6", key: "ring" }],
  ["path", { d: "M12 6l2.4 4.2H9.6Z", key: "emblem" }],
  ["path", { d: "M9.5 14.5h5L17 21H7Z", key: "base" }],
]);

export const TrophyLck = createLucideIcon("trophy-lck", [
  // LCK（使用者 2026-11-26 附實物照）：鋸齒杯口的寬杯身、扭轉收細的腰、圓底座。
  ["path", { d: "M5 3l2 1 2-1 2 1 2-1 2 1 2-1 2 1", key: "rim" }],
  ["path", { d: "M5 3C5 9 11 10 11 14v3M19 4c0 5.5-6 6-6 10v3", key: "body" }],
  ["path", { d: "M9.2 6.5c1.6 2.8 2.8 5 2.8 8", key: "twist" }],
  ["path", { d: "M7 21h10l-1-4H8Z", key: "base" }],
]);

export const TrophyLpl = createLucideIcon("trophy-lpl", [
  ["path", { d: "M8 4h8v5a4 4 0 0 1-8 0Z", key: "bowl" }],
  ["path", { d: "M8 5.5C5 5.5 4.5 9 7 10.5M16 5.5c3 0 3.5 3.5 1 5", key: "handles" }],
  ["path", { d: "M10 2.5h4", key: "lid" }],
  ["path", { d: "M12 13v3.5M8.5 21h7l-.8-4.5H9.3Z", key: "base" }],
]);

export const TrophyPillar = createLucideIcon("trophy-pillar", [
  ["path", { d: "M9.5 2.5h5l1 11h-7Z", key: "pillar" }],
  ["path", { d: "M9 7.5h6", key: "band" }],
  ["path", { d: "M12 13.5v3M8.5 21h7l-.8-4.5H9.3Z", key: "base" }],
]);
