"use client";
// A throwaway Stellar testnet account, made in the visitor's own browser, so anyone can
// pledge without installing a wallet. It holds test money only. Loaded on demand: the
// Stellar SDK is too large for the first screen.
import { Asset, BASE_FEE, Keypair, Operation, TransactionBuilder, contract, rpc } from "@stellar/stellar-sdk";
import { HORIZON_URL, PASSPHRASE, RPC_URL, TOKEN } from "./config";
import { makegood } from "./contract";

const KEY = "makegood.testnet-account";
const usdc = new Asset(TOKEN.code, TOKEN.issuer);
const server = new rpc.Server(RPC_URL);

export class PledgeError extends Error {
  constructor(message: string, readonly kind: "bonus-taken" | "refused" | "network") {
    super(message);
  }
}

/** The browser's test account. Saved only once the network has funded it. */
async function account() {
  const saved = localStorage.getItem(KEY);
  if (saved) return Keypair.fromSecret(saved);
  const made = Keypair.random();
  await server.fundAddress(made.publicKey());
  localStorage.setItem(KEY, made.secret());
  return made;
}

export type Step = "account" | "money" | "fee";

type HorizonAccount = { balances: { asset_code?: string; asset_issuer?: string; balance: string }[] };

const toUnits = (decimal: string) => {
  const [whole, part = ""] = decimal.split(".");
  return BigInt(whole + part.padEnd(7, "0"));
};
const toDecimal = (units: bigint) => {
  const s = units.toString().padStart(8, "0");
  return `${s.slice(0, -7)}.${s.slice(-7)}`;
};

/** Makes sure the account exists and holds at least `amount` USDC, swapping free test XLM for it. */
async function prepare(key: Keypair, amount: bigint, onStep: (s: Step) => void) {
  const id = key.publicKey();
  let found = await fetch(`${HORIZON_URL}/accounts/${id}`);
  if (found.status === 404) {
    await server.fundAddress(id);
    found = await fetch(`${HORIZON_URL}/accounts/${id}`);
  }
  if (!found.ok) throw new PledgeError("Stellar testnet didn't answer. Nothing was sent. Try again.", "network");
  const { balances } = (await found.json()) as HorizonAccount;
  const line = balances.find((b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer);
  const held = line ? toUnits(line.balance) : BigInt(0);
  if (held >= amount) return;

  onStep("money");
  const need = toDecimal(amount - held);
  const query = new URLSearchParams({
    source_assets: "native",
    destination_asset_type: "credit_alphanum4",
    destination_asset_code: usdc.code,
    destination_asset_issuer: usdc.issuer!,
    destination_amount: need,
  });
  const quotes = await fetch(`${HORIZON_URL}/paths/strict-receive?${query}`).then((r) => r.json());
  type Quote = { source_amount: string; path: { asset_code?: string; asset_issuer?: string }[] };
  const best = (quotes._embedded?.records as Quote[] | undefined)?.sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0];
  if (!best) throw new PledgeError("Nobody is selling enough test USDC right now. Try a smaller amount.", "refused");
  const tx = new TransactionBuilder(await server.getAccount(id), { fee: BASE_FEE, networkPassphrase: PASSPHRASE })
    .addOperation(Operation.changeTrust({ asset: usdc }))
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: toDecimal((toUnits(best.source_amount) * BigInt(105)) / BigInt(100)),
        destination: id,
        destAsset: usdc,
        destAmount: need,
        path: best.path.map((p) => (p.asset_code ? new Asset(p.asset_code, p.asset_issuer) : Asset.native())),
      }),
    )
    .setTimeout(60)
    .build();
  tx.sign(key);
  const sent = await server.sendTransaction(tx);
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== "SUCCESS")
    throw new PledgeError("The swap into test USDC didn't go through, so nothing was pledged. Try a smaller amount.", "refused");
}

export type PledgeInput = { id: number; name: string; amount: bigint; minBonus: bigint };

async function build(input: PledgeInput) {
  const key = await account();
  const client = makegood({ publicKey: key.publicKey(), ...contract.basicNodeSigner(key, PASSPHRASE) });
  const tx = await client.pledge({
    id: input.id,
    backer: key.publicKey(),
    name: input.name,
    amount: input.amount,
    min_bonus: input.minBonus,
  });
  if (tx.result.isErr()) {
    const reason = tx.result.unwrapErr().message;
    throw new PledgeError(reason, reason.startsWith("Someone pledged first") ? "bonus-taken" : "refused");
  }
  return tx;
}

const asPledgeError = (e: unknown) =>
  e instanceof PledgeError
    ? e
    : new PledgeError("Stellar testnet didn't answer as expected. Check the line below before trying again.", "network");

/** Gets the account ready and returns the most the network can charge, in XLM units. */
export async function review(input: PledgeInput, onStep: (s: Step) => void) {
  try {
    onStep("account");
    await prepare(await account(), input.amount, onStep);
    onStep("fee");
    const tx = await build(input);
    return { maxFee: BigInt(tx.built!.fee) };
  } catch (e) {
    throw asPledgeError(e);
  }
}

/** Signs, sends, and waits until the network confirms. Returns the place in line. */
export async function pledge(input: PledgeInput) {
  try {
    const tx = await build(input);
    const sent = await tx.signAndSend();
    return { n: sent.result.unwrap() + 1, hash: sent.sendTransactionResponse!.hash };
  } catch (e) {
    throw asPledgeError(e);
  }
}
