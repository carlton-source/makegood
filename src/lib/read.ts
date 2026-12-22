import "server-only";
import { rpc } from "@stellar/stellar-sdk";
import { cacheLife } from "next/cache";
import type { Campaign } from "./campaign";
import { makegood } from "./contract";

const PAGE = 50;

/** Reads a campaign and every pledge straight from the contract. Null if it doesn't exist. */
export async function readCampaign(id: number): Promise<Campaign | null> {
  const client = makegood();
  const tx = await client.campaign({ id });
  if (tx.result.isErr()) return null;
  const c = tx.result.unwrap();
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(c.pledges / PAGE) }, (_, i) => client.pledges({ id, from: i * PAGE, limit: PAGE })),
  );
  const pledges = pages.flatMap((p) => p.result.unwrap());
  return {
    id,
    title: c.title,
    organiser: c.organiser,
    payee: c.payee,
    target: c.target,
    early: c.early_cap,
    bonusBps: c.bonus_bps,
    pledged: c.pledged,
    deadline: Number(c.deadline),
    settled: c.settled,
    pledges: pledges.map((p, n) => ({ n: n + 1, ...p })),
    ledger: (tx.simulation as rpc.Api.SimulateTransactionSuccessResponse).latestLedger,
    readAt: new Date().toISOString(),
  };
}

/** The same read, kept for about a minute so the first screen arrives complete. */
export async function readCampaignCached(id: number) {
  "use cache";
  cacheLife("minutes");
  return readCampaign(id);
}
