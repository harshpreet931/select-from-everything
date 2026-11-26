"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { track } from "@/lib/analytics";

// effects can run twice for one view (strict mode in dev): one event per path per second
let reported = { path: "", at: 0 };

// a real-format postgres error for the missing page. /learn/a/b reads as everything.a.b,
// anything else as everything.public.<path>
function relationFor(path: string) {
  const parts = path.replace(/^\/|\/$/g, "").split("/").filter(Boolean).map((p) => p.replace(/-/g, "_"));
  if (parts[0] === "learn" && parts.length >= 2) return parts.slice(1, 3).join(".");
  return `public.${parts.join("_") || "nothing"}`;
}

// the 404, drawn: an index scan that descends the b-tree, root to leaf, follows the tuple id into
// the heap page, and lands on a dead tuple. the index still points at it; the row is gone.
//
// one load moment, css only: the descent lights a level at a time (340ms a level, like the home
// tree), then the row drains, fill first, outline kept. the server renders every dot, so nothing
// waits on js. with reduced motion the drain still happens (colour and opacity), without the walk.

const P = 14; // svg units per cell
const COLS = 36;
const ROWS = 14;
const at = (n: number) => n * P + P / 2;
const LEVEL = 340;

type Tone = "dot" | "ref" | "meta" | "dead" | "hot";
type Cell = { x: number; y: number; t: Tone; k: "fill" | "small" | "end"; role?: "walk" | "drain"; i?: number; base?: number };

function cells(): Cell[] {
  const out: Cell[] = [];
  const block = (x: number, y: number, w: number, h: number, role?: Cell["role"]) => {
    for (let j = 0; j < h; j++)
      for (let k = 0; k < w; k++) out.push({ x: x + k, y: y + j, t: k === 0 ? "meta" : "dot", k: "fill", role, i: k });
  };
  const path = (pts: [number, number][], t: Tone, level: number) => {
    let n = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      let [x, y] = pts[s];
      const [x1, y1] = pts[s + 1];
      while (x !== x1 || y !== y1) {
        out.push({ x, y, t, k: "small", role: "walk", i: n++, base: level * LEVEL });
        x += Math.sign(x1 - x);
        y += Math.sign(y1 - y);
      }
    }
    const [ex, ey] = pts[pts.length - 1];
    out.push({ x: ex, y: ey, t, k: "end", role: "walk", i: n, base: level * LEVEL });
  };
  // the index: a root page, three internal pages, five leaves linked to their siblings
  block(14, 0, 8, 2);
  for (const x of [2, 14, 26]) block(x, 4, 7, 2);
  for (const x of [0, 7, 14, 21, 28]) block(x, 8, 5, 2);
  for (const x of [5, 12, 19, 26]) for (const k of [0, 1]) out.push({ x: x + k, y: 9, t: "ref", k: "small" });
  // the heap page: tuples, and the one the index points at
  block(0, 12, 6, 2);
  block(8, 12, 5, 2);
  block(15, 12, 7, 2);
  block(24, 12, 5, 2);
  block(31, 12, 5, 2, "drain");
  // the descent, a level at a time, then the tuple id into the heap
  path([[18, 2], [18, 3], [28, 3]], "hot", 0);
  path([[29, 6], [29, 7], [23, 7]], "hot", 1);
  path([[24, 10], [24, 11], [32, 11]], "ref", 2);
  return out;
}

const CELLS = cells();
const DRAIN_AT = 3 * LEVEL + 120;

/** a label under the figure, lined up with a column of the field */
function Label({ col, children }: { col: number; children: ReactNode }) {
  return (
    <span className="absolute top-0 whitespace-nowrap" style={{ left: `${((col * P) / (COLS * P)) * 100}%` }}>
      {children}
    </span>
  );
}

function Figure() {
  const sw = P * 0.09;
  const lit = new Set(CELLS.map((c) => `${c.x},${c.y}`));
  const grid: ReactNode[] = [];
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) if (!lit.has(`${x},${y}`)) grid.push(<circle key={`${x},${y}`} cx={at(x)} cy={at(y)} r={P * 0.09} />);
  // seeded per-dot brightness, the same on every render
  let s = 7;
  const op = () => (0.8 + ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 0.2).toFixed(2);

  return (
    <svg
      viewBox={`0 0 ${COLS * P} ${ROWS * P}`}
      role="img"
      aria-label="an index lookup descends from the root page to a leaf, follows the tuple id into the heap page, and finds a dead tuple: a hollow ring where the row was."
      className="nf-fig"
    >
      <defs>
        {/* the dark theme's lit-display glow, same recipe as the figures */}
        <filter id="nf-glow" x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
          <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="b" />
          <feComponentTransfer in="b" result="b2">
            <feFuncA type="linear" slope="0.85" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode in="b2" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g className="nf-grid">{grid}</g>
      <g className="nf-lit">
        {CELLS.map((c) => {
          const r = c.k === "small" ? P * 0.17 : c.k === "end" ? P * 0.27 : P * 0.28 - sw / 2;
          const drain = c.role === "drain" && c.t !== "meta";
          const style = {
            "--c": `var(--${c.t})`,
            "--o": op(),
            "--dl": c.role === "walk" ? `${120 + (c.base ?? 0) + (c.i ?? 0) * 30}ms` : c.role === "drain" ? `${DRAIN_AT + (c.i ?? 0) * 70}ms` : undefined,
          } as CSSProperties;
          return (
            <circle
              key={`${c.x},${c.y}`}
              cx={at(c.x)}
              cy={at(c.y)}
              r={(c.role === "drain" ? P * 0.27 - sw / 2 : r).toFixed(2)}
              strokeWidth={c.k === "small" ? 0 : sw.toFixed(2)}
              className={c.role === "walk" ? "nf-walk" : drain ? "nf-drain" : c.role === "drain" ? "nf-drain-head" : undefined}
              style={style}
            />
          );
        })}
      </g>
    </svg>
  );
}

const css = `
.nf-panel { background: var(--well); box-shadow: var(--rim); border-radius: var(--radius-lg, 12px); padding: clamp(16px, 3vw, 28px); }
.nf-fig { display: block; width: 100%; height: auto; overflow: visible; }
.nf-grid { fill: var(--grid); }
.nf-lit circle { fill: var(--c); stroke: var(--c); opacity: var(--o); }
/* the row: the fill drains, the outline stays, the colour turns dead */
.nf-lit .nf-drain { fill: var(--dead); fill-opacity: 0; stroke: var(--dead); }
.nf-lit .nf-drain-head { fill: var(--meta); stroke: var(--meta); fill-opacity: 0; }
.nf-walk { animation: nf-walk 260ms var(--ease, ease-out) var(--dl) backwards; }
.nf-drain, .nf-drain-head { animation: nf-drain 420ms var(--ease, ease-out) var(--dl) backwards; }
@keyframes nf-walk { from { opacity: 0.12; } }
@keyframes nf-drain { from { fill: var(--dot); stroke: var(--dot); fill-opacity: 1; } }
.nf-drain-head { animation-name: nf-drain-head; }
@keyframes nf-drain-head { from { fill-opacity: 1; } }
:root[data-theme="dark"] .nf-lit { filter: url(#nf-glow); }
@media (prefers-reduced-motion: reduce) {
  /* no descent: the path is simply there. the drain stays, it is colour and opacity only */
  .nf-walk { animation: none; }
  .nf-drain, .nf-drain-head { animation-delay: 200ms; }
}
`;

export default function NotFound() {
  const [rel, setRel] = useState("public.nothing");
  useEffect(() => {
    setRel(relationFor(window.location.pathname));
    let from: string | undefined;
    try {
      from = document.referrer ? new URL(document.referrer).host : undefined;
    } catch {}
    const path = window.location.pathname.slice(0, 200);
    if (reported.path !== path || Date.now() - reported.at > 1000) track("not_found", { path, from });
    reported = { path, at: Date.now() };
  }, []);
  const query = `SELECT * FROM everything.${rel};`;
  const caret = " ".repeat("LINE 1: SELECT * FROM ".length) + "^";

  return (
    <main id="main" className="mx-auto flex min-h-[calc(100dvh-var(--bar-h))] max-w-[880px] flex-col justify-center px-[var(--gutter)] py-20">
      <style>{css}</style>
      <figure className="nf-panel m-0">
        <Figure />
        <figcaption className="relative mt-2 h-5 font-mono text-12 text-faint" aria-hidden>
          <Label col={0}>
            <span className="hidden sm:inline">everything_pkey, root to leaf</span>
            <span className="sm:hidden">the index</span>
          </Label>
          <Label col={30}>
            <span className="hidden sm:inline">the row, dead</span>
            <span className="sm:hidden">dead row</span>
          </Label>
        </figcaption>
      </figure>
      <pre className="mt-4 overflow-x-auto font-mono text-13 leading-[1.7] text-faint">
        <span className="text-dead">{`ERROR:  42P01: relation "${rel}" does not exist`}</span>
        {`\nLINE 1: ${query}\n${caret}`}
      </pre>
      <h1 className="mt-10 font-title-eroded text-[clamp(2.5rem,1.6rem+3vw,3.5rem)] leading-[0.98] tracking-[-0.03em] text-hi">
        that page is a dead tuple.
      </h1>
      <p className="mt-5 max-w-[36rem] font-body text-[1.125rem] leading-[1.6] text-mute">
        (0 rows.) the index still points here, but the row behind it was deleted and vacuumed away. the contents has every
        page that&apos;s still live.
      </p>
      <div className="mt-8 flex flex-wrap gap-2">
        <Link href="/learn" className="act solid">
          open the contents
        </Link>
        <Link href="/" className="act">
          go home
        </Link>
      </div>
    </main>
  );
}
