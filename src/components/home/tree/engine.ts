// the tree field's clock and hands. a run is a list of timed acts; the engine advances its own
// clock on requestAnimationFrame (clamped, so a paused tab or an offscreen field just stops),
// draws cursors and flares into the fx layer, and changes dots in place. any run can be cut
// short: finish() plays every remaining act to its end state at once, so the page stays consistent.

import {
  type Kind,
  type Pt,
  type Slot,
  type Tone,
  FREE_FROM,
  HOME,
  HEAP,
  P,
  SLOTS,
  chainDots,
  chainRoute,
  cx,
  descend,
  descentTrail,
  entryCell,
  initialSlots,
  key,
  LEAVES,
  leafOf,
  radius,
  shade,
  siblingRoute,
  slotCells,
  slotMid,
  slotRow,
  slotX,
  structure,
  tidDots,
  tidPath,
  type Page,
} from "./model";

const NS = "http://www.w3.org/2000/svg";
export const LEVEL = 340; // ms a level, root to leaf

export type Counter = { n: number; label: string; tone: "hot" | "live" | "dead" | "meta" | "ink" };
export type Readout = { plan: string; counters: Counter[] };
export type QueryName = "lookup" | "range" | "update" | "vacuum" | "reset";

export const SQL: Record<QueryName, string> = {
  lookup: "select * from t where id = 42;",
  range: "select * from t where id between 40 and 60;",
  update: "update t set n = n + 1 where id = 42;",
  vacuum: "vacuum t;",
  reset: "-- back to the start",
};

export const DEFAULT_READOUT: Readout = {
  plan: "index scan",
  counters: [
    { n: 4, label: "pages read", tone: "hot" },
    { n: 1, label: "row back", tone: "live" },
  ],
};
export const DEFAULT_NOTE = "heap: tid (0,13), the row comes back";

type Act = { at: number; dur: number; tick?: (p: number) => void; fire?: () => void; started?: boolean; done?: boolean };

type Flare = { x: number; y: number; h: number; tone: Tone; decay: number };

export type Hooks = {
  readout: (r: Readout) => void;
  note: (s: string) => void;
  prompt: (s: string) => void;
  announce: (s: string) => void;
  busy: (b: boolean) => void;
};

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (p: number) => {
  const e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
  return e * 0.6 + p * 0.4;
};
const tidOf = (slot: number) => `(0,${slot + 1})`;

/** polyline vertices to every cell on the way (orthogonal or diagonal steps) */
function expand(pts: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    let [x, y] = pts[i];
    if (!i) {
      out.push([x, y]);
      continue;
    }
    const [x1, y1] = pts[i];
    [x, y] = out[out.length - 1];
    while (x !== x1 || y !== y1) {
      x += Math.sign(x1 - x);
      y += Math.sign(y1 - y);
      out.push([x, y]);
    }
  }
  return out;
}

export class Engine {
  private svg: SVGSVGElement;
  private base: SVGGElement;
  private slotsG: SVGGElement;
  private dyn: SVGGElement;
  private fx: SVGGElement;
  private hooks: Hooks;
  private reduced: boolean;

  private baseEls = new Map<string, SVGCircleElement>();
  private slotEls = new Map<string, SVGCircleElement>();
  private struct = structure();

  slots: Slot[] = initialSlots();
  chain: number[] = [HOME]; // the versions of row 42, oldest first. the index points at chain[0]
  private trail = new Set<string>();
  private hotEntries = new Set<string>();
  private liveSlots = new Set<number>();
  private tidShown: { id: number; slot: number } | null = { id: 42, slot: HOME };

  private acts: Act[] = [];
  private t = 0;
  private raf = 0;
  private last = 0;
  private visible = true;
  private flares = new Map<string, Flare>();
  private cursors = new Set<{ x: number; y: number; tone: Tone; big: boolean }>();
  private pool: SVGCircleElement[] = [];
  private readout: Readout = DEFAULT_READOUT;

  constructor(svg: SVGSVGElement, hooks: Hooks, reduced: boolean) {
    this.svg = svg;
    this.hooks = hooks;
    this.reduced = reduced;
    this.base = svg.querySelector("g[data-layer=base]")!;
    this.slotsG = svg.querySelector("g[data-layer=slots]")!;
    this.dyn = svg.querySelector("g[data-layer=dyn]")!;
    this.fx = svg.querySelector("g[data-layer=fx]")!;
    this.base.querySelectorAll<SVGCircleElement>("circle[data-k]").forEach((c) => this.baseEls.set(c.dataset.k!, c));
    this.slotsG.querySelectorAll<SVGCircleElement>("circle[data-k]").forEach((c) => this.slotEls.set(c.dataset.k!, c));
    // the first frame shows the last lookup of 42 as its result
    descentTrail(42).forEach(([x, y]) => this.trail.add(key(x, y)));
    this.hotEntries.add(key(...entryCell(42)));
    this.liveSlots.add(HOME);
  }

  setReduced(r: boolean) {
    this.reduced = r;
  }
  setVisible(v: boolean) {
    this.visible = v;
    if (v) this.kick();
    else this.stopLoop();
  }
  get running() {
    return this.acts.some((a) => !a.done);
  }

  destroy() {
    this.stopLoop();
  }

  /* ------------------------------------------------------------ the loop */

  private kick() {
    if (this.raf || !this.visible) return;
    if (!this.running && !this.flares.size && !this.cursors.size) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }
  private stopLoop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  private frame = (ts: number) => {
    this.raf = 0;
    const dt = this.last ? Math.min(50, ts - this.last) : 16;
    this.last = ts;
    this.t += dt;
    this.step(dt);
    if (this.running || this.flares.size || this.cursors.size) this.raf = requestAnimationFrame(this.frame);
    else this.end();
  };

  private step(dt: number) {
    this.cursors.clear();
    for (const a of this.acts) {
      if (a.done || this.t < a.at) continue;
      if (!a.started) {
        a.started = true;
        a.fire?.();
      }
      const p = a.dur ? clamp((this.t - a.at) / a.dur) : 1;
      a.tick?.(p);
      if (p >= 1) a.done = true;
    }
    for (const [k, f] of this.flares) {
      f.h -= dt / f.decay;
      if (f.h <= 0) this.flares.delete(k);
    }
    this.draw();
  }

  private ended = true;
  private summary = "";
  private end() {
    this.cursors.clear();
    this.flares.clear();
    this.draw();
    if (!this.ended) {
      this.ended = true;
      this.hooks.busy(false);
      if (this.summary) this.hooks.announce(this.summary);
    }
  }

  /** play everything left in the current run to its end state, now */
  finish() {
    for (const a of this.acts) {
      if (a.done) continue;
      if (!a.started) {
        a.started = true;
        a.fire?.();
      }
      a.tick?.(1);
      a.done = true;
    }
    this.acts = [];
    this.stopLoop();
    this.end();
  }

  /* ------------------------------------------------------------ fx layer */

  private draw() {
    let i = 0;
    const use = () => {
      let c = this.pool[i];
      if (!c) {
        c = document.createElementNS(NS, "circle");
        this.fx.appendChild(c);
        this.pool.push(c);
      }
      c.style.display = "";
      i++;
      return c;
    };
    for (const f of this.flares.values()) {
      const c = use();
      const h = clamp(f.h);
      c.setAttribute("cx", String(cx(f.x)));
      c.setAttribute("cy", String(cx(f.y)));
      c.setAttribute("r", (P * (0.16 + 0.17 * h)).toFixed(2));
      c.setAttribute("class", `t-${f.tone}`);
      c.setAttribute("opacity", (h * 0.92).toFixed(3));
    }
    for (const k of this.cursors) {
      const halo = use();
      halo.setAttribute("cx", k.x.toFixed(2));
      halo.setAttribute("cy", k.y.toFixed(2));
      halo.setAttribute("r", String(P * (k.big ? 0.95 : 0.6)));
      halo.setAttribute("class", `t-${k.tone} halo`);
      halo.setAttribute("opacity", "0.16");
      const c = use();
      c.setAttribute("cx", k.x.toFixed(2));
      c.setAttribute("cy", k.y.toFixed(2));
      c.setAttribute("r", String(P * (k.big ? 0.4 : 0.26)));
      c.setAttribute("class", `t-${k.tone}`);
      c.setAttribute("opacity", "1");
    }
    for (let j = i; j < this.pool.length; j++) this.pool[j].style.display = "none";
  }

  private flare(x: number, y: number, tone: Tone = "hot", h = 1, decay = 420) {
    if (this.reduced) return;
    const k = key(x, y);
    const f = this.flares.get(k);
    if (f && f.h > h) return;
    this.flares.set(k, { x, y, h, tone, decay });
  }

  /** light a page from where the cursor came in: a ripple of reads across its dots */
  private ripple(page: Page, from: Pt, at: number, tone: Tone = "hot") {
    if (this.reduced) return;
    const ds: { x: number; y: number; d: number }[] = [];
    for (let j = 0; j < page.h; j++) for (let i = 0; i < page.w; i++) {
      const x = page.x + i;
      const y = page.y + j;
      ds.push({ x, y, d: Math.abs(x - from[0]) + Math.abs(y - from[1]) * 1.5 });
    }
    const max = Math.max(...ds.map((d) => d.d)) || 1;
    const span = Math.min(LEVEL * 0.55, 18 * max);
    this.add({
      at,
      dur: span,
      tick: (p) => {
        for (const d of ds) if (d.d / max <= p) this.flare(d.x, d.y, tone, 0.5, 300);
      },
    });
  }

  /* ------------------------------------------------------------ dots in place */

  private baseTone(x: number, y: number): { t: Tone; k: Kind } | null {
    const s = this.struct.get(key(x, y));
    if (!s) return null;
    const k = key(x, y);
    if (this.hotEntries.has(k) || this.trail.has(k)) return { t: "hot", k: s.k };
    return { t: s.t, k: s.k };
  }
  private paintBase(x: number, y: number) {
    const el = this.baseEls.get(key(x, y));
    const b = this.baseTone(x, y);
    if (!el || !b) return;
    el.setAttribute("class", `t-${b.t} k-${b.k}`);
    el.setAttribute("r", radius(b.t, b.k).toFixed(2));
  }

  private paintSlot(s: number) {
    const st = this.slots[s];
    const cellsOf = slotCells(s);
    const want = new Map<string, { t: Tone; k: Kind }>();
    if (st.state === "live") cellsOf.forEach(([x, y]) => want.set(key(x, y), { t: this.liveSlots.has(s) ? "live" : "dot", k: "fill" }));
    if (st.state === "dead") cellsOf.forEach(([x, y]) => want.set(key(x, y), { t: "dead", k: "ring" }));
    if (st.state === "redirect") want.set(key(slotX(s), slotRow(s)), { t: "ref", k: "small" });
    for (const [x, y] of cellsOf) {
      const k = key(x, y);
      const w = want.get(k);
      let el = this.slotEls.get(k);
      if (!w) {
        if (el) {
          const gone = el;
          this.slotEls.delete(k);
          gone.setAttribute("class", `${gone.getAttribute("class")} gone`);
          setTimeout(() => gone.remove(), this.reduced ? 0 : 520);
        }
        continue;
      }
      if (!el) {
        el = document.createElementNS(NS, "circle");
        el.dataset.k = k;
        el.setAttribute("cx", String(cx(x)));
        el.setAttribute("cy", String(cx(y)));
        el.setAttribute("opacity", shade(x, y).toFixed(2));
        this.slotsG.appendChild(el);
        this.slotEls.set(k, el);
      }
      el.setAttribute("class", `t-${w.t} k-${w.k}`);
      el.setAttribute("r", radius(w.t, w.k).toFixed(2));
    }
  }

  private paintDyn() {
    let s = "";
    const dot = (x: number, y: number, t: Tone, k: Kind) =>
      `<circle data-k="${x},${y}" cx="${cx(x)}" cy="${cx(y)}" r="${radius(t, k).toFixed(2)}" class="t-${t} k-${k}" opacity="${shade(x, y).toFixed(2)}"/>`;
    if (this.tidShown) {
      const d = tidDots(this.tidShown.id, this.tidShown.slot);
      d.forEach(([x, y], i) => (s += dot(x, y, "ref", i === d.length - 1 ? "end" : "small")));
    }
    for (let i = 0; i < this.chain.length - 1; i++) {
      const d = chainDots(this.chain[i], this.chain[i + 1]);
      d.forEach(([x, y], j) => (s += dot(x, y, "ref", j === d.length - 1 ? "end" : "small")));
    }
    this.dyn.innerHTML = s;
  }

  /** forget the last query's result: path, hot entries, tinted rows, its tid pointer */
  private clearResult() {
    const old = [...this.trail, ...this.hotEntries];
    this.trail.clear();
    this.hotEntries.clear();
    old.forEach((k) => {
      const [x, y] = k.split(",").map(Number);
      this.paintBase(x, y);
    });
    const live = [...this.liveSlots];
    this.liveSlots.clear();
    live.forEach((s) => this.paintSlot(s));
    this.tidShown = null;
    this.paintDyn();
  }

  /* ------------------------------------------------------------ building runs */

  private add(a: Omit<Act, "started" | "done">) {
    this.acts.push(a as Act);
  }
  private at(t: number, fire: () => void) {
    this.add({ at: t, dur: 0, fire });
  }

  /** a cursor along a cell path. onCell fires as it reaches each cell (or all at the end, under reduced motion) */
  private move(path: readonly Pt[], at: number, dur: number, o: { tone?: Tone; big?: boolean; trail?: boolean; onCell?: (c: Pt, i: number) => void; onEnd?: () => void } = {}) {
    const tone = o.tone ?? "hot";
    path = expand(path);
    const seg: number[] = [0];
    for (let i = 1; i < path.length; i++) seg.push(seg[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const total = seg[seg.length - 1] || 1;
    let reached = -1;
    const cursor = { x: cx(path[0][0]), y: cx(path[0][1]), tone, big: o.big ?? true };
    this.add({
      at,
      dur,
      tick: (p) => {
        const e = this.reduced ? (p >= 1 ? 1 : 0) : ease(p);
        const d = e * total;
        let i = 0;
        while (i < seg.length - 1 && seg[i + 1] <= d) i++;
        for (let j = reached + 1; j <= i; j++) {
          const c = path[j];
          if (o.trail !== false) this.flare(c[0], c[1], tone, 1, tone === "hot" ? 520 : 420);
          o.onCell?.(c, j);
        }
        reached = Math.max(reached, i);
        if (p >= 1) {
          for (let j = reached + 1; j < path.length; j++) o.onCell?.(path[j], j);
          reached = path.length - 1;
          o.onEnd?.();
          return;
        }
        if (this.reduced) return;
        const a = path[i];
        const b = path[Math.min(i + 1, path.length - 1)];
        const f = seg[i + 1] != null && seg[i + 1] > seg[i] ? (d - seg[i]) / (seg[i + 1] - seg[i]) : 0;
        cursor.x = cx(a[0] + (b[0] - a[0]) * f);
        cursor.y = cx(a[1] + (b[1] - a[1]) * f);
        this.cursors.add(cursor);
      },
    });
  }

  private begin(q: QueryName) {
    this.finish();
    this.acts = [];
    this.t = 0;
    this.ended = false;
    this.summary = "";
    this.hooks.busy(true);
    const sql = SQL[q];
    if (this.reduced) this.hooks.prompt(sql);
    else this.add({ at: 0, dur: sql.length * 11, tick: (p) => this.hooks.prompt(sql.slice(0, Math.ceil(sql.length * p))) });
  }

  private setReadout(r: Readout) {
    this.readout = r;
    this.hooks.readout(r);
  }
  private bump(i: number, by = 1) {
    const counters = this.readout.counters.map((c, j) => (j === i ? { ...c, n: c.n + by } : c));
    this.setReadout({ ...this.readout, counters });
  }

  /** root to leaf entry for id. returns when the cursor is on the entry */
  private descent(id: number, t0: number, counter = 0): number {
    const d = descend(id);
    const trail = new Set(descentTrail(id).map(([x, y]) => key(x, y)));
    const route = d.route;
    // split the route at each page's entry point, one level per LEVEL ms
    const idx = d.sweeps.map((s) => route.findIndex((p) => p[0] === s.at[0] && p[1] === s.at[1]));
    const legs: Pt[][] = [route.slice(idx[0], idx[1] + 1), route.slice(idx[1], idx[2] + 1), route.slice(idx[2])];
    const durs = [LEVEL, LEVEL, LEVEL * 0.55];
    let t = t0;
    legs.forEach((leg, i) => {
      const sw = d.sweeps[i];
      this.at(t, () => {
        this.hooks.note(sw.note);
        this.bump(counter);
      });
      this.ripple(sw.page, sw.at, t);
      this.move(leg, t, durs[i], {
        onCell: ([x, y]) => {
          const k = key(x, y);
          if (trail.has(k)) {
            this.trail.add(k);
            this.paintBase(x, y);
          }
        },
      });
      t += durs[i];
    });
    this.at(t, () => {
      const [x, y] = entryCell(id);
      this.hotEntries.add(key(x, y));
      this.paintBase(x, y);
      this.flare(x, y, "hot", 1, 700);
    });
    return t;
  }

  /** from a leaf entry to its row, through the version chain for 42. returns arrival time */
  private fetch(id: number, t0: number, o: { spark?: boolean; keepTid?: boolean; onRow: (slot: number) => void }): number {
    const home = id === 42 ? this.chain[0] : this.slots.findIndex((s) => s.id === id);
    if (home < 0) return t0;
    const path = tidPath(id, home);
    const full: Pt[] = [];
    for (let i = 0; i < path.length - 1; i++) {
      const seg = [path[i], path[i + 1]];
      const [x0, y0] = seg[0];
      const [x1, y1] = seg[1];
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let s = i ? 1 : 0; s <= n; s++) full.push([x0 + Math.sign(x1 - x0) * s, y0 + Math.sign(y1 - y0) * s]);
    }
    const dur = o.spark ? LEVEL * 0.95 : LEVEL * 0.8;
    const tidKeys = o.keepTid ? new Set(tidDots(id, home).map(([x, y]) => key(x, y))) : null;
    let drawn = 0;
    this.move(full, t0, dur, {
      tone: o.spark ? "ref" : "hot",
      big: !o.spark,
      onCell: ([x, y]) => {
        if (tidKeys?.has(key(x, y))) {
          drawn++;
          if (drawn === tidKeys.size) {
            this.tidShown = { id, slot: home };
            this.paintDyn();
          }
        }
      },
    });
    let t = t0 + dur;
    let at = home;
    if (id === 42) {
      for (let i = 0; i < this.chain.length - 1; i++) {
        const from = this.chain[i];
        const to = this.chain[i + 1];
        const hop = chainRoute(from, to);
        const d = LEVEL * (o.spark ? 0.6 : 0.7);
        this.at(t, () => this.flare(...slotMid(from), this.slots[from].state === "redirect" ? "ref" : "dead", 1, 500));
        this.move(hop, t, d, { tone: o.spark ? "ref" : "hot", big: !o.spark });
        t += d;
        at = to;
      }
    }
    const final = at;
    this.at(t, () => o.onRow(final));
    return t;
  }

  /** how the heap got from the index's tid to the visible version of 42 */
  private chainNote(to: number) {
    const [root, ...rest] = this.chain;
    if (!rest.length) return `tid ${tidOf(root)}`;
    const links = (n: number) => `${n} t_ctid ${n > 1 ? "links" : "link"}`;
    if (this.slots[root].state === "redirect") {
      const more = rest.length - 1;
      return `tid ${tidOf(root)} redirects to ${tidOf(rest[0])}${more ? `, then ${links(more)} to ${tidOf(to)}` : ""}`;
    }
    return `tid ${tidOf(root)} is an old version, ${links(rest.length)} to ${tidOf(to)}`;
  }

  private lightRow(slot: number) {
    this.liveSlots.add(slot);
    this.paintSlot(slot);
    slotCells(slot).forEach(([x, y]) => this.flare(x, y, "live", 1, 650));
  }

  /* ------------------------------------------------------------ the queries */

  run(q: QueryName) {
    if (q === "lookup") return this.lookup();
    if (q === "range") return this.range();
    if (q === "update") return this.update();
    if (q === "vacuum") return this.vacuum();
    return this.reset();
  }

  private lookup() {
    this.begin("lookup");
    this.at(0, () => {
      this.clearResult();
      this.setReadout({ plan: "index scan", counters: [{ n: 0, label: "pages read", tone: "hot" }, { n: 0, label: "rows back", tone: "live" }] });
    });
    let t = this.descent(42, 40);
    t = this.fetch(42, t, {
      keepTid: true,
      onRow: (s) => {
        this.bump(0);
        this.lightRow(s);
        this.bump(1);
        const route = this.chainNote(s);
        this.hooks.note(`heap: ${route}, the row comes back`);
        this.summary = `index scan for id 42: 4 pages read, 1 row back. ${route}.`;
      },
    });
  }

  private range() {
    this.begin("range");
    this.at(0, () => {
      this.clearResult();
      this.setReadout({ plan: "index scan, range", counters: [{ n: 0, label: "pages read", tone: "hot" }, { n: 0, label: "rows back", tone: "live" }] });
    });
    let t = this.descent(40, 40);
    let heapRead = false;
    let rows = 0;
    const spark = (id: number, at: number) =>
      this.fetch(id, at, {
        spark: true,
        onRow: (s) => {
          if (!heapRead) {
            heapRead = true;
            this.bump(0);
          }
          rows++;
          this.lightRow(s);
          this.bump(1);
        },
      });
    let lastArrive = spark(40, t);
    let cur = entryCell(40);
    const step = LEVEL * 0.27;
    for (let id = 41; id <= 60; id++) {
      const next = entryCell(id);
      if (leafOf(id) !== leafOf(id - 1)) {
        const route = siblingRoute(leafOf(id - 1));
        const leaf = LEAVES[leafOf(id)];
        const leafNo = leafOf(id);
        this.move([cur, ...route], t, LEVEL * 0.5, {
          onCell: ([x, y]) => {
            if (y === leaf.y + 1 && x === leaf.x - 1) {
              this.trail.add(key(x, y));
              this.paintBase(x, y);
              this.trail.add(key(x - 1, y));
              this.paintBase(x - 1, y);
            }
          },
        });
        t += LEVEL * 0.5;
        this.at(t, () => {
          this.bump(0);
          this.hooks.note(`sibling link: on to leaf ${leafNo + 1}, keys ${leafNo * 10 + 1}..${leafNo * 10 + 10}`);
        });
        this.ripple(leaf, [leaf.x, leaf.y + 1], t);
        cur = [leaf.x + 1, leaf.y];
        this.move([cur, next], t, step * 0.6);
        t += step * 0.6;
      } else {
        this.move([cur, next], t, step);
        t += step;
      }
      const entry = id;
      this.at(t, () => {
        const [x, y] = entryCell(entry);
        this.hotEntries.add(key(x, y));
        this.paintBase(x, y);
      });
      lastArrive = Math.max(lastArrive, spark(id, t));
      cur = next;
    }
    this.at(t, () => this.hooks.note("leaf: 60 is the last key that matches, stop"));
    this.at(lastArrive, () => {
      this.hooks.note(`${rows} rows from ${new Set([...this.liveSlots].map((s) => slotRow(s))).size} rows of the heap page: index order is not heap order`);
      this.summary = `range scan for ids 40 to 60: walked three leaves along their sibling links, 6 pages read, ${rows} rows back.`;
    });
  }

  private update() {
    this.begin("update");
    const latest = this.chain[this.chain.length - 1];
    // new versions fill the free row from its right end, so each t_ctid hop runs on leftwards
    const freeRow = this.slots.map((s, i) => (i >= FREE_FROM && s.state === "free" ? i : -1)).filter((i) => i >= 0);
    const left = freeRow.filter((i) => i < latest);
    const anyFree = left.length && latest >= FREE_FROM ? left[left.length - 1] : freeRow.length ? freeRow[freeRow.length - 1] : -1;
    if (anyFree < 0) {
      this.at(0, () => {
        this.clearResult();
        this.setReadout({ plan: "update", counters: [{ n: 0, label: "free slots left", tone: "dead" }] });
        this.hooks.note("no room left on this page for a new version. run vacuum first.");
        this.summary = "update refused in this model: the page has no free space left. run vacuum first.";
        for (let s = FREE_FROM; s < SLOTS; s++) slotCells(s).forEach(([x, y]) => this.flare(x, y, "dead", 0.8, 700));
      });
      return;
    }
    this.at(0, () => {
      this.clearResult();
      this.setReadout({
        plan: "update, heap-only",
        counters: [
          { n: 0, label: "pages read", tone: "hot" },
          { n: 0, label: "new version", tone: "live" },
          { n: 0, label: "dead", tone: "dead" },
        ],
      });
    });
    let t = this.descent(42, 40);
    t = this.fetch(42, t, {
      keepTid: true,
      onRow: (s) => {
        this.bump(0);
        this.hooks.note(`heap: lock ${tidOf(s)}, write the new version at ${tidOf(anyFree)}`);
        slotCells(s).forEach(([x, y]) => this.flare(x, y, "hot", 1, 600));
      },
    });
    t += LEVEL * 0.4;
    const hop = chainRoute(latest, anyFree);
    const chainKeys = chainDots(latest, anyFree);
    this.move(hop, t, LEVEL * 1.1, {
      onCell: ([x, y]) => {
        if (chainKeys.length && x === chainKeys[chainKeys.length - 1][0] && y === chainKeys[chainKeys.length - 1][1]) {
          this.chain.push(anyFree);
          this.paintDyn();
        }
      },
    });
    t += LEVEL * 1.1;
    this.at(t, () => {
      if (this.chain[this.chain.length - 1] !== anyFree) {
        this.chain.push(anyFree);
        this.paintDyn();
      }
      this.slots[anyFree] = { id: 42, state: "live" };
      this.lightRow(anyFree);
      this.bump(1);
      this.slots[latest] = { id: 42, state: "dead" };
      this.liveSlots.delete(latest);
      this.paintSlot(latest);
      slotCells(latest).forEach(([x, y]) => this.flare(x, y, "dead", 1, 800));
      this.bump(2);
      this.hooks.note(`the old version is dead, its t_ctid points at ${tidOf(anyFree)}. same page, no index change: a heap-only tuple`);
      this.summary = `update of id 42: a new version written at ${tidOf(anyFree)}, the old one at ${tidOf(latest)} is now dead and points at it. the index was not touched.`;
    });
  }

  private vacuum() {
    this.begin("vacuum");
    const dead = this.slots.map((s, i) => (s.state === "dead" ? i : -1)).filter((i) => i >= 0);
    this.at(0, () => {
      this.clearResult();
      this.setReadout({
        plan: "vacuum",
        counters: [
          { n: 0, label: "dead removed", tone: "dead" },
          { n: this.slots.filter((s) => s.state === "free").length, label: "slots free", tone: "ink" },
        ],
      });
      this.hooks.note(dead.length ? "vacuum: scan the page for versions nobody can see any more" : "vacuum: nothing dead on this page");
    });
    const x0 = HEAP.x;
    const x1 = HEAP.x + HEAP.w - 1;
    const dur = LEVEL * 3.2;
    const done = new Set<number>();
    const root = this.chain[0];
    const chainDead = new Set(this.chain.slice(0, -1));
    const free = (s: number) => {
      if (done.has(s)) return;
      done.add(s);
      const keepRedirect = s === root && chainDead.has(s);
      this.slots[s] = keepRedirect ? { id: 42, state: "redirect" } : { id: null, state: "free" };
      this.paintSlot(s);
      this.bump(0);
      if (!keepRedirect) this.bump(1);
    };
    let col = x0 - 1;
    this.add({
      at: 60,
      dur,
      tick: (p) => {
        const x = Math.round(x0 + (x1 - x0) * (this.reduced ? (p >= 1 ? 1 : 0) : p));
        for (let c = col + 1; c <= x; c++) {
          for (let y = HEAP.y; y < HEAP.y + HEAP.h; y++) this.flare(c, y, "meta", 0.55, 380);
          dead.forEach((s) => {
            if (slotX(s) + 2 === c) free(s);
          });
        }
        col = Math.max(col, x);
      },
    });
    this.at(60 + dur, () => {
      dead.forEach(free);
      if (this.chain.length > 1 && dead.length) {
        const latest = this.chain[this.chain.length - 1];
        this.chain = [this.chain[0], latest];
        this.paintDyn();
      }
      const redirect = this.slots[root].state === "redirect";
      this.hooks.note(
        dead.length
          ? `${dead.length} dead ${dead.length === 1 ? "version" : "versions"} removed${redirect ? `. ${tidOf(root)} is now a redirect to ${tidOf(this.chain[this.chain.length - 1])}, so the index still finds 42` : ""}`
          : "nothing to do: every version on the page is still visible",
      );
      this.summary = dead.length ? `vacuum removed ${dead.length} dead tuples and freed their space.` : "vacuum found no dead tuples.";
    });
  }

  private reset() {
    this.begin("reset");
    this.at(0, () => {
      this.trail.clear();
      this.hotEntries.clear();
      this.liveSlots.clear();
      const before = this.slots;
      this.slots = initialSlots();
      this.chain = [HOME];
      descentTrail(42).forEach(([x, y]) => this.trail.add(key(x, y)));
      this.hotEntries.add(key(...entryCell(42)));
      this.liveSlots.add(HOME);
      for (const k of this.baseEls.keys()) {
        const [x, y] = k.split(",").map(Number);
        this.paintBase(x, y);
      }
      for (let s = 0; s < SLOTS; s++) if (before[s].state !== this.slots[s].state || before[s].id !== this.slots[s].id || s === HOME) this.paintSlot(s);
      this.tidShown = { id: 42, slot: HOME };
      this.paintDyn();
      this.setReadout(DEFAULT_READOUT);
      this.hooks.note(DEFAULT_NOTE);
      this.summary = "reset: the tree and the heap page are back to the start.";
    });
  }

  /** start the clock after queueing a run */
  go() {
    if (!this.visible) {
      // offscreen: nothing to watch, so land the result at once
      this.finish();
      return;
    }
    this.kick();
  }
}

