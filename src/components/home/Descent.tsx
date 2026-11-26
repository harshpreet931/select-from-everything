"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { site } from "@/lib/site";
import descent from "./descent.json";
import { DotGlyph } from "./DotGlyph";
import { layers } from "./layers";
import s from "./home.module.css";

/**
 * one query, followed all the way down. left, the story, one layer per screen, each with a small
 * dot illustration that lights once as you reach it. right, a sticky lit panel that shows the real
 * artefact for the depth you've scrolled to. on phones, each layer carries its own panel.
 * nothing here moves: the panel crossfades, the glyphs change colour.
 */
export function Descent() {
  const [active, setActive] = useState(0);
  const marks = useRef<(HTMLElement | null)[]>([]);

  // the active layer is the last one whose top has crossed the middle of the screen.
  // computed from positions (not just intersection events) so jumps and fast scrolls land right.
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const mid = window.innerHeight / 2;
      let cur = 0;
      marks.current.forEach((m, i) => {
        if (m && m.getBoundingClientRect().top < mid) cur = i;
      });
      setActive(cur);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  // glyphs below the fold start unlit and light up once, as they come into view.
  // the server draws them lit, so without js (or above the fold) they are simply on.
  useEffect(() => {
    const glyphs = marks.current.map((m) => m?.querySelector<SVGSVGElement>("svg[data-glyph]")).filter(Boolean) as SVGSVGElement[];
    const below = glyphs.filter((g) => g.getBoundingClientRect().top > window.innerHeight);
    below.forEach((g) => g.setAttribute("data-dim", ""));
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          en.target.removeAttribute("data-dim");
          io.unobserve(en.target);
        }
      },
      { rootMargin: "0px 0px -22% 0px" },
    );
    below.forEach((g) => io.observe(g));
    return () => io.disconnect();
  }, []);

  return (
    <section className={s.section} aria-labelledby="descent-title">
      <h2 id="descent-title" className={s.h2}>
        one query, all the way down
      </h2>
      <p className={s.sub}>
        what actually happens when you run <code className={s.code}>{descent.query.replace(/;$/, "")}</code>. every artefact
        below is real output from postgres {site.pg.version}, made by the command printed above it.
      </p>

      <div className={s.descent}>
        <div>
          {layers.map((l, i) => (
            <article
              key={l.id}
              ref={(el) => {
                marks.current[i] = el;
              }}
              data-layer={i}
              className={s.layer}
            >
              <div className={s.layerHead}>
                <DotGlyph name={l.id} />
                <div>
                  <h3 className={s.h3}>{l.title}</h3>
                  <p className={s.depth}>
                    depth {String(i).padStart(2, "0")} of {String(layers.length - 1).padStart(2, "0")}
                  </p>
                </div>
              </div>
              <p className={s.layerText}>{l.text}</p>
              <Link href={l.href} className={`${s.link} ${s.readLink}`}>
                read: {l.linkLabel}
              </Link>
              <div className={s.stageInline}>{l.stage}</div>
            </article>
          ))}
        </div>

        <div className={s.stageCol}>
          <div className={s.stageSticky}>
            <div className={s.stageHead}>
              <span>
                depth <b>{active}</b>, {layers[active].title}
              </span>
              <Ruler active={active} />
            </div>
            <div className={s.stage}>
              {layers.map((l, i) => (
                <div
                  key={l.id}
                  aria-hidden={i !== active}
                  className={s.stagePane}
                  style={{ opacity: i === active ? 1 : 0, pointerEvents: i === active ? "auto" : "none" }}
                >
                  {l.stage}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** the depth gauge: one dot per layer, lit up to where you are */
function Ruler({ active }: { active: number }) {
  return (
    <div className={s.ruler} aria-hidden>
      {layers.map((l, i) => (
        <i key={l.id} data-s={i === active ? "now" : i < active ? "past" : "next"} />
      ))}
    </div>
  );
}
