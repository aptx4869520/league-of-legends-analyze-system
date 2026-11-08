/**
 * 賽事階段圖（使用者 2026-11-06）的純邏輯：瑞士輪的戰績分組、雙敗賽的晉級路徑與版面座標。
 * 資料沒有記錄晉級來源，一律由「同一隊的下一場」與比分推算，推不出來就回傳 null 或不畫線，不猜。
 */
export interface StageMatch {
  id: string;
  stage: string | null;
  scheduledAt: string;
  status: string;
  team1Id: string | null;
  team2Id: string | null;
  team1Score: number | null;
  team2Score: number | null;
}

const byTime = <T extends StageMatch>(a: T, b: T) =>
  a.scheduledAt.localeCompare(b.scheduledAt) || a.id.localeCompare(b.id);

/** 已結束且分出勝負時回傳勝隊 ID。 */
function winnerOf(m: StageMatch): string | null {
  if (m.status !== "completed" || m.team1Score === null || m.team2Score === null) return null;
  if (m.team1Score === m.team2Score) return null;
  return m.team1Score > m.team2Score ? m.team1Id : m.team2Id;
}

/* ---------- 瑞士輪 ---------- */

/** 幾勝晉級、幾敗淘汰（目前世界賽與常見瑞士輪皆為 3）。 */
const SWISS_TARGET = 3;

export type SwissNode<T> =
  | { kind: "pool"; key: string; wins: number; losses: number; matches: T[] }
  | { kind: "advance" | "eliminate"; key: string; wins: number; losses: number; teamIds: string[] };

/**
 * 依戰績把瑞士輪分組：每一欄是一輪，同戰績的比賽一組；達到 3 勝或 3 敗的隊伍在下一欄列為晉級或淘汰。
 * 同一場兩隊戰績不同（不是瑞士輪，或資料有缺）就回傳 null，由呼叫端退回一般版面。
 */
export function buildSwiss<T extends StageMatch>(series: readonly T[]): SwissNode<T>[][] | null {
  const rounds = new Map<number, T[]>();
  for (const s of series) {
    const round = Number(/round (\d+)/i.exec(s.stage ?? "")?.[1]);
    if (!round) return null;
    rounds.set(round, [...(rounds.get(round) ?? []), s]);
  }
  if (rounds.size < 2) return null;

  const record = new Map<string, { wins: number; losses: number }>();
  const of = (id: string) => record.get(id) ?? { wins: 0, losses: 0 };
  const order = (a: SwissNode<T>, b: SwissNode<T>) => {
    const rank = (n: SwissNode<T>) => (n.kind === "advance" ? 0 : n.kind === "pool" ? 1 : 2);
    return rank(a) - rank(b) || b.wins - a.wins || a.losses - b.losses;
  };

  const columns: SwissNode<T>[][] = [];
  let exits: SwissNode<T>[] = [];
  for (const round of [...rounds.keys()].sort((a, b) => a - b)) {
    const pools = new Map<string, Extract<SwissNode<T>, { kind: "pool" }>>();
    for (const m of [...rounds.get(round)!].sort(byTime)) {
      if (!m.team1Id || !m.team2Id) return null;
      const a = of(m.team1Id);
      const b = of(m.team2Id);
      if (a.wins !== b.wins || a.losses !== b.losses) return null;
      const key = `${a.wins}-${a.losses}`;
      const pool = pools.get(key) ?? { kind: "pool", key, ...a, matches: [] };
      pool.matches.push(m);
      pools.set(key, pool);
    }
    columns.push([...exits, ...pools.values()].sort(order));

    // 這一輪的結果：更新戰績，達標的隊伍排進下一欄。
    const nextExits = new Map<string, Extract<SwissNode<T>, { kind: "advance" | "eliminate" }>>();
    for (const m of rounds.get(round)!) {
      const w = winnerOf(m);
      if (!w) continue;
      for (const id of [m.team1Id!, m.team2Id!]) {
        const r = of(id);
        const next = id === w ? { ...r, wins: r.wins + 1 } : { ...r, losses: r.losses + 1 };
        record.set(id, next);
        if (next.wins === SWISS_TARGET || next.losses === SWISS_TARGET) {
          const key = `${next.wins}-${next.losses}`;
          const exit = nextExits.get(key) ?? {
            kind: next.wins === SWISS_TARGET ? ("advance" as const) : ("eliminate" as const),
            key,
            ...next,
            teamIds: [],
          };
          exit.teamIds.push(id);
          nextExits.set(key, exit);
        }
      }
    }
    exits = [...nextExits.values()];
  }
  if (exits.length > 0) columns.push(exits.sort(order));
  return columns;
}

export interface Box<N> {
  node: N;
  x: number;
  y: number;
  height: number;
}

export interface GraphEdge {
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** 勝隊走的線、敗隊走的線；尚未分出勝負或瑞士輪的線為 neutral。 */
  kind: "win" | "lose" | "neutral";
}

export interface GraphLayout<N> {
  boxes: Box<N>[];
  edges: GraphEdge[];
  width: number;
  height: number;
}

/** 依高度把每一欄垂直置中，回傳方框座標。 */
function placeColumns<N>(
  columns: readonly N[][],
  heightOf: (n: N) => number,
  metrics: { width: number; gapX: number; gapY: number },
): { boxes: Box<N>[][]; width: number; height: number } {
  const heights = columns.map(
    (c) => c.reduce((sum, n) => sum + heightOf(n), 0) + Math.max(0, c.length - 1) * metrics.gapY,
  );
  const height = Math.max(0, ...heights);
  const boxes = columns.map((c, i) => {
    let y = (height - heights[i]) / 2;
    return c.map((node) => {
      const box = { node, x: i * (metrics.width + metrics.gapX), y, height: heightOf(node) };
      y += box.height + metrics.gapY;
      return box;
    });
  });
  return {
    boxes,
    height,
    width: columns.length * metrics.width + Math.max(0, columns.length - 1) * metrics.gapX,
  };
}

// 欄距拉大（使用者 2026-11-06）：太窄時轉彎和接線擠在一起，看不出哪組連到哪組。
export const SWISS_METRICS = { width: 122, gapX: 28, gapY: 12, header: 22, row: 30 };

/** 瑞士輪版面：每組連到下一欄的「贏一場」與「輸一場」兩組。 */
export function layoutSwiss<T>(columns: SwissNode<T>[][]): GraphLayout<SwissNode<T>> {
  const m = SWISS_METRICS;
  const placed = placeColumns(
    columns,
    (n) => m.header + (n.kind === "pool" ? n.matches.length : 1) * m.row,
    m,
  );
  const edges: GraphEdge[] = [];
  placed.boxes.forEach((column, i) => {
    const next = placed.boxes[i + 1] ?? [];
    for (const box of column) {
      if (box.node.kind !== "pool") continue;
      const { wins, losses } = box.node;
      for (const target of [`${wins + 1}-${losses}`, `${wins}-${losses + 1}`]) {
        const to = next.find((b) => b.node.key === target);
        if (!to) continue;
        edges.push({
          from: { x: box.x + m.width, y: box.y + box.height / 2 },
          to: { x: to.x, y: to.y + to.height / 2 },
          kind: "neutral",
        });
      }
    }
  });
  return { boxes: placed.boxes.flat(), edges, width: placed.width, height: placed.height };
}

/* ---------- 雙敗（入圍賽等） ---------- */

export const FLOW_CARD_HEIGHT = 76;

/**
 * 由「同一隊的上一場」推算路徑：一場比賽的欄位是兩隊上一場的欄位加一，
 * 所以來源標籤不準時（例如敗者組第二輪也標 Round 1）仍排得正確。
 */
export function layoutFlow<T extends StageMatch>(
  series: readonly T[],
  metrics: { width: number; gapX: number; gapY: number },
): GraphLayout<T> {
  const matches = [...series].sort(byTime);
  const depth = new Map<string, number>();
  const last = new Map<string, T>();
  const links: Array<{ from: T; to: T; kind: GraphEdge["kind"] }> = [];
  for (const m of matches) {
    let d = 0;
    for (const id of [m.team1Id, m.team2Id]) {
      const prev = id ? last.get(id) : undefined;
      if (!id || !prev) continue;
      d = Math.max(d, depth.get(prev.id)! + 1);
      const w = winnerOf(prev);
      links.push({ from: prev, to: m, kind: w === null ? "neutral" : w === id ? "win" : "lose" });
    }
    depth.set(m.id, d);
    for (const id of [m.team1Id, m.team2Id]) if (id) last.set(id, m);
  }

  const columns: T[][] = [];
  for (const m of matches) (columns[depth.get(m.id)!] ??= []).push(m);
  // 依來源的位置排序，減少線交叉。
  const position = new Map<string, number>();
  for (const column of columns) {
    const score = (m: T) => {
      const from = links.filter((l) => l.to.id === m.id).map((l) => position.get(l.from.id) ?? 0);
      return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 0;
    };
    column.sort((a, b) => score(a) - score(b));
    column.forEach((m, i) => position.set(m.id, i));
  }

  const placed = placeColumns(columns, () => FLOW_CARD_HEIGHT, metrics);
  const boxOf = new Map(placed.boxes.flat().map((b) => [b.node.id, b]));
  return {
    boxes: placed.boxes.flat(),
    width: placed.width,
    height: placed.height,
    edges: links.map((l) => {
      const a = boxOf.get(l.from.id)!;
      const b = boxOf.get(l.to.id)!;
      return {
        from: { x: a.x + metrics.width, y: a.y + a.height / 2 },
        to: { x: b.x, y: b.y + b.height / 2 },
        kind: l.kind,
      };
    }),
  };
}

/** 折線路徑：水平出去、在兩欄中間轉彎、水平進來。 */
export function edgePath(e: GraphEdge): string {
  const mid = (e.from.x + e.to.x) / 2;
  return `M${e.from.x} ${e.from.y}H${mid}V${e.to.y}H${e.to.x}`;
}
