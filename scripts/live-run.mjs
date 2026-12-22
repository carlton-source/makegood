// Runs the whole product on Stellar testnet with throwaway accounts and a test token:
// one campaign that misses its target, one that meets it, one left open.
// Every transaction is read back from the network before it counts.
//
//   stellar contract build && node scripts/live-run.mjs <evidence-file.json>
// Add --save to point the app at the newly deployed contract.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Asset, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder, contract, rpc } from "@stellar/stellar-sdk";

const out = process.argv[2];
if (!out) throw new Error("usage: node scripts/live-run.mjs <evidence-file.json>");
const WASM = "target/wasm32v1-none/release/campaign.wasm";
const RPC = "https://soroban-testnet.stellar.org";
const server = new rpc.Server(RPC);
const UNIT = 10_000_000n;
const units = (n) => BigInt(n) * UNIT;
const shown = (n) => Number(n) / Number(UNIT);
const txs = [];

const names = ["issuer", "organiser", "payee", "Ada", "Tunde", "Priya", "Joe", "Mei", "Sam"];
const who = Object.fromEntries(names.map((n) => [n, Keypair.random()]));
const backers = names.slice(3);
const id = (n) => who[n].publicKey();

async function confirm(label, hash) {
  const r = await server.pollTransaction(hash, { attempts: 40 });
  if (r.status !== "SUCCESS") throw new Error(`${label}: ${r.status} ${hash}`);
  txs.push({ label, hash, ledger: r.ledger, feeChargedXlm: shown(r.resultXdr.feeCharged) });
  console.log(`  ${label}  ${hash}`);
  return r;
}

async function submit(label, source, ops, signers, { prepare = false } = {}) {
  const b = new TransactionBuilder(await server.getAccount(id(source)), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
  ops.forEach((op) => b.addOperation(op));
  let tx = b.setTimeout(120).build();
  if (prepare) tx = await server.prepareTransaction(tx);
  signers.forEach((s) => tx.sign(who[s]));
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`${label}: refused on submit`);
  return confirm(label, sent.hash);
}

// Uploading costs more than one transaction's 32-bit fee field can hold on testnet.
// The Stellar CLI handles that; the SDK's builder refuses.
async function upload() {
  const r = spawnSync("stellar", ["contract", "upload", "--wasm", WASM, "--network", "testnet"], {
    env: { ...process.env, STELLAR_ACCOUNT: who.organiser.secret() },
    encoding: "utf8",
  });
  if (r.status === 0 && r.stderr.includes("already installed")) return console.log("  the contract's code is already on testnet, so there is nothing to upload");
  const hash = r.stderr.match(/Signing transaction: ([0-9a-f]{64})/)?.[1];
  if (r.status !== 0 || !hash) throw new Error(`upload failed: ${r.stderr}`);
  return confirm("upload contract", hash);
}

console.log("accounts");
await Promise.all(names.map((n) => server.fundAddress(id(n))));

const wasmHash = createHash("sha256").update(readFileSync(WASM)).digest("hex");
const asset = new Asset("TUSD", id("issuer"));
await Promise.all([
  upload(),
  submit("create test token contract", "Sam", [Operation.createStellarAssetContract({ asset })], ["Sam"], { prepare: true }),
  submit(
    "give everyone test money",
    "issuer",
    names.slice(1).flatMap((n) => [
      Operation.changeTrust({ asset, source: id(n) }),
      ...(n === "payee" ? [] : [Operation.payment({ asset, destination: id(n), amount: "2000" })]),
    ]),
    names,
  ),
]);

const options = (n) => ({
  rpcUrl: RPC,
  networkPassphrase: Networks.TESTNET,
  publicKey: id(n),
  ...contract.basicNodeSigner(who[n], Networks.TESTNET),
});
const deploy = await contract.Client.deploy(null, { ...options("organiser"), wasmHash });
const deployed = await deploy.signAndSend();
await confirm("deploy contract", deployed.sendTransactionResponse.hash);
const contractId = deployed.result.options.contractId;
const token = asset.contractId(Networks.TESTNET);
console.log("contract", contractId);

const clients = Object.fromEntries(
  await Promise.all(names.slice(1).map(async (n) => [n, await contract.Client.from({ ...options(n), contractId })])),
);
const tokenClient = await contract.Client.from({ ...options("organiser"), contractId: token });
const balance = async (a) => (await tokenClient.balance({ id: a })).result;

async function call(label, n, method, args) {
  const tx = await clients[n][method](args);
  const r = tx.result;
  if (r?.isErr?.()) throw new Error(`${label}: ${r.unwrapErr().message}`);
  const sent = await tx.signAndSend();
  await confirm(label, sent.sendTransactionResponse.hash);
  return sent.result?.unwrap ? sent.result.unwrap() : sent.result;
}
const refused = [];
async function mustRefuse(label, n, method, args) {
  const r = (await clients[n][method](args)).result;
  if (!r.isErr()) throw new Error(`${label}: was not refused`);
  if (!r.unwrapErr().message) throw new Error(`${label}: refused without a reason`);
  refused.push({ label, reason: r.unwrapErr().message });
  console.log(`  ${label}  REFUSED ${r.unwrapErr().message}`);
}
const now = () => Math.floor(Date.now() / 1000);
const open = (title, target, seconds, early) =>
  call(`open "${title}"`, "organiser", "create", {
    organiser: id("organiser"), payee: id("payee"), token, title,
    target: units(target), deadline: BigInt(now() + seconds), early_cap: units(early), bonus_bps: 1000,
  });
const pledge = (c, n, amount, bonus) =>
  call(`${n} pledges ${amount}`, n, "pledge", {
    id: c, backer: id(n), name: n, amount: units(amount), min_bonus: units(bonus),
  });

console.log("campaigns");
const missed = await open("New boiler for the hall", 1200, 80, 500);
const met = await open("Coach to the away final", 600, 86_400, 300);
const live = await open("Resurface the five-a-side pitch", 1500, 9 * 86_400, 600);

console.log("pledges");
// In order, because place in line decides the bonus.
const plan = [["Ada", 200, 20], ["Tunde", 150, 15], ["Priya", 250, 15], ["Joe", 80, 0], ["Mei", 120, 0], ["Sam", 40, 0]];
for (const [n, amount, bonus] of plan) await pledge(missed, n, amount, bonus);
await mustRefuse("a bonus that is already taken", "Sam", "pledge", {
  id: missed, backer: id("Sam"), name: "Sam", amount: units(10), min_bonus: units(1),
});
// While the first campaign runs out of time.
for (const [n, amount, bonus] of [["Mei", 250, 25], ["Joe", 200, 5], ["Ada", 150, 0]]) await pledge(met, n, amount, bonus);
await call("pay the payee", "organiser", "payout", { id: met });
if ((await balance(id("payee"))) !== units(600)) throw new Error("payee was not paid");
for (const [n, amount, bonus] of [["Priya", 180, 18], ["Joe", 60, 6], ["Tunde", 240, 24]]) await pledge(live, n, amount, bonus);

const before = Object.fromEntries(await Promise.all(backers.map(async (n) => [n, await balance(id(n))])));

const deadline = Number((await clients.organiser.campaign({ id: missed })).result.unwrap().deadline);
while (now() < deadline + 6) await new Promise((r) => setTimeout(r, 1000));
await mustRefuse("a pledge after the deadline", "Sam", "pledge", {
  id: missed, backer: id("Sam"), name: "Sam", amount: units(10), min_bonus: 0n,
});
const paid = await call("refund everyone at once", "organiser", "refund_many", { id: missed, from: 0, limit: 20 });
await mustRefuse("a second refund", "Ada", "refund", { id: missed, n: 0 });
await call("return unearned bonus", "organiser", "reclaim", { id: missed });
const got = await Promise.all(
  plan.map(async ([n, amount, bonus]) => {
    const back = (await balance(id(n))) - before[n];
    if (back !== units(amount + bonus)) throw new Error(`${n} got ${shown(back)}`);
    return { name: n, putIn: amount, gotBack: shown(back) };
  }),
);

const held = await balance(contractId);
const owed = units(180 + 60 + 240 + 60);
if (held !== owed) throw new Error(`contract holds ${shown(held)}, owes ${shown(owed)}`);

const result = {
  network: "Stellar testnet", ranAt: new Date().toISOString(), contractId, wasmHash,
  token: { code: "TUSD", contractId: token, note: "test token issued for this run, no value" },
  campaigns: { missed, met, live }, refundsPaidInOneTransaction: paid, missedCampaign: got,
  payeeReceived: 600, contractHolds: shown(held), refused, transactions: txs,
};
writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
if (process.argv.includes("--save")) {
  // Point the app at the contract this run deployed. Run seed-usdc.mjs next.
  const current = JSON.parse(readFileSync("deployments/testnet.json", "utf8"));
  writeFileSync("deployments/testnet.json", JSON.stringify({ ...current, contractId, wasmHash }, null, 2) + "\n");
}
mkdirSync(".keys", { recursive: true });
writeFileSync(".keys/testnet.json", JSON.stringify(Object.fromEntries(names.map((n) => [n, who[n].secret()])), null, 2) + "\n", { mode: 0o600 });
console.table(got);
console.log(`contract holds ${shown(held)}, exactly what the open campaign is owed`);
