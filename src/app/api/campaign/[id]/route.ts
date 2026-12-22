import { encode } from "@/lib/campaign";
import { readCampaign } from "@/lib/read";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) return Response.json({ error: "There is no campaign with this number." }, { status: 404 });
  try {
    const campaign = await readCampaign(Number(id));
    if (!campaign) return Response.json({ error: "There is no campaign with this number." }, { status: 404 });
    return new Response(encode(campaign), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Stellar testnet didn't answer. Try again in a moment." }, { status: 502 });
  }
}
