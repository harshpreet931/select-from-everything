"use client";

import { DotField, DotGrid, Legend, at, useDotMotion, walk, type Pt } from "@/components/figures/kit";

// the dot-field primitive on its own, with its four verbs on buttons (gallery only)
const g = new DotGrid(48, 14);
g.block(2, 2, 8, 4, "dot", { g: "a" });
g.block(16, 2, 10, 3, "live", { g: "b" });
g.block(32, 2, 6, 4, "dead", { k: "ring", g: "c" });
g.block(16, 8, 7, 4, "hot", { g: "d" });
g.block(30, 9, 8, 3, "mute", { k: "wait", g: "e" });
g.set(42, 3, { t: "hi", k: "half" });
const route: Pt[] = [[10, 4], [13, 4], [13, 10], [15, 10]];
g.path(route, "ref", { g: "r" });
g.path([[26, 3], [29, 3], [29, 10]], "ref");

export function DotDemo() {
  const m = useDotMotion<HTMLDivElement>();
  const p = 12;
  return (
    <div ref={m.ref} className="grid gap-4">
      <DotField grid={g} pitch={p} label="the dot field: blocks with meta headers, ref runs, rings, a dashed ring block and a half dot" />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="act" onClick={() => m.comet(walk(route).map(([x, y]) => at(x, y, p)), { tone: "hot" })}>
          comet
        </button>
        <button type="button" className="act" onClick={() => m.comet(walk(route).map(([x, y]) => at(x, y, p)), { tone: "hot", steps: true })}>
          comet, steps()
        </button>
        <button type="button" className="act" onClick={() => m.light(m.q('[data-g="d"]'), { order: "x" })}>
          light up
        </button>
        <button type="button" className="act" onClick={() => m.drain(m.q('[data-g="c"]'), { order: "y" })}>
          drain
        </button>
      </div>
      <Legend items={[["ref", "points at"], ["live", "visible"], ["dead", "dead"], ["meta", "header"], ["hot", "look here"], ["hi", "dirty", "half"], ["mute", "not yet", "dashed"]]} />
    </div>
  );
}
