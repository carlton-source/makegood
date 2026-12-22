import { StrKey } from "@stellar/stellar-sdk";
import { encode } from "@/lib/campaign";
import { readYours } from "@/lib/read";

export async function GET(_: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!StrKey.isValidEd25519PublicKey(address)) return Response.json({ error: "That isn't a Stellar address." }, { status: 400 });
  try {
    return new Response(encode(await readYours(address)), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Stellar testnet didn't answer. Try again in a moment." }, { status: 502 });
  }
}
