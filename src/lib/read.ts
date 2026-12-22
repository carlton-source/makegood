import "server-only";
import { Contract, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { cacheLife } from "next/cache";
import type { Campaign, Yours } from "./campaign";
import { CONTRACT_ID, TOKEN } from "./config";
import { type ChainCampaign, type ChainPledge, makegood, server } from "./contract";

const PAGE = 50;

/** Reads a campaign and every pledge straight from the contract. Null if it doesn't exist. */
export async function readCampaign(id: number): Promise<Campaign | null> {
  const client = makegood();
  const tx = await client.campaign({ id });
  if (tx.result.isErr()) return null;
  const c = tx.result.unwrap();
  // Anyone can open a campaign in any token, straight on the contract. This app only speaks for one.
  if (c.token !== TOKEN.contract) return null;
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(c.pledges / PAGE) }, (_, i) => client.pledges({ id, from: i * PAGE, limit: PAGE })),
  );
  const pledges = pages.flatMap((p) => p.result.unwrap());
  return shape(id, c, pledges, (tx.simulation as rpc.Api.SimulateTransactionSuccessResponse).latestLedger);
}

const shape = (id: number, c: ChainCampaign, pledges: ChainPledge[], ledger: number): Campaign => ({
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
  ledger,
  readAt: new Date().toISOString(),
});

const PER_READ = 200; // The most records the network returns at once.
const contract = new Contract(CONTRACT_ID);
const record = (name: "Campaign" | "Pledge", ...ids: number[]) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: contract.address().toScAddress(),
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name), ...ids.map((n) => nativeToScVal(n, { type: "u32" }))]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );

/** Reads records from the contract's storage, as [numbers in the key, value]. Absent ones are left out. */
async function stored<T>(keys: xdr.LedgerKey[]) {
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(keys.length / PER_READ) }, (_, i) => server.getLedgerEntries(...keys.slice(i * PER_READ, (i + 1) * PER_READ))),
  );
  const records = pages.flatMap((p) =>
    p.entries.flatMap(({ key, val }) =>
      key.type === "contractData" && val.type === "contractData" ? [[(scValToNative(key.value.key) as [string, ...number[]]).slice(1) as number[], scValToNative(val.value.val) as T] as const] : [],
    ),
  );
  return { records, ledger: Math.min(...pages.map((p) => p.latestLedger)) };
}

/**
 * Everything an account started, pledged to or gets paid by. The contract keeps no index by
 * person, so this reads every record: two rounds of requests today, more as campaigns add up.
 */
export async function readYours(address: string): Promise<Yours> {
  const campaigns: (readonly [number[], ChainCampaign])[] = [];
  let ledger = 0;
  for (let from = 0; ; from += PER_READ) {
    const page = await stored<ChainCampaign>(Array.from({ length: PER_READ }, (_, i) => record("Campaign", from + i)));
    campaigns.push(...page.records);
    ledger = page.ledger;
    if (page.records.length === 0 || !page.records.some(([[id]]) => id === from + PER_READ - 1)) break;
  }
  const last = Math.max(-1, ...campaigns.map(([[id]]) => id));
  const ours = campaigns.filter(([, c]) => c.token === TOKEN.contract);
  const keys = ours.flatMap(([[id], c]) => Array.from({ length: c.pledges }, (_, n) => record("Pledge", id, n)));
  const { records } = keys.length > 0 ? await stored<ChainPledge>(keys) : { records: [] };

  const lines = new Map<number, ChainPledge[]>();
  for (const [[id, n], p] of records) lines.set(id, Object.assign(lines.get(id) ?? [], { [n]: p }));
  return {
    campaigns: ours
      .map(([[id], c]) => shape(id, c, lines.get(id) ?? [], ledger))
      .filter((c) => c.organiser === address || c.payee === address || c.pledges.some((p) => p.backer === address)),
    // Archived records aren't returned. Say so rather than show a list that looks whole.
    complete: campaigns.length === last + 1 && records.length === keys.length,
  };
}

/** The same read, kept for about a minute so the first screen arrives complete. */
export async function readCampaignCached(id: number) {
  "use cache";
  cacheLife("minutes");
  return readCampaign(id);
}
