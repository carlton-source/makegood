// Reads every transaction in an evidence file back from Stellar testnet.
//   node scripts/verify-evidence.mjs docs/evidence/<file>.json
import { readFileSync } from "node:fs";
import { rpc } from "@stellar/stellar-sdk";

const file = process.argv[2];
if (!file) throw new Error("usage: node scripts/verify-evidence.mjs <evidence-file.json>");
const { transactions } = JSON.parse(readFileSync(file, "utf8"));
const server = new rpc.Server("https://soroban-testnet.stellar.org");
let bad = 0;
for (const { label, hash } of transactions) {
  const { status } = await server.getTransaction(hash);
  if (status !== "SUCCESS") bad++;
  console.log(`${status.padEnd(9)} ${label}  ${hash}`);
}
console.log(`${transactions.length - bad} of ${transactions.length} read back as SUCCESS`);
if (bad) {
  console.log("NOT_FOUND can mean the network no longer keeps a transaction this old.");
  process.exit(1);
}
