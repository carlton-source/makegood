import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import site from "@/lib/site.json";

// The link preview and gallery thumbnail: the same sky, bricks and ink as the page.
export const alt = `${site.name}: ${site.thesis}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#1c1a3b";

async function heptaSlab(text: string) {
  const css = await fetch(`https://fonts.googleapis.com/css2?family=Hepta+Slab:wght@800&text=${encodeURIComponent(text)}`).then((r) => r.text());
  const url = /src: url\((.+?)\)/.exec(css)?.[1];
  if (!url) throw new Error("Hepta Slab is missing from the font service");
  return fetch(url).then((r) => r.arrayBuffer());
}

const WIDE = 150;
const TALL = 66;
const DEEP = 15;
const GLAZED = { hi: "#ffd557", lo: "#f8b41a", lit: "#ffeaa3", side: "#b87a08" };
const PLAIN = { hi: "#e68a67", lo: "#d2683f", lit: "#f2b196", side: "#8d3c1f" };

/** One brick with its top and its end, lit from the high left like every brick on the page. */
function brick(x: number, y: number, c: typeof GLAZED, fill: string) {
  const [r, b] = [x + WIDE, y + TALL];
  return `<path d="M${x} ${y}l${DEEP} -${DEEP}h${WIDE}l-${DEEP} ${DEEP}z" fill="${c.lit}"/><path d="M${r} ${y}l${DEEP} -${DEEP}v${TALL}l-${DEEP} ${DEEP}z" fill="${c.side}"/>
    <rect x="${x}" y="${y}" width="${WIDE}" height="${TALL}" fill="url(#${fill})" stroke="#d3cbb8" stroke-width="2"/><path d="M${x + 2} ${b - 3}V${y + 2.5}H${r - 2}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.5"/><path d="M${x + 2} ${b - 3}H${r - 2.5}V${y + 3}" fill="none" stroke="#461900" stroke-opacity=".28" stroke-width="3"/>`;
}

function wall() {
  const base = 262;
  const row = (n: number, from: number, laid: number, c: typeof GLAZED, fill: string) => Array.from({ length: laid }, (_, i) => brick(from + i * WIDE, base - (n + 1) * TALL, c, fill)).join("");
  const plan = [2, 3].flatMap((n) => Array.from({ length: 9 }, (_, i) => `<rect x="${(n % 2 ? -75 : 0) + i * WIDE + 3}" y="${base - (n + 1) * TALL + 3}" width="${WIDE - 6}" height="${TALL - 6}"/>`)).join("");
  const shades = [["g", GLAZED], ["p", PLAIN]] as const;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="290" viewBox="0 0 1200 290"><defs>${shades.map(([id, c]) => `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${c.hi}"/><stop offset="1" stop-color="${c.lo}"/></linearGradient>`).join("")}</defs>
    <g fill="rgba(255,255,255,0.2)" stroke="rgba(28,26,59,0.3)" stroke-width="2" stroke-dasharray="7 6">${plan}</g>${row(0, 0, 8, GLAZED, "g")}${row(1, -75, 9, GLAZED, "g")}${row(2, 0, 4, PLAIN, "p")}<rect y="${base}" width="1200" height="28" fill="#245a39"/></svg>`;
}

export default async function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "linear-gradient(#9ac8ee, #d8ecf6)", color: INK }}>
        <div style={{ display: "flex", flexDirection: "column", padding: "44px 60px 0" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 34 }}>
            <img alt="" width={56} height={56} style={{ marginRight: 14 }} src={`data:image/svg+xml;base64,${(await readFile(join(process.cwd(), "src/app/icon.svg"))).toString("base64")}`} />
            {site.name}
          </div>
          <div style={{ fontSize: 66, lineHeight: 1.08, marginTop: 16, letterSpacing: -2, maxWidth: 1040, textShadow: "4px 4px 0 #7fb0d8" }}>{site.thesis}</div>
        </div>
        <img alt="" width={1200} height={290} src={`data:image/svg+xml;base64,${Buffer.from(wall()).toString("base64")}`} />
      </div>
    ),
    { ...size, fonts: [{ name: "Hepta Slab", data: await heptaSlab(site.name + site.thesis), weight: 800 }] },
  );
}
