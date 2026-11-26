// the hero instrument's world: a b-tree over one heap page, drawn on a dot grid.
// pure data and string rendering, safe on the server. the engine in TreeField moves things around it.
//
// the grid is 48 by 26 cells at a 12 unit pitch. every lit cell is one dot. pages are blocks of
// dots with a meta header column at the left; links are runs of small ref dots ending in a bigger one.
//
//   root        x 19..28, y 1..2       separators 21, 41
//   internal    y 7..8                 separators 11 | 31 | 51
//   leaves      y 12..13, six of them  ten entries each, ids 1..60, column-major
//   heap page   x 4..43, y 18..23      78 slots of 3 dots, 13 a row: 60 live rows, 10 dead, 8 free at the end

export const P = 12;
export const COLS = 48;
export const ROWS = 26;
export const W = COLS * P;
export const H = ROWS * P;

export type Tone = "dot" | "meta" | "ref" | "hot" | "live" | "dead";
export type Kind = "fill" | "small" | "end" | "ring";
export type Pt = readonly [number, number];
export type DotCell = { x: number; y: number; t: Tone; k: Kind };

export const key = (x: number, y: number) => `${x},${y}`;
export const cx = (x: number) => x * P + P / 2;

export function radius(t: Tone, k: Kind) {
  if (k === "small") return P * 0.17;
  if (k === "end") return P * 0.27;
  if (t === "hot") return P * 0.31;
  return P * 0.28;
}

/** seeded per-dot brightness: a block reads like a lit panel, not a flat fill */
export function shade(x: number, y: number) {
  let s = (x * 73856093) ^ (y * 19349663) ^ 0x5bd1e995;
  s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d);
  s ^= s >>> 12;
  return 0.8 + ((s >>> 0) % 1000) / 5000;
}

/* ---------------------------------------------------------------- pages */

export type Page = { id: string; x: number; y: number; w: number; h: number; lv: number };

export const ROOT: Page = { id: "root", x: 19, y: 1, w: 10, h: 2, lv: 0 };
export const INTERNAL: Page[] = [
  { id: "i0", x: 4, y: 7, w: 9, h: 2, lv: 1 },
  { id: "i1", x: 19, y: 7, w: 10, h: 2, lv: 1 },
  { id: "i2", x: 35, y: 7, w: 9, h: 2, lv: 1 },
];
const LEAF_X = [1, 9, 17, 25, 33, 41];
export const LEAVES: Page[] = LEAF_X.map((x, i) => ({ id: `l${i}`, x, y: 12, w: 6, h: 2, lv: 2 }));
export const HEAP: Page = { id: "heap", x: 4, y: 18, w: 40, h: 6, lv: 3 };

export const ROOT_SEPS = [21, 41];
export const INT_SEPS = [11, 31, 51];
export const PER_LEAF = 10;
export const MAX_ID = 60;

/** where each link leaves its page and how it runs to the child */
const ROOT_LINKS: Pt[][] = [
  [[21, 3], [21, 4], [8, 4], [8, 6]],
  [[24, 3], [24, 6]],
  [[27, 3], [27, 4], [39, 4], [39, 6]],
];
const INT_LINKS: Pt[][][] = [
  [[[6, 9], [6, 10], [3, 10], [3, 11]], [[11, 9], [11, 11]]],
  [[[20, 9], [20, 11]], [[27, 9], [27, 11]]],
  [[[36, 9], [36, 11]], [[42, 9], [42, 10], [44, 10], [44, 11]]],
];

/** orthogonal polyline to the list of cells it covers */
export function cells(pts: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    let [x, y] = pts[i];
    const [x1, y1] = pts[i + 1];
    const dx = Math.sign(x1 - x);
    const dy = Math.sign(y1 - y);
    for (;;) {
      if (!out.length || out[out.length - 1][0] !== x || out[out.length - 1][1] !== y) out.push([x, y]);
      if (x === x1 && y === y1) break;
      x += dx;
      y += dy;
    }
  }
  return out;
}

/* ---------------------------------------------------------------- keys */

export const leafOf = (id: number) => Math.floor((id - 1) / PER_LEAF);
/** a leaf's entries run down its columns: two per column, five columns */
export function entryCell(id: number): Pt {
  const leaf = LEAVES[leafOf(id)];
  const e = (id - 1) % PER_LEAF;
  return [leaf.x + 1 + Math.floor(e / 2), leaf.y + (e % 2)];
}

/* ---------------------------------------------------------------- heap slots */

export const PER_ROW = 13;
export const SLOTS = 78;
export const FREE_FROM = 70; // slots 70..77, the end of the last row, are the free space
export const HOME = 12; // where row 42 lives: the end of the top row, right under its tid pointer
export const slotRow = (s: number) => HEAP.y + Math.floor(s / PER_ROW);
export const slotX = (s: number) => HEAP.x + 1 + (s % PER_ROW) * 3;
export const slotCells = (s: number): Pt[] => [0, 1, 2].map((i) => [slotX(s) + i, slotRow(s)] as Pt);
export const slotMid = (s: number): Pt => [slotX(s) + 1, slotRow(s)];

export type Slot = { id: number | null; state: "live" | "dead" | "free" | "redirect" };

/** heap order is insertion order, not key order: mostly in sequence, with some rows moved by old updates */
export function initialSlots(): Slot[] {
  const order: (number | null)[] = [];
  const deadAfter = new Set([3, 7, 12, 19, 26, 33, 40, 48, 52, 55]);
  for (let id = 1; id <= MAX_ID; id++) {
    order.push(id);
    if (deadAfter.has(id)) order.push(null);
  }
  let s = 0x2f6e2b1;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < order.length; i++) {
    if (rnd() < 0.34) {
      const j = Math.min(order.length - 1, Math.max(0, i + Math.round((rnd() - 0.5) * 24)));
      [order[i], order[j]] = [order[j], order[i]];
    }
  }
  // id 42 sits at the end of the top row, right under its leaf's tid pointer
  const at = order.indexOf(42);
  [order[at], order[HOME]] = [order[HOME], order[at]];
  const slots: Slot[] = order.map((id) => ({ id, state: id == null ? "dead" : "live" }));
  while (slots.length < SLOTS) slots.push({ id: null, state: "free" });
  return slots;
}

/* ---------------------------------------------------------------- paths the cursor follows */

export const TID_Y = 16;

/** from a leaf entry down to the heap row that holds it */
export function tidPath(id: number, slot: number): Pt[] {
  const [ex, ey] = entryCell(id);
  const [tx, ty] = slotMid(slot);
  return [[ex, ey], [ex, TID_Y], [tx, TID_Y], [tx, ty]];
}
/** the visible part of a tid pointer: only in the gap between the leaves and the heap */
export const tidDots = (id: number, slot: number): Pt[] => {
  const [ex] = entryCell(id);
  const [tx] = slotMid(slot);
  return cells([[ex, 14], [ex, TID_Y], [tx, TID_Y], [tx, HEAP.y - 1]]);
};

/** t_ctid from one version of a row to the next, drawn under the page. the first hop comes down the right margin */
export function chainDots(from: number, to: number): Pt[] {
  const y = HEAP.y + HEAP.h;
  if (slotRow(from) !== y - 1) {
    const [, fy] = slotMid(from);
    return cells([[slotX(from) + 3, fy], [45, fy], [45, y], [slotMid(to)[0], y]]);
  }
  return cells([[slotMid(from)[0], y], [slotMid(to)[0], y]]).slice(1);
}
/** the cursor's route along a chain hop: out of the old version, along the dots, into the new one */
export function chainRoute(from: number, to: number): Pt[] {
  return [slotMid(from), ...chainDots(from, to), slotMid(to)];
}

export type Descent = { route: Pt[]; pages: Page[]; sweeps: { page: Page; at: Pt; exit: Pt; note: string }[] };

/** root to leaf for one key: which pages, which links, what got compared */
export function descend(id: number): Descent {
  const leaf = leafOf(id);
  const ci = id >= ROOT_SEPS[1] ? 2 : id >= ROOT_SEPS[0] ? 1 : 0;
  const li = leaf % 2;
  const rl = ROOT_LINKS[ci];
  const il = INT_LINKS[ci][li];
  const int = INTERNAL[ci];
  const target = entryCell(id);
  const ord = ["first", "second", "third"][ci];
  const rootNote =
    ci === 0
      ? `root: ${id} < ${ROOT_SEPS[0]}, first child`
      : ci === 1
        ? `root: ${ROOT_SEPS[0]} <= ${id} < ${ROOT_SEPS[1]}, ${ord} child`
        : `root: ${id} >= ${ROOT_SEPS[1]}, ${ord} child`;
  const sep = INT_SEPS[ci];
  const intNote = `internal: ${id} ${li ? ">=" : "<"} ${sep}, ${li ? "right" : "left"} leaf`;
  const leafNote = `leaf: ${id} found, entry ${((id - 1) % PER_LEAF) + 1} of ${PER_LEAF}`;
  const rootIn: Pt = [24, ROOT.y];
  const rootExit: Pt = [rl[0][0], ROOT.y + 1];
  const intIn: Pt = [rl[rl.length - 1][0], int.y];
  const intExit: Pt = [il[0][0], int.y + 1];
  const leafIn: Pt = [il[il.length - 1][0], LEAVES[leaf].y];
  const route: Pt[] = [rootIn, [rootExit[0], ROOT.y], rootExit, ...rl, intIn, [intExit[0], int.y], intExit, ...il, leafIn, target];
  return {
    route,
    pages: [ROOT, int, LEAVES[leaf]],
    sweeps: [
      { page: ROOT, at: rootIn, exit: rootExit, note: rootNote },
      { page: int, at: intIn, exit: intExit, note: intNote },
      { page: LEAVES[leaf], at: leafIn, exit: target, note: leafNote },
    ],
  };
}

/** the cells of a descent that stay lit as the path taken */
export function descentTrail(id: number): Pt[] {
  const leaf = leafOf(id);
  const ci = id >= ROOT_SEPS[1] ? 2 : id >= ROOT_SEPS[0] ? 1 : 0;
  return [...cells(ROOT_LINKS[ci]), ...cells(INT_LINKS[ci][leaf % 2]), [ROOT_LINKS[ci][0][0], ROOT.y + 1], [INT_LINKS[ci][leaf % 2][0][0], INTERNAL[ci].y + 1]];
}

/** leaf to leaf along the sibling link, for range scans */
export function siblingRoute(fromLeaf: number): Pt[] {
  const a = LEAVES[fromLeaf];
  const b = LEAVES[fromLeaf + 1];
  return [[a.x + 5, a.y + 1], [a.x + 6, a.y + 1], [a.x + 7, a.y + 1], [b.x, b.y + 1], [b.x + 1, b.y]];
}

/* ---------------------------------------------------------------- the static structure */

export function structure(): Map<string, DotCell & { lv: number; i: number }> {
  const m = new Map<string, DotCell & { lv: number; i: number }>();
  const put = (x: number, y: number, t: Tone, k: Kind, lv: number, i: number) => m.set(key(x, y), { x, y, t, k, lv, i });
  const block = (p: Page) => {
    for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) put(p.x + i, p.y + j, i === 0 ? "meta" : "dot", "fill", p.lv, i + j);
  };
  const link = (pts: readonly Pt[], lv: number) => {
    const c = cells(pts);
    c.forEach(([x, y], i) => put(x, y, "ref", i === c.length - 1 ? "end" : "small", lv, i));
  };
  block(ROOT);
  INTERNAL.forEach(block);
  LEAVES.forEach(block);
  ROOT_LINKS.forEach((l) => link(l, 1));
  INT_LINKS.flat().forEach((l) => link(l, 2));
  LEAVES.slice(0, -1).forEach((l) => {
    put(l.x + 6, l.y + 1, "ref", "small", 2, 6);
    put(l.x + 7, l.y + 1, "ref", "small", 2, 7);
  });
  for (let y = HEAP.y; y < HEAP.y + HEAP.h; y++) put(HEAP.x, y, "meta", "fill", 3, y - HEAP.y);
  return m;
}

/** slot cells in their current state */
export function slotDots(slots: Slot[]): DotCell[] {
  const out: DotCell[] = [];
  slots.forEach((s, i) => {
    if (s.state === "free") return;
    if (s.state === "redirect") {
      out.push({ x: slotX(i), y: slotRow(i), t: "ref", k: "small" });
      return;
    }
    for (const [x, y] of slotCells(i)) out.push({ x, y, t: s.state === "dead" ? "dead" : "dot", k: s.state === "dead" ? "ring" : "fill" });
  });
  return out;
}

/* ---------------------------------------------------------------- svg strings */

const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

export function dotSvg(c: DotCell, extra = "") {
  const r = radius(c.t, c.k);
  const o = shade(c.x, c.y).toFixed(2);
  return `<circle data-k="${c.x},${c.y}" cx="${cx(c.x)}" cy="${cx(c.y)}" r="${f2(r)}" class="t-${c.t} k-${c.k}" opacity="${o}"${extra}/>`;
}

/** the first frame: structure, the heap, and the last lookup of id 42 drawn as its result */
export function firstFrame(slots: Slot[]) {
  const s = structure();
  const trail = new Set(descentTrail(42).map(([x, y]) => key(x, y)));
  const entry = key(...entryCell(42));
  let base = "";
  for (const c of s.values()) {
    const k = key(c.x, c.y);
    const t = trail.has(k) || k === entry ? "hot" : c.t;
    base += dotSvg({ ...c, t }, ` style="--d:${c.lv * 250 + c.i * 14}ms"`);
  }
  let heap = "";
  slotDots(slots).forEach((c) => {
    const live = c.y === slotRow(HOME) && c.x >= slotX(HOME) && c.t === "dot";
    heap += dotSvg({ ...c, t: live ? "live" : c.t }, ` style="--d:${760 + (c.y - HEAP.y) * 40 + (c.x - HEAP.x) * 5}ms"`);
  });
  let dyn = "";
  const tid = tidDots(42, HOME);
  tid.forEach(([x, y], i) => {
    dyn += dotSvg({ x, y, t: "ref", k: i === tid.length - 1 ? "end" : "small" }, ` style="--d:${1000 + i * 16}ms"`);
  });
  return { base, heap, dyn };
}
