"use client";

import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { DEFAULT_NOTE, DEFAULT_READOUT, Engine, SQL, type QueryName, type Readout } from "./tree/engine";
import { H, W, firstFrame, initialSlots } from "./tree/model";
import s from "./home.module.css";

/**
 * the hero instrument: a b-tree over a heap page, drawn in dots on a lit panel.
 * the first frame is plain svg from the server: the last lookup of id 42, its path in hot, its row
 * in live. css lights the pages root to leaves once on load. the queries run on a small engine
 * (tree/engine.ts) that moves a cursor through the same dots, and can be cut short at any time.
 */

const frame = firstFrame(initialSlots());

const SVG = `<defs>
<pattern id="sfe-tf-grid" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="1.08" class="g"/></pattern>
<filter id="sfe-tf-glow" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="b"/><feComponentTransfer in="b" result="b2"><feFuncA type="linear" slope="0.85"/></feComponentTransfer><feMerge><feMergeNode in="b2"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#sfe-tf-grid)"/>
<g data-layer="base" class="lit">${frame.base}</g>
<g data-layer="slots" class="lit">${frame.heap}</g>
<g data-layer="dyn" class="lit">${frame.dyn}</g>
<g data-layer="fx" class="lit fx"></g>`;

const QUERIES: { q: QueryName; label: string }[] = [
  { q: "lookup", label: "look up id = 42" },
  { q: "range", label: "range id 40..60" },
  { q: "update", label: "update id = 42" },
  { q: "vacuum", label: "vacuum" },
  { q: "reset", label: "reset" },
];

const ONE: Record<string, string> = { "pages read": "page read", "rows back": "row back", "slots free": "slot free", "free slots left": "free slot left", "new version": "new version" };

/** the svg never re-renders: the engine owns its insides after the first frame */
const Field = memo(function Field({ svgRef }: { svgRef: React.RefObject<SVGSVGElement | null> }) {
  return (
    <svg
      ref={svgRef}
      className={`${s.field} intro`}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-labelledby="sfe-tf-desc"
      dangerouslySetInnerHTML={{ __html: SVG }}
    />
  );
});

export function TreeField() {
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLSpanElement>(null);
  const noteRef = useRef<HTMLParagraphElement>(null);
  const engine = useRef<Engine | null>(null);
  const [readout, setReadout] = useState<Readout>(DEFAULT_READOUT);
  const [announce, setAnnounce] = useState("");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<QueryName | null>(null);
  const [focus, setFocus] = useState(0);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const e = new Engine(
      svg,
      {
        readout: setReadout,
        note: (t) => {
          if (noteRef.current) noteRef.current.textContent = t;
        },
        prompt: (t) => {
          if (promptRef.current) promptRef.current.textContent = t;
        },
        announce: setAnnounce,
        busy: setBusy,
      },
      mq.matches,
    );
    engine.current = e;
    const onMq = () => e.setReduced(mq.matches);
    mq.addEventListener("change", onMq);
    // the load moment is css only. drop it once it has played, so later colour changes are plain
    const introDone = window.setTimeout(() => svg.classList.remove("intro"), 1700);
    const io = new IntersectionObserver(([en]) => e.setVisible(en.isIntersecting), { rootMargin: "80px" });
    if (wrapRef.current) io.observe(wrapRef.current);
    return () => {
      mq.removeEventListener("change", onMq);
      window.clearTimeout(introDone);
      io.disconnect();
      e.destroy();
      engine.current = null;
    };
  }, []);

  const run = useCallback((q: QueryName) => {
    const e = engine.current;
    if (!e) return;
    svgRef.current?.classList.remove("intro");
    setLast(q);
    e.run(q);
    e.go();
  }, []);

  const onKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    const n = QUERIES.length;
    let next = -1;
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") next = (focus + 1) % n;
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") next = (focus - 1 + n) % n;
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = n - 1;
    else if (ev.key === "Escape" && engine.current?.running) {
      ev.preventDefault();
      engine.current.finish();
      return;
    }
    if (next < 0) return;
    ev.preventDefault();
    setFocus(next);
    btns.current[next]?.focus();
  };

  return (
    <div className={s.instrument}>
      <div ref={wrapRef} className={s.fieldwrap}>
        <div className={s.glow} aria-hidden>
          <span />
          <span />
          <span />
          <span />
        </div>
        <Field svgRef={svgRef} />
      </div>
      <p id="sfe-tf-desc" className="sr-only">
        a b-tree drawn as a field of dots: a root page, three internal pages and six leaf pages joined by links, with a heap
        page of rows underneath. the path of the last lookup, id 42, runs in amber from the root to one leaf entry, and a
        pointer goes from that entry to one green row on the heap page. a few rows on the heap page are hollow red rings:
        dead tuples.
      </p>

      <div className={s.readout} aria-hidden>
        <span className={s.plan}>{readout.plan}</span>
        {readout.counters.map((c) => (
          <span key={c.label} className={s.ctr}>
            <b key={c.n} className={s[`n-${c.tone}`]}>
              {c.n}
            </b>
            {c.n === 1 ? (ONE[c.label] ?? c.label) : c.label}
          </span>
        ))}
      </div>

      <div className={s.console}>
        <div className={s.prompt}>
          <span className={s.ps} aria-hidden>
            =&gt;
          </span>
          <span ref={promptRef} className={s.sql}>
            {SQL.lookup}
          </span>
          <span className={s.caret} data-busy={busy || undefined} aria-hidden />
        </div>
        <p ref={noteRef} className={s.note}>
          {DEFAULT_NOTE}
        </p>
        <div role="toolbar" aria-label="run a query on the tree" aria-orientation="horizontal" className={s.chips} onKeyDown={onKey}>
          {QUERIES.map(({ q, label }, i) => (
            <button
              key={q}
              ref={(el) => {
                btns.current[i] = el;
              }}
              type="button"
              tabIndex={i === focus ? 0 : -1}
              onFocus={() => setFocus(i)}
              onClick={() => run(q)}
              aria-pressed={last === q}
              className={q === "reset" ? `${s.chip} ${s.quiet}` : s.chip}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="sr-only" aria-live="polite">
        {announce}
      </div>

      <div className={s.legend} aria-hidden>
        <span>
          <i style={{ background: "var(--ref)" }} />
          ref, link or tid
        </span>
        <span>
          <i style={{ background: "var(--hot)" }} />
          hot, the step now
        </span>
        <span>
          <i style={{ background: "var(--live)" }} />
          live, the answer
        </span>
        <span>
          <i className={s.ring} />
          dead tuple
        </span>
        <span>
          <i style={{ background: "var(--meta)" }} />
          meta, page header
        </span>
      </div>
    </div>
  );
}
