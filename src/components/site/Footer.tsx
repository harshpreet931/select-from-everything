import Link from "next/link";
import { site } from "@/lib/site";
import { Series } from "@/components/site/Series";
import { QuietObject } from "@/components/site/QuietObject";
import q from "./quiet.module.css";
import s from "./floor.module.css";

/**
 * calm paper above (author, nav, colophon, the sibling book), then the floor: the cabinet the home page
 * opens on, its drawer shut. the same book-colour field. that's everything.
 */
export function Footer() {
  return (
    <footer className="mt-[clamp(96px,14vw,180px)] border-t border-line">
      <div className="mx-auto max-w-[1120px] px-[var(--gutter)] pt-14">
        <div className="grid grid-cols-1 items-start gap-x-12 gap-y-5 min-[760px]:grid-cols-[minmax(0,1fr)_auto] min-[760px]:items-end">
          <div>
            <p className="m-0 font-title text-[1.6rem] leading-[1.15] tracking-[-0.012em] text-hi">
              <span className="font-mono text-[0.56em] tracking-[-0.01em] whitespace-pre text-mute">select * from </span>everything, by{" "}
              <a href={site.author.url} className="link" target="_blank" rel="noreferrer">
                {site.author.short}
              </a>
            </p>
            <p className="mt-2 mb-0 font-body text-15 leading-[1.55] text-mute italic">
              written and drawn by{" "}
              <a href={site.author.url} className="link not-italic" target="_blank" rel="noreferrer">
                {site.author.name}
              </a>
              . more of my work at{" "}
              <a href={site.author.url} className="link not-italic" target="_blank" rel="noreferrer">
                {site.author.domain}
              </a>
              .
            </p>
          </div>
          <nav
            className="flex flex-wrap gap-x-[22px] font-ui text-14 leading-none font-[450] [&>a]:inline-flex [&>a]:min-h-10 [&>a]:items-center"
            aria-label="footer"
          >
            <Link href="/learn" className="link">
              contents
            </Link>
            <Link href="/glossary" className="link">
              glossary
            </Link>
            <Link href="/play" className="link">
              play
            </Link>
            <a href={site.repo} className="link" target="_blank" rel="noreferrer">
              source
            </a>
            <a href={site.author.url} className="link" target="_blank" rel="noreferrer">
              {site.author.domain}
            </a>
          </nav>
        </div>
        <div className="mt-9 grid grid-cols-1 items-start gap-x-12 gap-y-4 border-t border-line pt-6 font-ui text-14 leading-[1.7] text-mute min-[760px]:grid-cols-[minmax(0,1fr)_auto]">
          <p className="m-0 max-w-[44rem]">
            MIT licensed and open source,{" "}
            <a href={site.repo} className="link" target="_blank" rel="noreferrer">
              the source is on github
            </a>
            . set in Redaction, Piazzolla, Geist, Geist Mono, Geist Pixel and Departure Mono, all under the SIL open font licence.
            every query runs on {site.pg.engine}, compiled to webassembly. made by {site.author.short} after one too many &ldquo;why
            isn&apos;t my index used&rdquo; afternoons.
          </p>
          <Series />
        </div>
      </div>
      <div className={`${q.field} ${s.floor}`} aria-hidden>
        <div className={q.line}>
          <span className={`${q.word} ${q.l}`}>that&apos;s</span>
          <QuietObject variant="floor" className={`${q.obj} ${s.obj}`} label="the filing cabinet, every drawer shut" />
          <span className={`${q.word} ${q.r}`}>everything</span>
        </div>
        <span className={`${q.tick} ${s.tl}`}>block 0, slot 1</span>
        <span className={`${q.tick} ${s.tr}`}>the bottom of the heap file</span>
      </div>
    </footer>
  );
}
