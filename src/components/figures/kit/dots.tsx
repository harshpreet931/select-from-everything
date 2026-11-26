import type { CSSProperties, ReactNode, SVGProps } from "react";
import { useId } from "react";
import type { Tone } from "./tone";

// the dot field: every lit-instrument figure is drawn on a grid of dots. the unlit dots are
// the address space; a lit dot is a byte range, a row, a slot. colour comes only from the five
// semantic tones (plus neutral `dot` for structure), and each also has a shape:
//   fill   a filled dot                     live, and neutral structure
//   ring   a hollow ring                    dead: the fill drained, the outline kept
//   small  a small dot                      a ref run (path); it ends in an `end` dot
//   end    the bigger dot a ref run ends in
//   half   a half-filled dot                dirty: newer in memory than on disk
//   wait   a dashed ring                    not yet: in progress, waiting, unflushed
// meta is the header column at the left of a block. hot dots draw a little larger.
// per-dot opacity comes from a seeded hash of the position, so a block reads like a lit panel,
// not a flat fill, and the same dot keeps its brightness from one step to the next.
// no "use client": server figures render the static frame; dotmotion.ts animates it.
//
//   const g = new DotGrid(48, 12);
//   g.block(2, 2, 8, 3, "dot", { g: "t1" });       // header column in meta, body in dot
//   g.path([[10, 3], [14, 3], [14, 8]], "ref");     // orthogonal ref run
//   <DotField grid={g} pitch={10} label="a heap page" />

export type DotTone = Tone | "dot" | "mute" | "faint" | "hi" | "ink";
export type DotKind = "fill" | "ring" | "small" | "end" | "half" | "wait";
export type DotCell = {
  t: DotTone;
  k?: DotKind;
  /** a group name: dotmotion animates by group ([data-g]) */
  g?: string;
  /** an order inside a reveal (lit in step order) */
  step?: number;
  /** a fixed opacity instead of the seeded one */
  o?: number;
  title?: string;
};
type Placed = DotCell & { x: number; y: number };
export type Pt = readonly [number, number];

/** an orthogonal walk through the corner points, one grid cell at a time, no repeats */
export function walk(pts: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  const seen = new Set<string>();
  const push = (x: number, y: number) => {
    const k = `${x},${y}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push([x, y]);
  };
  if (pts.length === 1) push(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    let [x, y] = pts[i];
    const [x1, y1] = pts[i + 1];
    const dx = Math.sign(x1 - x);
    const dy = Math.sign(y1 - y);
    for (;;) {
      push(x, y);
      if (x === x1 && y === y1) break;
      if (x !== x1) x += dx;
      else y += dy;
    }
  }
  return out;
}

export class DotGrid {
  readonly cols: number;
  readonly rows: number;
  private cells = new Map<string, Placed>();
  constructor(cols: number, rows: number) {
    this.cols = Math.max(1, Math.floor(cols));
    this.rows = Math.max(1, Math.floor(rows));
  }
  set(x: number, y: number, c: DotCell) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return this;
    this.cells.set(`${x},${y}`, { ...c, x, y });
    return this;
  }
  get(x: number, y: number) {
    return this.cells.get(`${x},${y}`);
  }
  /** a block of w × h dots. its first column is the meta header unless header is false */
  block(x: number, y: number, w: number, h: number, t: DotTone, o: { header?: boolean; k?: DotKind; g?: string; step?: number; title?: string } = {}) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const head = o.header !== false && i === 0;
        this.set(x + i, y + j, head ? { t: "meta", k: o.k === "ring" ? "ring" : "fill", g: o.g, step: o.step, title: o.title } : { t, k: o.k ?? "fill", g: o.g, step: o.step, title: o.title });
      }
    return this;
  }
  /** an orthogonal run of small dots through the corner points, ending in a bigger dot */
  path(pts: readonly Pt[], t: DotTone = "ref", o: { g?: string; step?: number; end?: boolean } = {}) {
    const run = walk(pts);
    run.forEach(([x, y], i) => this.set(x, y, { t, k: i === run.length - 1 && o.end !== false ? "end" : "small", g: o.g, step: o.step == null ? undefined : o.step + i }));
    return run;
  }
  list(): Placed[] {
    return [...this.cells.values()];
  }
}

/** a stable 0..1 for a grid position: the same dot keeps its brightness between steps */
export function hash01(x: number, y: number, seed = 7): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** radius of a dot of this kind and tone at this pitch */
export function dotR(p: number, k: DotKind = "fill", t?: DotTone): number {
  if (k === "small") return p * 0.17;
  if (k === "end") return p * 0.27;
  if (k === "ring" || k === "wait" || k === "half") return p * 0.25;
  return t === "hot" ? p * 0.32 : p * 0.28;
}

const col = (t: DotTone) => `var(--${t})`;

/** one dot, in the field's coordinates (already in px). exported for figures that place their own */
export function Dot({
  cx,
  cy,
  p,
  t,
  k = "fill",
  o = 1,
  g,
  step,
  title,
  className,
  style,
  ...rest
}: { cx: number; cy: number; p: number; t: DotTone; k?: DotKind; o?: number; g?: string; step?: number; title?: string; className?: string; style?: CSSProperties } & Omit<SVGProps<SVGCircleElement>, "cx" | "cy" | "r">) {
  const r = dotR(p, k, t);
  const sw = Math.max(1, p * 0.09);
  const data = { "data-g": g, "data-step": step, "data-k": k };
  if (k === "half")
    return (
      <g opacity={o} className={className} style={style} {...data}>
        {title ? <title>{title}</title> : null}
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={col(t)} strokeWidth={sw} />
        <path d={`M${cx} ${cy - r} A${r} ${r} 0 0 0 ${cx} ${cy + r} Z`} fill={col(t)} />
      </g>
    );
  if (k === "ring" || k === "wait")
    return (
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={col(t)}
        fillOpacity={0}
        stroke={col(t)}
        strokeWidth={sw}
        strokeDasharray={k === "wait" ? `${(r * 0.62).toFixed(2)} ${(r * 0.5).toFixed(2)}` : undefined}
        opacity={o}
        className={className}
        style={style}
        {...data}
        {...rest}
      >
        {title ? <title>{title}</title> : null}
      </circle>
    );
  return (
    <circle cx={cx} cy={cy} r={r} fill={col(t)} opacity={o} className={className} style={style} {...data} {...rest}>
      {title ? <title>{title}</title> : null}
    </circle>
  );
}

/** the glow filter for lit dots: a 2.4px gaussian, applied only in the dark theme (instrument.css) */
export function DotGlow({ id }: { id: string }) {
  return (
    <filter id={id} x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="b" />
      <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.85 0" result="g" />
      <feMerge>
        <feMergeNode in="g" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  );
}

export function useDotId(): string {
  return `d${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
}

/**
 * a field of dots. the unlit grid is drawn where no cell is lit (turn it off with grid={false});
 * children draw on top in the same pixel space (use at(x, y) to place a label on a dot).
 */
export function DotField({
  grid,
  pitch = 10,
  seed = 7,
  unlit = true,
  glow = true,
  label,
  className = "",
  style,
  pad = 0,
  before,
  children,
  width,
}: {
  grid: DotGrid;
  pitch?: number;
  seed?: number;
  /** draw the unlit address-space dots */
  unlit?: boolean;
  /** the dark-only glow on lit dots */
  glow?: boolean;
  label?: string;
  className?: string;
  style?: CSSProperties;
  /** extra px around the grid, for labels */
  pad?: number | [number, number, number, number];
  /** drawn under the dots (connectors, bands) */
  before?: ReactNode;
  children?: ReactNode;
  /** fixed css width; default: scale to the container */
  width?: number;
}) {
  const id = useDotId();
  const p = pitch;
  const [pt, pr, pb, pl] = typeof pad === "number" ? [pad, pad, pad, pad] : pad;
  const W = grid.cols * p;
  const H = grid.rows * p;
  const lit = grid.list();
  const unlitDots: ReactNode[] = [];
  if (unlit) {
    const r = Math.max(0.7, p * 0.09);
    let d = "";
    for (let y = 0; y < grid.rows; y++)
      for (let x = 0; x < grid.cols; x++) {
        if (grid.get(x, y)) continue;
        const cx = x * p + p / 2;
        const cy = y * p + p / 2;
        // one path of tiny arcs instead of hundreds of circles: same picture, a fraction of the nodes
        d += `M${(cx - r).toFixed(2)} ${cy}a${r} ${r} 0 1 0 ${(2 * r).toFixed(2)} 0a${r} ${r} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
      }
    unlitDots.push(<path key="u" d={d} fill="var(--grid)" />);
  }
  return (
    <svg
      viewBox={`${-pl} ${-pt} ${W + pl + pr} ${H + pt + pb}`}
      width={width}
      className={`df block h-auto max-w-full ${width ? "" : "w-full"} ${className}`}
      style={{ ...style, ["--df-glow" as string]: glow ? `url(#${id}-glow)` : "none" }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>{glow && <DotGlow id={`${id}-glow`} />}</defs>
      {before}
      <g className="df-grid">{unlitDots}</g>
      <g className="df-lit">
        {lit.map((c) => (
          <Dot key={`${c.x},${c.y}`} cx={c.x * p + p / 2} cy={c.y * p + p / 2} p={p} t={c.t} k={c.k} o={c.o ?? 0.8 + hash01(c.x, c.y, seed) * 0.2} g={c.g} step={c.step} title={c.title} />
        ))}
      </g>
      {children}
    </svg>
  );
}

/** the pixel centre of grid cell (x, y) at pitch p */
export const at = (x: number, y: number, p: number): Pt => [x * p + p / 2, y * p + p / 2];

/* ---- dot runs on curves: a ref drawn as dots instead of a line --------------------------- */

/** evenly spaced points along a cubic bezier (by arc length, sampled) */
export function cubicPts(a: Pt, b: Pt, c: Pt, d: Pt, spacing = 6): Pt[] {
  const N = 64;
  const raw: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const m = 1 - t;
    raw.push([m * m * m * a[0] + 3 * m * m * t * b[0] + 3 * m * t * t * c[0] + t * t * t * d[0], m * m * m * a[1] + 3 * m * m * t * b[1] + 3 * m * t * t * c[1] + t * t * t * d[1]]);
  }
  return resample(raw, spacing);
}

/** points every `spacing` px along a polyline */
export function resample(line: readonly Pt[], spacing = 6): Pt[] {
  if (line.length < 2) return [...line];
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    const l = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    seg.push(l);
    total += l;
  }
  const n = Math.max(1, Math.round(total / spacing));
  const out: Pt[] = [];
  let si = 0;
  let acc = 0;
  for (let k = 0; k <= n; k++) {
    const want = (k / n) * total;
    while (si < seg.length - 1 && acc + seg[si] < want) acc += seg[si++];
    const f = seg[si] ? (want - acc) / seg[si] : 0;
    const p0 = line[si];
    const p1 = line[si + 1];
    out.push([p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f]);
  }
  return out;
}

/** a vertical-leaving cubic from (x1,y1) to (x2,y2), as dots */
export const vcurvePts = (x1: number, y1: number, x2: number, y2: number, spacing = 6, bend = 0.5): Pt[] => {
  const dy = (y2 - y1) * bend;
  return cubicPts([x1, y1], [x1, y1 + dy], [x2, y2 - dy], [x2, y2], spacing);
};

/**
 * a reference drawn as a run of small dots ending in a bigger one (the ref shape). `dim` for
 * context links; `dashed` (not yet) leaves every other dot out. the run's points are on
 * data-run so a comet can travel it.
 */
export function DotRun({
  pts,
  tone = "ref",
  r = 1.35,
  end = true,
  dim,
  dashed,
  className,
  title,
}: {
  pts: readonly Pt[];
  tone?: DotTone;
  r?: number;
  end?: boolean;
  dim?: boolean;
  dashed?: boolean;
  className?: string;
  title?: string;
}) {
  if (pts.length < 2) return null;
  const last = pts.length - 1;
  return (
    <g className={`df-lit ${className ?? ""}`} opacity={dim ? 0.42 : 1} style={{ transition: "opacity var(--d-fig, 320ms) var(--ease)" }}>
      {title ? <title>{title}</title> : null}
      {pts.map(([x, y], i) => {
        if (i === 0) return null;
        if (dashed && i % 2 && i !== last) return null;
        const isEnd = end && i === last;
        return <circle key={i} cx={x} cy={y} r={isEnd ? r * 1.75 : r * (0.85 + (i / last) * 0.3)} fill={col(tone)} />;
      })}
    </g>
  );
}

/** a small mark: the shape of a tone, for legends, chips and inline labels (in a 12px box) */
export function ToneMark({ t, k, size = 12, title }: { t: DotTone; k?: DotKind | "run" | "header"; size?: number; title?: string }) {
  const kind = k ?? (t === "dead" ? "ring" : t === "ref" ? "run" : t === "meta" ? "header" : "fill");
  const s = size;
  const c = col(t);
  return (
    <svg width={kind === "run" ? s * 1.6 : s} height={s} viewBox={kind === "run" ? "0 0 19 12" : "0 0 12 12"} aria-hidden={title ? undefined : true} className="df-mark inline-block shrink-0 overflow-visible">
      {title ? <title>{title}</title> : null}
      {kind === "run" ? (
        <g fill={c}>
          <circle cx={2} cy={6} r={1.2} />
          <circle cx={6.5} cy={6} r={1.3} />
          <circle cx={11} cy={6} r={1.4} />
          <circle cx={16} cy={6} r={2.6} />
        </g>
      ) : kind === "header" ? (
        <rect x={4} y={1.5} width={4} height={9} rx={2} fill={c} />
      ) : kind === "ring" ? (
        <circle cx={6} cy={6} r={3.6} fill="none" stroke={c} strokeWidth={1.3} />
      ) : kind === "wait" ? (
        <circle cx={6} cy={6} r={3.6} fill="none" stroke={c} strokeWidth={1.2} strokeDasharray="2 1.6" />
      ) : kind === "half" ? (
        <g>
          <circle cx={6} cy={6} r={3.6} fill="none" stroke={c} strokeWidth={1.2} />
          <path d="M6 2.4 A3.6 3.6 0 0 0 6 9.6 Z" fill={c} />
        </g>
      ) : kind === "small" ? (
        <circle cx={6} cy={6} r={2} fill={c} />
      ) : (
        <circle cx={6} cy={6} r={t === "hot" ? 4.4 : 3.8} fill={c} />
      )}
    </svg>
  );
}
