"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { flat } from "@/content/curriculum";
import { readLast } from "@/lib/progress";
import { TreeField } from "./TreeField";
import s from "./home.module.css";

/** the title page: the book on the left, its instrument on the right (under it on phones) */
export function Hero() {
  const [last, setLast] = useState<(typeof flat)[number] | null>(null);
  useEffect(() => {
    const href = readLast();
    setLast(flat.find((c) => c.href === href) ?? null);
  }, []);

  return (
    <section className={s.hero} aria-labelledby="home-title">
      <div className={s.titleCol}>
        <h1 id="home-title" className={s.h1}>
          sql, all the way down
        </h1>
        <p className={s.byline}>
          a visual guide to sql, by{" "}
          <a href="https://harshpreet.com" className={s.link} target="_blank" rel="noreferrer">
            harshpreet
          </a>
        </p>
        <p className={s.lede}>
          a free, visual book about SQL and the database underneath it. from your first <code className={s.code}>SELECT</code>{" "}
          to the bytes on disk, on a real postgres running in your browser.
        </p>
        <div className={s.acts}>
          <Link href={flat[0].href} className={`${s.btn} ${s.solid}`}>
            start at the top
          </Link>
          <Link href="/learn" className={s.btn}>
            open the contents
          </Link>
        </div>
        <p className={s.cont}>
          {last ? (
            <Link href={last.href} className={s.link}>
              continue: {last.title}
            </Link>
          ) : (
            <>or scroll, and follow one query all the way down.</>
          )}
        </p>
      </div>
      <TreeField />
    </section>
  );
}
