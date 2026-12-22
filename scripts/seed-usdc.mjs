// Opens the public campaigns in Circle's testnet USDC on the deployed contract.
// Backers get their USDC by swapping free test XLM on Stellar's own exchange.
//   node scripts/seed-usdc.mjs <evidence-file.json>
// Add --live-only to replace the open campaign and keep the one that missed.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Asset, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder, contract, rpc } from "@stellar/stellar-sdk";

const out = process.argv[2];
if (!out) throw new Error("usage: node scripts/seed-usdc.mjs <evidence-file.json>");
const RPC = "https://soroban-testnet.stellar.org";
const server = new rpc.Server(RPC);
const usdc = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
const token = usdc.contractId(Networks.TESTNET);
const deployment = JSON.parse(readFileSync("deployments/testnet.json", "utf8"));
const { contractId } = deployment;
const units = (n) => BigInt(n) * 10_000_000n;
const now = () => Math.floor(Date.now() / 1000);
const names = ["organiser", "payee", "Ada", "Tunde", "Priya", "Joe", "Mei", "Sam"];
const who = Object.fromEntries(names.map((n) => [n, Keypair.random()]));
const id = (n) => who[n].publicKey();
const txs = [];

async function confirm(label, hash) {
  const r = await server.pollTransaction(hash, { attempts: 40 });
  if (r.status !== "SUCCESS") throw new Error(`${label}: ${r.status} ${hash}`);
  txs.push({ label, hash, ledger: r.ledger });
  console.log(`  ${label}  ${hash}`);
}

await Promise.all(names.map((n) => server.fundAddress(id(n))));
await Promise.all(
  names.map(async (n) => {
    const b = new TransactionBuilder(await server.getAccount(id(n)), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.changeTrust({ asset: usdc }));
    if (n !== "payee")
      b.addOperation(Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(), sendMax: "2000", destination: id(n), destAsset: usdc, destAmount: "1000", path: [],
      }));
    const tx = b.setTimeout(120).build();
    tx.sign(who[n]);
    await confirm(`${n} swaps test XLM for USDC`, (await server.sendTransaction(tx)).hash);
  }),
);

const clients = Object.fromEntries(
  await Promise.all(names.map(async (n) => [n, await contract.Client.from({
    contractId, rpcUrl: RPC, networkPassphrase: Networks.TESTNET, publicKey: id(n),
    ...contract.basicNodeSigner(who[n], Networks.TESTNET),
  })])),
);
async function call(label, n, method, args) {
  const tx = await clients[n][method](args);
  if (tx.result.isErr()) throw new Error(`${label}: ${tx.result.unwrapErr().message}`);
  const sent = await tx.signAndSend();
  await confirm(label, sent.sendTransactionResponse.hash);
  return sent.result.unwrap();
}
const open = (title, target, seconds, early) => call(`open "${title}"`, "organiser", "create", {
  organiser: id("organiser"), payee: id("payee"), token, title, target: units(target),
  deadline: BigInt(now() + seconds), early_cap: units(early), bonus_bps: 1000,
});
const pledge = (c, n, amount, bonus) => call(`${n} pledges ${amount}`, n, "pledge", {
  id: c, backer: id(n), name: n, amount: units(amount), min_bonus: units(bonus),
});

const live = await open("Resurface the five-a-side pitch", 3000, 80 * 86_400, 1500);
for (const p of [["Priya", 180, 18], ["Joe", 60, 6], ["Tunde", 240, 24]]) await pledge(live, ...p);

async function miss() {
  const missed = await open("New boiler for the hall", 1200, 75, 500);
  const ends = now() + 75;
  for (const p of [["Ada", 200, 20], ["Tunde", 150, 15], ["Priya", 250, 15], ["Joe", 80, 0], ["Mei", 120, 0], ["Sam", 40, 0]])
    await pledge(missed, ...p);
  while (now() < ends + 8) await new Promise((r) => setTimeout(r, 1000));
  const paid = await call("refund everyone at once", "organiser", "refund_many", { id: missed, from: 0, limit: 20 });
  const refundTx = txs.at(-1).hash;
  if (paid !== 6) throw new Error(`refunded ${paid} of 6`);
  await call("return unearned bonus", "organiser", "reclaim", { id: missed });
  return { missed, refundTx };
}
const { missed, refundTx } = process.argv.includes("--live-only") ? deployment : await miss();

writeFileSync(out, JSON.stringify({ network: "Stellar testnet", ranAt: new Date().toISOString(), contractId, token: "Circle testnet USDC", campaigns: { missed, live }, refundTx, transactions: txs }, null, 2) + "\n");
writeFileSync("deployments/testnet.json", JSON.stringify({ network: deployment.network, contractId, wasmHash: deployment.wasmHash, asset: token, assetCode: "USDC", assetIssuer: usdc.issuer, featured: live, missed, refundTx }, null, 2) + "\n");
mkdirSync(".keys", { recursive: true });
writeFileSync(".keys/testnet-usdc.json", JSON.stringify(Object.fromEntries(names.map((n) => [n, who[n].secret()])), null, 2) + "\n", { mode: 0o600 });
console.log("missed", missed, "live", live);
