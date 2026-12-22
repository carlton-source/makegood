import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";
import { CampaignLive } from "@/components/campaign-live";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { readCampaign } from "@/lib/read";
import site from "@/lib/site.json";

type Props = { params: Promise<{ id: string }> };

const load = cache(async (id: string) => {
  await io(); // Read fresh on every visit, never at build time.
  return /^\d{1,9}$/.test(id) ? readCampaign(Number(id)) : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await load((await params).id);
  if (!c) return { title: `No such campaign · ${site.name}` };
  // Setting these here replaces the site-wide ones, so the image has to be named again.
  const card = { title: `${c.title} · ${site.name}`, description: site.thesis, images: ["/opengraph-image"] };
  return { title: card.title, description: card.description, openGraph: { ...card, type: "website" }, twitter: { ...card, card: "summary_large_image" } };
}

export default function CampaignPage({ params }: Props) {
  return (
    <>
      <Header />
      <main>
        <Suspense fallback={<Reading />}>
          <Loaded params={params} />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}

async function Loaded({ params }: Props) {
  const c = await load((await params).id);
  if (!c) notFound();
  return <CampaignLive initial={c} suggested="50" />;
}

/** Shaped like the page it becomes, so nothing jumps. */
function Reading() {
  return (
    <div role="status" className="px-4 pt-2 pb-8 sm:px-8">
      <p className="font-display text-display font-extrabold">Reading the wall…</p>
      <p className="mt-4 text-text-muted">Straight from the contract on Stellar testnet.</p>
      <div className="mt-6 h-svh" />
    </div>
  );
}
