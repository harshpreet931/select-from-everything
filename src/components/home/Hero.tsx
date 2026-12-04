"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { flat } from "@/content/curriculum";
import { readLast } from "@/lib/progress";
import { QuietObject } from "@/components/site/QuietObject";
import q from "@/components/site/quiet.module.css";
import s from "./home.module.css";

/**
 * the title page: a flat book-colour field and one small object on it. a filing cabinet: a drawer slides
 * open, one page lifts out with an amber tab, 42, and the drawer closes. the title is split around it.
 */
export function Hero() {
  const [last, setLast] = useState<(typeof flat)[number] | null>(null);
  useEffect(() => {
    const href = readLast();
    setLast(flat.find((c) => c.href === href) ?? null);
  }, []);

  return (
    <section id="home-hero" className={`${q.field} ${s.hero}`} aria-labelledby="home-title">
      <h1 id="home-title" className="sr-only">
        sql, all the way down
      </h1>
      <div className={s.heroStage}>
        <div className={q.line} aria-hidden>
          <span className={`${q.word} ${q.l}`}>select</span>
          <QuietObject
            variant="hero"
            className={`${q.obj} ${s.heroObj}`}
            label="a filing cabinet turning slowly, one drawer open, one page lifted out with an amber tab: 42"
          />
          <span className={`${q.word} ${q.r}`}>from everything</span>
        </div>
      </div>
      <div className={s.heroFoot}>
        <div>
          <p className={s.heroLede}>
            a free book that draws sql instead of describing it, from a single <code>SELECT</code> to the planner and the
            pages on disk, on a real postgres in your browser.
          </p>
          {last && (
            <p className={s.heroCont}>
              <Link href={last.href}>continue: {last.title}</Link>
            </p>
          )}
        </div>
        <div className={s.heroActs}>
          <Link href={flat[0].href} className={`${s.btn} ${s.solid}`}>
            start at the top
          </Link>
          <Link href="/learn" className={s.btn}>
            open the contents
          </Link>
        </div>
      </div>
    </section>
  );
}
