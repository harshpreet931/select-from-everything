// one cover per part, generated from data. the covers are the one place on the site with lots of
// colour, so their grounds live here as print colours, not as theme tokens: a cover is a printed
// object and looks the same in both themes (the dark theme dims it, it doesn't recolour it).
//
// the rule that holds the shelf together: the covers get darker as the book goes further down.
// parts 01 to 12 are light grounds printed in a dark ink. from 13 on (inside indexes, MVCC, WAL
// and the rest of the internals) the grounds turn dark and the dots are lit, in both themes.
//
// `ink` is the dot colour at rest, `lit` is the colour a dot turns when the cover lights up.
// inks are tonal (a deep shade of the ground's own family) so no cover reads as one of the
// five semantic colours.

import { parts, type Part } from "@/content/curriculum";
import { patternPlanes, type Pattern, type Plane, type Unit } from "./patterns";

export type CoverSpec = {
  book: "java" | "sql";
  slug: string;
  n: number;
  title: string;
  blurb: string;
  chapters: number;
  pattern: Pattern;
  /** the cover's ground */
  ground: string;
  /** dot colour at rest */
  ink: string;
  /** dot colour when lit (hover, focus) */
  lit: string;
  /** dark ground, lit dots */
  deep: boolean;
};

type Print = [pattern: Pattern, ground: string, ink: string, lit: string];

// sql: cool grounds, rules and cells made of dot rows.
const PRINT: Record<string, Print> = {
  start: ["ruled", "#dfe5dd", "#32504a", "#0f8a7a"],
  basics: ["grid", "#cfdfe9", "#22496a", "#1a7fc0"],
  joins: ["hatch", "#d4e2cb", "#31532d", "#4f9a1f"],
  analytics: ["check", "#dad5e9", "#443b76", "#6f4fe0"],
  writes: ["plaid", "#c9e2dd", "#18574f", "#0aa58f"],
  types: ["rows", "#e2ded1", "#3a3c42", "#b0602a"],
  design: ["cells", "#ccd7e9", "#2a3b6a", "#3d5fe0"],
  indexes: ["ruled", "#dfe6c5", "#44521e", "#8aa012"],
  execution: ["grid", "#cce2e9", "#1c4e60", "#0f93b8"],
  optimizer: ["rows", "#c6d8cf", "#29514a", "#13a07c"],
  transactions: ["check", "#d3d8ec", "#354179", "#5468e8"],
  storage: ["plaid", "#c9dbd1", "#27483e", "#23966c"],
  "index-internals": ["hatch", "#11283a", "#a4d6ee", "#d8f2ff"],
  mvcc: ["grid", "#0f2e2a", "#9fe0cb", "#d6fff1"],
  locking: ["check", "#17203d", "#b5c5f3", "#e3eaff"],
  wal: ["ruled", "#13271a", "#bfe39f", "#e9ffd4"],
  scale: ["plaid", "#1b1d22", "#ddd7c5", "#fffaf0"],
  "deep-dives": ["cells", "#171130", "#c9bcf1", "#ede6ff"],
};

const FALLBACK: Pattern[] = ["ruled", "grid", "hatch", "check", "plaid", "rows", "cells"];

/** relative luminance of a #rrggbb colour, 0 to 1 */
function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function specFor(p: Part): CoverSpec {
  const [pattern, ground, ink, lit] = PRINT[p.slug] ?? [FALLBACK[p.n % FALLBACK.length], "#e2ded1", "#3a3c42", "#b0602a"];
  return {
    book: "sql",
    slug: p.slug,
    n: p.n,
    title: p.title,
    blurb: p.blurb,
    chapters: p.chapters.length,
    pattern,
    ground,
    ink,
    lit,
    deep: luminance(ground) < 0.12,
  };
}

/**
 * the cover for a part, as pure data. og images and anything else that draws a cover read this.
 * pass a slug or a part number.
 */
export function coverSpec(part: string | number): CoverSpec | undefined {
  const p = typeof part === "number" ? parts.find((x) => x.n === part) : parts.find((x) => x.slug === part);
  return p && specFor(p);
}

export const covers: CoverSpec[] = parts.map(specFor);

/**
 * the planes of a cover's pattern with real px lengths and a literal ink, ready for a renderer
 * without css variables (satori). `u` is the pattern pitch: about 22 on a 180px cover.
 */
export function coverPlanes(spec: CoverSpec, u: number, ink: "ink" | "lit" = "ink"): Plane[] {
  return patternPlanes(spec.pattern, u as Unit, spec[ink]);
}
