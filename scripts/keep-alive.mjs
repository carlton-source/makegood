// Stellar archives contract storage that nobody pays to keep. This pays: it tops up the
// contract, every campaign and every pledge so they stay live for DAYS more days.
//
//   node scripts/keep-alive.mjs [days]
//
// Anyone can run it. It makes a free testnet account, so it needs no keys or secrets.
import { readFileSync } from "node:fs";
import { Contract, Keypair, Networks, Operation, SorobanDataBuilder, TransactionBuilder, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";

const DAYS = Number(process.argv[2] ?? 14);
if (!(DAYS > 0 && DAYS <= 30)) throw new Error("usage: node scripts/keep-alive.mjs [days, 1 to 30]");
const LEDGERS_PER_DAY = 17_280; // one every 5 seconds
const goal = Math.round(DAYS * LEDGERS_PER_DAY);
// Rent for the contract's code is large enough that a longer step would overflow a
// transaction's 32-bit fee, so the code is extended a bit at a time.
const CODE_STEP = Math.round(0.5 * LEDGERS_PER_DAY);

const { contractId, wasmHash, asset } = JSON.parse(readFileSync(new URL("../deployments/testnet.json", import.meta.url), "utf8"));
const server = new rpc.Server("https://soroban-testnet.stellar.org");
const payer = Keypair.random();
await server.fundAddress(payer.publicKey());

const contract = new Contract(contractId);
const stored = (owner, name, ...parts) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Contract(owner).address().toScAddress(),
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name), ...parts]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
const dataKey = (name, ...ids) => stored(contractId, name, ...ids.map((n) => nativeToScVal(n, { type: "u32" })));
// The money itself: how much of the asset the contract holds.
const balance = stored(asset, "Balance", contract.address().toScVal());
const instance = contract.getFootprint();
const code = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(wasmHash, "hex") }));

/** Ledgers each entry has left. Entries that don't exist are left out. */
async function remaining(keys) {
  const found = [];
  for (let i = 0; i < keys.length; i += 200) {
    const { entries, latestLedger } = await server.getLedgerEntries(...keys.slice(i, i + 200));
    found.push(...entries.map((e) => ({ key: e.key, left: e.liveUntilLedgerSeq - latestLedger })));
  }
  return found;
}

let spent = 0n;
async function extend(keys, extendTo) {
  const draft = new TransactionBuilder(await server.getAccount(payer.publicKey()), { fee: "1000", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.extendFootprintTtl({ extendTo }))
    .setSorobanData(new SorobanDataBuilder().setReadOnly(keys).build())
    .setTimeout(120)
    .build();
  const tx = await server.prepareTransaction(draft);
  tx.sign(payer);
  const sent = await server.sendTransaction(tx);
  if (sent.status !== "PENDING") throw new Error(`refused: ${sent.status}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 40 });
  if (done.status !== "SUCCESS") throw new Error(`${done.status} ${sent.hash}`);
  spent += BigInt(done.resultXdr.feeCharged);
}

const days = (ledgers) => (ledgers / LEDGERS_PER_DAY).toFixed(1);

// Campaigns and pledges are numbered from zero with no gaps, so probe upwards until one is missing.
async function numbered(keyFor) {
  const all = [];
  for (let from = 0; ; from += 100) {
    const page = await remaining(Array.from({ length: 100 }, (_, i) => keyFor(from + i)));
    all.push(...page);
    if (page.length < 100) return all;
  }
}
const campaigns = await numbered((id) => dataKey("Campaign", id));
const pledges = (await Promise.all(campaigns.map((_, id) => numbered((n) => dataKey("Pledge", id, n))))).flat();
console.log(`${campaigns.length} campaigns, ${pledges.length} pledges`);

// The app's data first: it's cheap, and it matters most if the money runs out.
const own = await remaining([instance, balance]);
if (own.length !== 2) throw new Error("the contract or its balance is missing");
const short = [...own, ...campaigns, ...pledges].filter((e) => e.left < goal - LEDGERS_PER_DAY / 2);
for (let i = 0; i < short.length; i += 20) await extend(short.slice(i, i + 20).map((e) => e.key), goal);
console.log(`extended ${short.length} entries to ${DAYS} days`);

let [{ left }] = await remaining([code]);
console.log(`contract code had ${days(left)} days`);
while (left < goal - CODE_STEP / 2) {
  left = Math.min(left + CODE_STEP, goal);
  await extend([code], left);
}

const lowest = Math.min(...(await remaining([code, instance, balance, ...campaigns.map((e) => e.key), ...pledges.map((e) => e.key)])).map((e) => e.left));
console.log(`everything is live for at least ${days(lowest)} days, for ${(Number(spent) / 1e7).toFixed(0)} test XLM`);
