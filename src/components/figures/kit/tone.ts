import type { CSSProperties } from "react";

// the five semantic colours, and the only helpers that turn them into css.
//   ref  = points at (ctid/TID, index → heap, child/sibling links, cursors)
//   live = visible / valid / the answer (COMMIT, matching rows, durable WAL, hits)
//   dead = garbage / bug (dead tuples, aborted versions, anomalies, errors, misestimates)
//   meta = machinery (headers, infomask bits, snapshots, locks held, clog, WAL headers)
//   hot  = look here (current step/row/operator, just appended, the clock hand, reads now)
// each one also has a shape, so colour is never the only signal (marks.tsx, dots.tsx):
//   ref is a run of small dots ending in a bigger one, live a filled dot, dead a hollow ring
//   (the fill drained, the outline kept), meta the header column, hot a slightly larger dot.
// a dirty page is not a colour: it is a half-filled dot in hi ink (memory has the change,
// disk does not yet). never dead: a dirty page is normal state, not a bug.
// semantics.ts maps database states onto these; primitives never pick tones ad hoc.

export type Tone = "ref" | "live" | "dead" | "meta" | "hot";
export type Ink = Tone | "mute" | "faint" | "ink" | "hi";
export const TONES: readonly Tone[] = ["ref", "live", "dead", "meta", "hot"];

/** the css colour of an ink. no ink = body text. */
export const tv = (k?: Ink | null): string => (k ? `var(--${k})` : "var(--ink)");

/** a soft fill: the colour mixed into transparent. 8-16% reads as a tint, not a block. */
export const tint = (k: Tone | "hi" | "ink" | "mute", pct = 12): string => `color-mix(in oklab, var(--${k}) ${pct}%, transparent)`;

/** an inset outline (box-shadow), so it never changes layout. */
export const ring = (k: Ink | "line" | "line-2" | "edge" = "line-2", pct?: number, px = 1): string =>
  `inset 0 0 0 ${px}px ${pct ? `color-mix(in oklab, var(--${k}) ${pct}%, transparent)` : `var(--${k})`}`;

/** a dashed outline: waiting, in progress, unflushed, free, estimates. */
export const dashed = (k: Ink | "line-2" = "line-2"): CSSProperties => ({
  outline: `1px dashed ${k === "line-2" ? "var(--line-2)" : tv(k)}`,
  outlineOffset: -1,
});
