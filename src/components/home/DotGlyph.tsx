import s from "./home.module.css";

// one small dot illustration per depth of the descent, in the hero's language.
// a map per glyph: "." unlit grid, d dot, m meta (a header), h hot (the thing at this depth),
// l live (the answer), x dead ring, r ref (small), R ref end (where it points).

const MAPS: Record<string, string[]> = {
  // one line of sql, the cursor at the end of it
  query: ["..........", "..........", "ddd.dd.ddh", "..........", ".........."],
  // characters into tokens, tokens into a tree
  parser: ["ddd.dd.ddd", "..........", "....h.....", "...r.r....", "..dd..dd.."],
  // a name looked up in the catalog becomes a number
  analyzer: ["..........", "dddd.rrrRm", "..........", "ddd.rrrrRm", ".........."],
  // two plans priced: the short one wins
  planner: ["..........", "hhhh......", "..........", "dddddddddd", ".........."],
  // a tree of iterators, each asking the one below for a row
  executor: ["...hhh....", "....r.....", "...ddd....", "....r.....", "...ddd...."],
  // root, two leaves, the path to one entry
  index: ["...mdddd..", "...r...r..", "...R...R..", ".mdd..mdh.", ".........."],
  // shared frames in memory, one page found in them
  buffers: ["dd.dd.dd.d", "dd.dd.dd.d", "..........", "dd.hh.dd.d", "dd.hh.dd.d"],
  // header, line pointers, free space, tuples at the end
  page: ["mmmmmmmmmm", "rrrrr.....", "..........", ".....ddddd", "ddddhhhddd"],
  // the raw page: header bytes, then the 4 bytes of id 42
  bytes: ["mmmmmmmmmm", "mmmmmmmmmm", "mmmmmmhhhh", "dddddddddd", "dddddd...."],
  // records appended to the log; the page catches up later
  wal: ["dd.ddd.hhh", ".........r", ".........R", "mddddddddd", ".........."],
  // the old version, dead, pointing at the new one
  old: ["xxx.......", "..r.......", "..rrrrR...", "......lll.", ".........."],
};

const TONE: Record<string, { t: string; k: string }> = {
  d: { t: "dot", k: "fill" },
  m: { t: "meta", k: "fill" },
  h: { t: "hot", k: "fill" },
  l: { t: "live", k: "fill" },
  x: { t: "dead", k: "ring" },
  r: { t: "ref", k: "small" },
  R: { t: "ref", k: "end" },
};
const R: Record<string, number> = { fill: 3.1, small: 1.9, end: 3, ring: 2.8 };
const PITCH = 11;

export function DotGlyph({ name }: { name: string }) {
  const map = MAPS[name] ?? MAPS.query;
  const w = map[0].length * PITCH;
  const h = map.length * PITCH;
  const grid: React.ReactNode[] = [];
  const lit: React.ReactNode[] = [];
  let i = 0;
  map.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = { cx: x * PITCH + PITCH / 2, cy: y * PITCH + PITCH / 2 };
      const tone = TONE[ch];
      if (!tone) {
        grid.push(<circle key={`${x},${y}`} {...c} r={1} className="g" />);
        return;
      }
      lit.push(
        <circle
          key={`${x},${y}`}
          {...c}
          r={tone.t === "hot" && tone.k === "fill" ? 3.4 : R[tone.k]}
          className={`k-${tone.k}`}
          style={{ "--c": `var(--${tone.t})`, "--i": i++ } as React.CSSProperties}
        />,
      );
    }),
  );
  return (
    <svg className={s.glyph} data-glyph width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <g>{grid}</g>
      <g className="lit">{lit}</g>
    </svg>
  );
}
