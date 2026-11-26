"use client";

import { useCallback, useEffect, useRef } from "react";
import type { Pt } from "./dots";
import { useReducedMotion } from "./motion";

// motion for dot fields. every animation here explains a step the reader asked for (a click,
// a key, play); none runs on its own. the static frame is the server's render, so a dot that
// animates always animates *to* the state already in the DOM: interrupt it (cancel) and the
// figure is simply in its final state. offscreen or in a hidden tab nothing plays.
// prefers-reduced-motion keeps the state changes (colour, opacity, fill draining) and drops the
// travel: no comet, no stagger wave, no scale.
//
//   const m = useDotMotion<HTMLDivElement>();
//   <div ref={m.ref}> <svg data-comet .../> ... </div>
//   useEffect(() => { m.light(m.q('[data-g="t7"]')); m.comet(points, { tone: "hot" }) }, [step]);
//
// four verbs:
//   light(els)   dots light in: a wave from 0 to their own opacity (and a small scale-up)
//   drain(els)   rings that were dots: the fill drains out, the outline stays (dead)
//   comet(pts)   a bright head with a short tail runs along a path of points (px, host svg)
//   pulse(els)   a slow opacity pulse while something waits (a lock wait); stops on cancel
// `steps: true` (or ease "steps") makes it hop dot to dot instead of gliding.

export type MotionOpts = { stagger?: number; dur?: number; delay?: number; steps?: boolean; order?: "dom" | "step" | "x" | "y" };
export type CometOpts = { tone?: string; dur?: number; tail?: number; r?: number; steps?: boolean; delay?: number; host?: SVGSVGElement | null };

const EASE = "cubic-bezier(0.2, 0, 0, 1)";

export function useDotMotion<T extends Element = SVGSVGElement>() {
  const ref = useRef<T>(null);
  const anims = useRef<Animation[]>([]);
  const frames = useRef<Set<number>>(new Set());
  const nodes = useRef<Set<Element>>(new Set());
  const seen = useRef(true);
  const reduce = useReducedMotion();
  const reduceRef = useRef(reduce);
  reduceRef.current = reduce;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => {
      seen.current = e.isIntersecting;
      if (!e.isIntersecting) stopAll();
    });
    io.observe(el);
    const vis = () => document.visibilityState === "hidden" && stopAll();
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
      stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopAll() {
    anims.current.forEach((a) => a.cancel());
    anims.current = [];
    frames.current.forEach((f) => cancelAnimationFrame(f));
    frames.current.clear();
    nodes.current.forEach((n) => n.remove());
    nodes.current.clear();
  }

  const ok = () => seen.current && typeof document !== "undefined" && document.visibilityState === "visible" && typeof Element !== "undefined" && "animate" in Element.prototype;

  const sort = (els: Element[], order: MotionOpts["order"]) => {
    if (!order || order === "dom") return els;
    const n = (e: Element, a: string) => Number(e.getAttribute(a) ?? 0);
    if (order === "step") return [...els].sort((a, b) => n(a, "data-step") - n(b, "data-step"));
    const k = order === "x" ? "cx" : "cy";
    return [...els].sort((a, b) => n(a, k) - n(b, k) || n(a, order === "x" ? "cy" : "cx") - n(b, order === "x" ? "cy" : "cx"));
  };

  const run = (el: Element, kf: Keyframe[], o: KeyframeAnimationOptions) => {
    const a = el.animate(kf, o);
    anims.current.push(a);
    a.onfinish = a.oncancel = () => {
      anims.current = anims.current.filter((x) => x !== a);
    };
    return a;
  };

  /** dots light in, in order, to the opacity they already have */
  const light = useCallback((els: Element[], o: MotionOpts = {}) => {
    if (!ok() || !els.length) return;
    const r = reduceRef.current;
    const { stagger = 16, dur = 420, delay = 0, steps } = o;
    sort(els, o.order ?? "dom").forEach((el, i) => {
      const kf: Keyframe[] = r ? [{ opacity: 0.15 }, {}] : [{ opacity: 0, transform: "scale(0.3)" }, {}];
      run(el, kf, { duration: r ? 240 : dur, delay: r ? 0 : delay + i * stagger, easing: steps ? "steps(4, end)" : EASE, fill: "backwards" });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** dots that are now rings: their fill drains out, the outline stays */
  const drain = useCallback((els: Element[], o: MotionOpts = {}) => {
    if (!ok() || !els.length) return;
    const r = reduceRef.current;
    const { stagger = 24, dur = 700, delay = 0, steps } = o;
    sort(els, o.order ?? "dom").forEach((el, i) => {
      run(el, [{ fillOpacity: 1 }, { fillOpacity: 0.85, offset: 0.25 }, {}], { duration: dur, delay: r ? 0 : delay + i * stagger, easing: steps ? "steps(5, end)" : "ease-in", fill: "backwards" });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** a slow pulse: something is waiting. runs until cancel() or the next step */
  const pulse = useCallback((els: Element[], o: { dur?: number } = {}) => {
    if (!ok() || !els.length || reduceRef.current) return;
    els.forEach((el) => run(el, [{ opacity: 1 }, { opacity: 0.32 }, { opacity: 1 }], { duration: o.dur ?? 1500, iterations: Infinity, easing: "ease-in-out" }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** a bright head with a fading tail along pts (px in the host svg's user space) */
  const comet = useCallback((pts: readonly Pt[], o: CometOpts = {}) => {
    if (!ok() || reduceRef.current || pts.length < 2) return;
    const host = o.host ?? (ref.current instanceof SVGSVGElement ? ref.current : (ref.current?.querySelector("svg[data-comet], svg.df") as SVGSVGElement | null));
    if (!host) return;
    const NS = "http://www.w3.org/2000/svg";
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "df-comet df-lit");
    g.setAttribute("pointer-events", "none");
    const tail = o.tail ?? 7;
    const r = o.r ?? 3.4;
    const fill = `var(--${o.tone ?? "hot"})`;
    const dots: SVGCircleElement[] = [];
    for (let i = 0; i <= tail; i++) {
      const c = document.createElementNS(NS, "circle");
      c.setAttribute("r", String(i === 0 ? r : Math.max(0.6, r * (1 - i / (tail + 1)) * 0.8)));
      c.setAttribute("fill", fill);
      c.setAttribute("opacity", String(i === 0 ? 1 : 0.75 * (1 - i / (tail + 1))));
      c.setAttribute("cx", String(pts[0][0]));
      c.setAttribute("cy", String(pts[0][1]));
      g.appendChild(c);
      dots.push(c);
    }
    host.appendChild(g);
    nodes.current.add(g);
    // arc length table
    const L: number[] = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = L[L.length - 1] || 1;
    const atLen = (d: number): Pt => {
      if (o.steps) {
        // hop: snap to the nearest point at or before d
        let i = 0;
        while (i < L.length - 1 && L[i + 1] <= d) i++;
        return pts[i];
      }
      let i = 1;
      while (i < L.length - 1 && L[i] < d) i++;
      const f = (d - L[i - 1]) / (L[i] - L[i - 1] || 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
    };
    const dur = o.dur ?? Math.min(1400, Math.max(420, total * 2.2));
    const gap = Math.max(3, r * 1.25);
    const t0 = performance.now() + (o.delay ?? 0);
    const tick = (now: number) => {
      frames.current.delete(id);
      const t = Math.min(1, Math.max(0, (now - t0) / dur));
      // ease out: fast start, settle on the target
      const e = 1 - Math.pow(1 - t, 2.2);
      const d = e * total;
      dots.forEach((c, i) => {
        const [x, y] = atLen(Math.max(0, d - i * gap));
        c.setAttribute("cx", x.toFixed(2));
        c.setAttribute("cy", y.toFixed(2));
      });
      if (t < 1) {
        id = requestAnimationFrame(tick);
        frames.current.add(id);
      } else {
        // the head lands, the tail catches up and fades
        const a = g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" });
        a.onfinish = () => {
          g.remove();
          nodes.current.delete(g);
        };
      }
    };
    let id = requestAnimationFrame(tick);
    frames.current.add(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** elements under the root matching a selector */
  const q = useCallback((sel: string): Element[] => (ref.current ? [...ref.current.querySelectorAll(sel)] : []), []);

  return { ref, light, drain, pulse, comet, q, cancel: stopAll, reduce };
}

/** the previous value of something, from the last render (undefined on the first) */
export function usePrevious<T>(v: T): T | undefined {
  const r = useRef<{ v: T } | undefined>(undefined);
  const prev = r.current?.v;
  useEffect(() => {
    r.current = { v };
  });
  return prev;
}
