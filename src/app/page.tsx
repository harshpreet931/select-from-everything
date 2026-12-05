import type { Metadata } from "next";
import Link from "next/link";
import { Descent } from "@/components/home/Descent";
import { Hero } from "@/components/home/Hero";
import { Wall } from "@/components/home/Wall";
import { Footer } from "@/components/site/Footer";
import { availableHrefs } from "@/lib/content";
import { totalChapters, parts } from "@/content/curriculum";
import { JsonLd } from "@/components/seo/JsonLd";
import { homeDescription, homeJsonLd, homeSocial, homeTitle, pageMeta } from "@/lib/seo";
import s from "@/components/home/home.module.css";

export const metadata: Metadata = pageMeta({ path: "/", title: homeTitle, absolute: true, description: homeDescription, social: homeSocial });

const rules: [string, React.ReactNode][] = [
  ["queries", "real. every snippet runs on postgres 18.6, right here in your browser."],
  ["figures", "they move. step them, slide them, break them."],
  ["internals", "every page, tuple and WAL record you see was captured from a real server."],
  ["depth", "from your first SELECT to the bytes on disk, in one voice."],
  ["price", "free. MIT licensed. no account, no ads, no tracking."],
];

export default function Home() {
  return (
    <>
      <main id="main">
        <JsonLd data={homeJsonLd()} />
        <Hero />
        <Descent />

        <section className={s.section} aria-labelledby="book-title">
          <h2 id="book-title" className={s.h2}>
            the whole book
          </h2>
          <p className={s.sub}>
            {parts.length} parts, {totalChapters} chapters. read it in order, or jump to whatever you&apos;re stuck on. your
            progress stays in your browser.
          </p>
          <Wall available={availableHrefs()} />
        </section>

        <section className={s.section} aria-labelledby="rules-title">
          <h2 id="rules-title" className={s.h2}>
            the house rules
          </h2>
          <p className={s.sub}>what every page here promises.</p>
          <dl className={s.rules}>
            {rules.map(([k, v]) => (
              <div key={k} className={s.rule}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className={s.endActs}>
            <Link href="/learn/start/what-is-a-database" className={`${s.btn} ${s.solid}`}>
              start at the top
            </Link>
            <Link href="/learn/basics/logical-order" className={s.btn}>
              or jump to the best picture in SQL
            </Link>
          </div>
        </section>

      </main>
      <Footer />
    </>
  );
}
