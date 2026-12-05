import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ogSize } from "@/lib/og";

// the home share card is the hero itself: the object on the book colour, the title split around it.
// it is a still rendered from the live engine (components/site/quiet.ts) in a browser, so it shows the real
// drawing, fonts and grain. re-render it when the hero changes. part and chapter cards stay generated (lib/og).
export const alt = "select * from everything: sql, all the way down. a filing cabinet with one drawer open and a page lifted out, tab 42";
export const size = ogSize;
export const contentType = "image/jpeg";
export const dynamic = "force-static";

export default async function Image() {
  const jpg = await readFile(join(process.cwd(), "src/assets/og/home.jpg"));
  return new Response(new Uint8Array(jpg), { headers: { "content-type": "image/jpeg" } });
}
