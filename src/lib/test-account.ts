"use client";
// Throwaway Stellar testnet accounts, made in the visitor's own browser, so anyone can use
// the app without installing a wallet. They hold test money only. Loaded on demand: the
// Stellar SDK is too large for the first screen.
import { Asset, BASE_FEE, Keypair, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { HORIZON_URL, PASSPHRASE, RPC_URL, TOKEN } from "./config";
import { ActionError } from "./errors";
import { ADDRESS_KEY, setAccount } from "./my-address";
import type { Signer } from "./wallet";

/** `visitor` is the person using the app. `helper` opens campaigns for them to watch. */
export type Role = "visitor" | "helper";
export type Step = "account" | "money" | "fee";

const KEYS: Record<Role, string> = { visitor: "makegood.testnet-account", helper: "makegood.testnet-helper" };
const usdc = new Asset(TOKEN.code, TOKEN.issuer);
const server = new rpc.Server(RPC_URL);

const UNREACHABLE = "Stellar testnet didn't answer. Nothing was sent. Try again.";

/** The browser's test account. Saved only once the network has funded it. */
export async function testKey(role: Role) {
  const saved = localStorage.getItem(KEYS[role]);
  const key = saved ? Keypair.fromSecret(saved) : Keypair.random();
  if (!saved) {
    await server.fundAddress(key.publicKey());
    localStorage.setItem(KEYS[role], key.secret());
  }
  if (role === "visitor" && localStorage.getItem(ADDRESS_KEY) !== key.publicKey()) setAccount("test", key.publicKey());
  return key;
}

/** Back to the test account, if this browser has made one. */
export const savedTestAddress = () => {
  const saved = localStorage.getItem(KEYS.visitor);
  return saved ? Keypair.fromSecret(saved).publicKey() : null;
};

const toUnits = (decimal: string) => {
  const [whole, part = ""] = decimal.split(".");
  return BigInt(whole + part.padEnd(7, "0"));
};
const toDecimal = (units: bigint) => {
  const s = units.toString().padStart(8, "0");
  return `${s.slice(0, -7)}.${s.slice(-7)}`;
};

type HorizonAccount = { balances: { asset_code?: string; asset_issuer?: string; balance: string }[] };

/** A wallet's account may be new to testnet. Test XLM is free, and this needs no signature. */
export async function makeSureItExists(address: string) {
  const found = await fetch(`${HORIZON_URL}/accounts/${address}`);
  if (found.status === 404) await server.fundAddress(address);
}

/** USDC held, or null when the account doesn't exist or can't receive USDC. */
export async function usdcBalance(address: string): Promise<bigint | null> {
  const found = await fetch(`${HORIZON_URL}/accounts/${address}`);
  if (found.status === 404) return null;
  if (!found.ok) throw new ActionError(UNREACHABLE, "network");
  const { balances } = (await found.json()) as HorizonAccount;
  const line = balances.find((b) => b.asset_code === usdc.code && b.asset_issuer === usdc.issuer);
  return line ? toUnits(line.balance) : null;
}

/** Makes sure an account holds at least `amount` USDC, swapping free test XLM for the rest. */
export async function holdUsdc(signer: Signer, amount: bigint) {
  const id = signer.address;
  const held = await usdcBalance(id);
  if (held !== null && held >= amount) return;

  const need = toDecimal(amount - (held ?? BigInt(0)));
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
  if (!best) throw new ActionError("Nobody is selling enough test USDC right now. Try a smaller amount.", "refused");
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
    .setTimeout(180)
    .build();
  const signed = TransactionBuilder.fromXDR(await signer.sign(tx.toXDR()), PASSPHRASE);
  const sent = await server.sendTransaction(signed);
  if (sent.status !== "PENDING") throw new ActionError("The swap into test USDC was refused. This account may be out of test XLM.", "refused");
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== "SUCCESS") throw new ActionError("The swap into test USDC didn't go through. Try a smaller amount.", "refused");
}
