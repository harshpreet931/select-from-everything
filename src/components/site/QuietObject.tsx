"use client";

import { useEffect, useRef } from "react";
import { createQuiet, type Variant } from "./quiet";

/**
 * the small white object on the book-colour field (quiet.ts). it draws its still pose at once, turns only
 * while it is on screen and the tab is visible, and stays still for reduced motion.
 */
export function QuietObject({ variant, label, className }: { variant: Variant; label: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const q = createQuiet(cv, variant);
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let t = 0, t0 = 0, raf = 0, running = false, onScreen = false;

    const tick = (now: number) => {
      q.render(t + (now - t0) / 1000);
      raf = requestAnimationFrame(tick);
    };
    const play = () => {
      if (running || still.matches || !onScreen || document.hidden) return;
      running = true;
      t0 = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      t += (performance.now() - t0) / 1000;
    };
    const redraw = () => {
      q.size();
      q.render(running ? t + (performance.now() - t0) / 1000 : t);
    };
    const onMotion = () => {
      if (still.matches) {
        stop();
        t = 0;
        redraw();
      } else play();
    };
    const onVis = () => (document.hidden ? stop() : play());

    redraw();
    document.fonts?.ready.then(redraw);
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      if (onScreen) play();
      else stop();
    });
    io.observe(cv);
    const ro = new ResizeObserver(redraw);
    ro.observe(cv);
    document.addEventListener("visibilitychange", onVis);
    still.addEventListener("change", onMotion);
    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      still.removeEventListener("change", onMotion);
    };
  }, [variant]);

  return <canvas ref={ref} className={className} role="img" aria-label={label} />;
}
