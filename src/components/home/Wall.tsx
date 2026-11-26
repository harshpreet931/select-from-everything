"use client";

import Link from "next/link";
import { parts } from "@/content/curriculum";
import { useProgress } from "@/lib/progress";
import { Glyph } from "./Glyph";
import s from "./home.module.css";

/** the whole book as a table of contents: 18 parts, a line-art glyph each, a quiet progress line. */
export function Wall({ available }: { available: string[] }) {
  const progress = useProgress();
  const ready = new Set(available);
  return (
    <ol className={s.wall}>
      {parts.map((p) => {
        const hrefs = p.chapters.map((c) => `/learn/${p.slug}/${c.slug}`);
        const read = hrefs.filter((h) => progress[h]).length;
        const written = hrefs.filter((h) => ready.has(h)).length;
        return (
          <li key={p.slug} className={s.wallItem}>
            <Link href={`/learn/${p.slug}`} className={s.wallLink}>
              <Glyph name={p.glyph} className={`lineart-glyph ${s.wallGlyph}`} />
              <div className="min-w-0 flex-1">
                <div className={s.wallTop}>
                  <span className={s.wallTitle}>{p.title}</span>
                  <span className={s.wallMeta}>
                    {String(p.n).padStart(2, "0")}
                    {", "}
                    {read > 0 ? `${read}/${p.chapters.length} read` : written < p.chapters.length ? `${written}/${p.chapters.length}` : `${p.chapters.length} ch`}
                  </span>
                </div>
                <p className={s.wallBlurb}>{p.blurb}</p>
                {read > 0 && (
                  <div className={s.wallBar}>
                    <span style={{ width: `${(read / p.chapters.length) * 100}%` }} />
                  </div>
                )}
              </div>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
