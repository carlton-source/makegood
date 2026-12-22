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

function Course({ offset, laid, color }: { offset: boolean; laid: number; color: string }) {
  return (
    <div style={{ display: "flex", height: 62, marginLeft: offset ? -75 : 0 }}>
      {Array.from({ length: 9 }, (_, i) => (
        <div
          key={i}
          style={{
            width: 146,
            margin: 2,
            borderRadius: 3,
            flexShrink: 0,
            background: i < laid ? color : "rgba(255,255,255,0.18)",
            border: i < laid ? "none" : "2px dashed rgba(28,26,59,0.3)",
          }}
        />
      ))}
    </div>
  );
}

export default async function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: site.themeColor, color: INK }}>
        <div style={{ display: "flex", flexDirection: "column", padding: "48px 60px 0" }}>
          <div style={{ fontSize: 34 }}>{site.name}</div>
          <div style={{ fontSize: 66, lineHeight: 1.08, marginTop: 20, letterSpacing: -2, maxWidth: 1040 }}>{site.thesis}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <Course offset laid={0} color="" />
          <Course offset={false} laid={5} color="#e07c58" />
          <Course offset laid={9} color="#ffc93c" />
          <div style={{ height: 22, background: "#245a39" }} />
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Hepta Slab", data: await heptaSlab(site.name + site.thesis), weight: 800 }] },
  );
}
