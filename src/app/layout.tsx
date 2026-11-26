import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Script from "next/script";
import "./globals.css";
import { Bar } from "@/components/site/Bar";
import { Search } from "@/components/site/Search";
import { themeScript } from "@/lib/theme-script";
import { site } from "@/lib/site";
import { posthogScript } from "@/lib/analytics";
import { homeDescription } from "@/lib/seo";

// lit instruments type, all SIL OFL 1.1 and self-hosted from src/fonts (each folder has its OFL.txt).
// next/font sets --nf-*; globals.css turns them into the public stacks --font-title, --font-body ...
const title = localFont({
  src: "../fonts/redaction/Redaction-400-normal.woff2",
  weight: "400",
  variable: "--nf-title",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});
const titleEroded = localFont({
  src: "../fonts/redaction-20/Redaction20-400-normal.woff2",
  weight: "400",
  variable: "--nf-title-eroded",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});
const body = localFont({
  src: [
    { path: "../fonts/piazzolla/Piazzolla-100-900-normal.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/piazzolla/Piazzolla-100-900-italic.woff2", weight: "100 900", style: "italic" },
  ],
  variable: "--nf-body",
  display: "swap",
  // next/font measures one fallback for both styles, so the italic ledes wrapped differently on swap.
  // globals.css defines "sfe body fallback" with a measured size-adjust per style instead.
  adjustFontFallback: false,
  fallback: ["sfe body fallback"],
});
const ui = localFont({
  src: "../fonts/geist/geist-normal.woff2",
  weight: "100 900",
  variable: "--nf-ui",
  display: "swap",
});
const mono = localFont({
  src: [
    { path: "../fonts/geist-mono/geist-mono-normal.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/geist-mono/geist-mono-italic.woff2", weight: "100 900", style: "italic" },
  ],
  variable: "--nf-mono",
  display: "swap",
  adjustFontFallback: false,
});
const pixel = localFont({
  src: "../fonts/geist-pixel/geist-pixel-normal.woff2",
  weight: "400",
  variable: "--nf-pixel",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});
const addr = localFont({
  src: "../fonts/departure-mono/DepartureMono-Regular.woff2",
  weight: "400",
  variable: "--nf-addr",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});
// the faces above are latin subsets with no arrows or comparison signs. these two carry just those
// glyphs (from upstream geist, OFL), limited by unicode-range, and sit first in every stack in globals.css,
// so an arrow in prose, a label or code is geist's and never a system face. ~2kb each, so preloaded.
// next/font reads these options statically, so the range is written out in both (keep them the same).
const sym = localFont({
  src: "../fonts/geist/geist-symbols.woff2",
  weight: "100 900",
  variable: "--nf-sym",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+2190-2195, U+21B5, U+21E7, U+2260, U+2264-2265, U+23CE, U+25B6, U+25C0" }],
});
const symMono = localFont({
  src: "../fonts/geist-mono/geist-mono-symbols.woff2",
  weight: "100 900",
  variable: "--nf-sym-mono",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+2190-2195, U+21B5, U+21E7, U+2260, U+2264-2265, U+23CE, U+25B6, U+25C0" }],
});
const faces = [title, titleEroded, body, ui, mono, pixel, addr, sym, symMono].map((f) => f.variable).join(" ");

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `learn sql and databases, visually · ${site.name}`, template: `%s · ${site.name}` },
  description: homeDescription,
  keywords: [
    "learn sql", "sql tutorial", "postgres tutorial", "postgresql", "sql visualized", "database internals", "explain analyze",
    "sql joins", "window functions", "database indexes", "mvcc", "isolation levels", "write-ahead log", "sql interview",
  ],
  category: "education",
  // google search console: the domain property on harshpreet.com verifies every subdomain by dns.
  // pages build their own openGraph and twitter with pageMeta (lib/seo): next merges these shallowly
  openGraph: {
    type: "website",
    siteName: site.name,
    locale: "en_US",
    title: site.name,
    description: site.description,
    url: "/",
  },
  twitter: { card: "summary_large_image", title: site.name, description: site.description },
  authors: [{ name: site.author.name, url: site.author.url }],
  creator: site.author.name,
  publisher: site.author.name,
  applicationName: site.name,
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6f2" },
    { media: "(prefers-color-scheme: dark)", color: "#161513" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={faces}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <a
          href="#main"
          className="fixed top-2 left-2 z-[70] -translate-y-20 rounded-sm bg-hi px-3 py-2 text-14 text-bg focus-visible:translate-y-0"
        >
          skip to content
        </a>
        <Bar />
        {children}
        <Search />
        <Script id="posthog" strategy="afterInteractive" dangerouslySetInnerHTML={{ __html: posthogScript }} />
      </body>
    </html>
  );
}
