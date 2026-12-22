// What happens when nobody comes back for a refund until the network has archived everything?
//
// Testnet archives unpaid storage after about a week, so this runs against a private Stellar
// node with testnet's own settings and one change: storage lasts 120 ledgers instead of 120,960.
// It downloads the exact contract code that is live on testnet, opens one campaign that misses
// and one that meets its target, waits until both are archived, then refunds and pays out.
//
//   node scripts/late-refund.mjs            (see .github/workflows/late-refund.yml for the node)
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { Asset, BASE_FEE, Contract, Keypair, Operation, TransactionBuilder, contract, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";

const NODE = process.env.STELLAR_NODE ?? "http://localhost:8000";
const PASSPHRASE = "Standalone Network ; February 2017";
const server = new rpc.Server(`${NODE}/rpc`, { allowHttp: true });
const units = (n) => BigInt(n) * 10_000_000n;
const shown = (n) => Number(n) / 1e7;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (ok, what) => {
  if (!ok) throw new Error(`failed: ${what}`);
  console.log(`  ok  ${what}`);
};

const names = ["issuer", "organiser", "payee", "Ada", "Tunde"];
const who = Object.fromEntries(names.map((n) => [n, Keypair.random()]));
const id = (n) => who[n].publicKey();

async function submit(source, ops, signers) {
  const soroban = ops[0].body.type === "invokeHostFunction";
  const b = new TransactionBuilder(await server.getAccount(id(source)), { fee: BASE_FEE, networkPassphrase: PASSPHRASE });
  ops.forEach((op) => b.addOperation(op));
  let tx = b.setTimeout(60).build();
  if (soroban) tx = await server.prepareTransaction(tx);
  signers.forEach((s) => tx.sign(who[s]));
  const { hash, status } = await server.sendTransaction(tx);
  if (status === "ERROR") throw new Error("refused on submit");
  const done = await server.pollTransaction(hash, { attempts: 40 });
  if (done.status !== "SUCCESS") throw new Error(`${done.status} ${hash}`);
  return done;
}

console.log("setting up");
for (const n of names) {
  const r = await fetch(`${NODE}/friendbot?addr=${id(n)}`);
  if (!r.ok) throw new Error(`friendbot: ${r.status}`);
}
const { contractId: live, wasmHash } = JSON.parse(readFileSync(new URL("../deployments/testnet.json", import.meta.url), "utf8"));
const wasm = await new rpc.Server("https://soroban-testnet.stellar.org").getContractWasmByContractId(live);
check(createHash("sha256").update(wasm).digest("hex") === wasmHash, "the code is the contract that's live on testnet");

const asset = new Asset("TUSD", id("issuer"));
const token = asset.contractId(PASSPHRASE);
await submit("organiser", [Operation.uploadContractWasm({ wasm })], ["organiser"]);
await submit("issuer", [Operation.createStellarAssetContract({ asset })], ["issuer"]);
await submit(
  "issuer",
  names.slice(1).flatMap((n) => [Operation.changeTrust({ asset, source: id(n) }), Operation.payment({ asset, destination: id(n), amount: "1000" })]),
  names,
);
const options = (n) => ({ rpcUrl: `${NODE}/rpc`, allowHttp: true, networkPassphrase: PASSPHRASE, publicKey: id(n), ...contract.basicNodeSigner(who[n], PASSPHRASE) });
const deployed = await (await contract.Client.deploy(null, { ...options("organiser"), wasmHash })).signAndSend();
const contractId = deployed.result.options.contractId;
const clients = Object.fromEntries(await Promise.all(names.slice(1).map(async (n) => [n, await contract.Client.from({ ...options(n), contractId })])));
const money = await contract.Client.from({ ...options("organiser"), contractId: token });
const balance = async (a) => (await money.balance({ id: a })).result;

/** What a call will bring back from the archive, from the network's own simulation. */
const restoring = (tx) => tx.simulationData.transactionData.ext.resourceExt?.archivedSorobanEntries?.length ?? 0;

async function call(n, method, args) {
  const tx = await clients[n][method](args);
  if (tx.result.isErr()) throw new Error(`${method}: ${tx.result.unwrapErr().message}`);
  const restored = restoring(tx);
  const sent = await tx.signAndSend();
  const got = sent.getTransactionResponse;
  if (got?.status !== "SUCCESS") throw new Error(`${method}: ${got?.status}`);
  const fee = shown(got.resultXdr.feeCharged);
  console.log(`  ${method}: fee ${fee} XLM, ${restored} entries brought back`);
  return { value: sent.result.unwrap(), restored, fee };
}

console.log("two campaigns");
const { sequence: start } = await server.getLatestLedger();
const deadline = BigInt(Math.floor(Date.now() / 1000) + 45);
const open = async (title, target) =>
  (await call("organiser", "create", { organiser: id("organiser"), payee: id("payee"), token, title, target: units(target), deadline, early_cap: units(100), bonus_bps: 1000 })).value;
const missed = await open("Misses its target", 500);
const met = await open("Meets its target", 100);
const pledge = (c, n, amount, bonus) => call(n, "pledge", { id: c, backer: id(n), name: n, amount: units(amount), min_bonus: units(bonus) });
await pledge(missed, "Ada", 100, 10);
await pledge(missed, "Tunde", 50, 0);
await pledge(met, "Ada", 100, 10);
const before = { Ada: await balance(id("Ada")), Tunde: await balance(id("Tunde")), payee: await balance(id("payee")), organiser: await balance(id("organiser")) };

const key = (name, ...ids) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Contract(contractId).address().toScAddress(),
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(name), ...ids.map((n) => nativeToScVal(n, { type: "u32" }))]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
const kept = [key("Campaign", missed), key("Campaign", met), key("Pledge", missed, 0), key("Pledge", missed, 1), key("Pledge", met, 0)];
const { entries } = await server.getLedgerEntries(...kept);
check(entries.length === kept.length, "both campaigns and their pledges are in live storage");
const lastLive = Math.max(...entries.map((e) => e.liveUntilLedgerSeq));
console.log(`  they lapse after ledger ${lastLive}; the test began at ${start}`);

console.log("waiting for the network to archive them");
for (;;) {
  const { sequence } = await server.getLatestLedger();
  if (sequence > lastLive + 5 && Date.now() / 1000 > Number(deadline) + 5) break;
  await pause(3000);
}
const now = await server.getLedgerEntries(...kept);
check(now.entries.every((e) => e.liveUntilLedgerSeq < now.latestLedger), "every one of them has lapsed");

console.log("a very late visitor");
const page = await clients.Tunde.campaign({ id: missed });
check(page.result.unwrap().pledged === units(150), "the campaign page can still be read");
const refund = await call("Tunde", "refund_many", { id: missed, from: 0, limit: 20 });
check(refund.restored > 0, "the refund had to bring storage back");
check(refund.value === 2, "both backers were refunded in one transaction");
check((await balance(id("Ada"))) - before.Ada === units(110), "Ada put in 100 and got 110 back");
check((await balance(id("Tunde"))) - before.Tunde === units(50), "Tunde put in 50 and got 50 back");
const payout = await call("organiser", "payout", { id: met });
check(payout.restored > 0, "the payout had to bring storage back");
check((await balance(id("payee"))) - before.payee === units(100), "the payee got 100");
check((await balance(id("organiser"))) - before.organiser === units(10), "the organiser got the unused bonus back");
check((await balance(contractId)) === 0n, "the contract is left holding nothing");

if (process.argv[2]) {
  const { protocolVersion } = await server.getLatestLedger();
  writeFileSync(
    process.argv[2],
    JSON.stringify({ network: "private Stellar node with testnet's settings, storage lifetime cut to 120 ledgers", protocolVersion, ranAt: new Date().toISOString(), wasmHash, lapsedAfterLedger: lastLive, readAtLedger: now.latestLedger, refund: { ...refund, putIn: { Ada: 100, Tunde: 50 }, gotBack: { Ada: 110, Tunde: 50 } }, payout: { restored: payout.restored, fee: payout.fee, payeeReceived: 100 } }, null, 2) + "\n",
  );
}
console.log("done");
