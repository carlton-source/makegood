"use client";
// Everything that can sign: the browser's own test account, Varial (formerly Freighter) and Albedo.
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { PASSPHRASE } from "./config";
import { ActionError } from "./errors";
import { ADDRESS_KEY, WALLETS, type Wallet, albedoWindowOpen, currentWallet, setAccount } from "./my-address";
import { testKey } from "./test-account";

export type Signer = { wallet: Wallet; address: string; sign: (xdr: string) => Promise<string> };

const DECLINED = -4; // The code both wallets use when the person says no.
const refuse = (wallet: Wallet, e: { code?: number; message?: string }) =>
  e.code === DECLINED
    ? new ActionError(`You declined in ${WALLETS[wallet]}. Nothing was sent.`, "refused")
    : new ActionError(`${WALLETS[wallet]} couldn’t do that: ${e.message ?? "no reason given"}`, "refused");

type Refusal = { code?: number; message?: string; error?: { code?: number; message?: string } | string };

/** Albedo's library never notices its window being closed, so it would wait forever. Watch for it here. */
const windowClosed = async (): Promise<Refusal> => {
  const pause = () => new Promise((r) => setTimeout(r, 400));
  while (albedoWindowOpen()) await pause();
  await pause(); // An answer sent just before closing still wins.
  return { code: DECLINED };
};

/** Asks Albedo. Only an answer holding what was asked for counts; its reasons come nested under `error`. */
async function askAlbedo<K extends string>(ask: () => Promise<Record<K, string>>, key: K) {
  if (!albedoWindowOpen()) throw refuse("albedo", { code: DECLINED });
  const got: Partial<Record<K, string>> & Refusal = await Promise.race([ask().catch((e: Refusal) => e as never), windowClosed() as never]);
  const answer = got[key];
  if (answer) return answer as string;
  throw refuse("albedo", typeof got.error === "string" ? { message: got.error } : (got.error ?? got));
}

async function varialOnTestnet() {
  const varial = await import("@stellar/varial-sdk");
  const { networkPassphrase, error } = await varial.getNetworkDetails();
  if (error) throw refuse("varial", error);
  if (networkPassphrase !== PASSPHRASE) throw new ActionError("Varial is on another network. Switch it to Test Net, then try again. Makegood never uses real money.", "refused");
  return varial;
}

/** Asks a wallet which account to use. Nothing is signed. */
export async function connect(wallet: Exclude<Wallet, "test">) {
  if (wallet === "varial") {
    const varial = await import("@stellar/varial-sdk");
    if (!(await varial.isConnected()).isConnected) throw new ActionError("not installed", "not-installed");
    const { address, error } = await varial.requestAccess();
    if (error) throw refuse("varial", error);
    await varialOnTestnet();
    setAccount("varial", address);
  } else {
    const { default: albedo } = await import("@albedo-link/intent");
    setAccount("albedo", await askAlbedo(() => albedo.publicKey({}), "pubkey"));
  }
}

/** A wallet must hand back exactly the transaction it was given, only signed. */
function sameTransaction(sent: string, signed: string) {
  const hash = (xdr: string) => TransactionBuilder.fromXDR(xdr, PASSPHRASE).hash().toString();
  if (hash(sent) !== hash(signed)) throw new ActionError("The wallet returned a different transaction, so it wasn’t sent.", "refused");
  return signed;
}

export const testSigner = (key: Keypair): Signer => ({
  wallet: "test",
  address: key.publicKey(),
  sign: async (xdr) => {
    const tx = TransactionBuilder.fromXDR(xdr, PASSPHRASE);
    tx.sign(key);
    return tx.toXDR();
  },
});

/** Whoever is using the app. Makes the test account on first use. */
export async function visitor(): Promise<Signer> {
  const wallet = currentWallet();
  if (wallet === "test") return testSigner(await testKey("visitor"));
  const address = localStorage.getItem(ADDRESS_KEY)!;

  if (wallet === "albedo")
    return {
      wallet,
      address,
      sign: async (xdr) => {
        const { default: albedo } = await import("@albedo-link/intent");
        const ask = () => albedo.tx({ xdr, pubkey: address, network: PASSPHRASE, submit: false });
        return sameTransaction(xdr, await askAlbedo(ask, "signed_envelope_xdr"));
      },
    };

  return {
    wallet,
    address,
    sign: async (xdr) => {
      const varial = await varialOnTestnet();
      const now = await varial.getAddress();
      if (now.error) throw refuse(wallet, now.error);
      if (now.address !== address) throw new ActionError("Varial is on a different account now. Connect it again to use that one.", "refused");
      const { signedTxXdr, error } = await varial.signTransaction(xdr, { networkPassphrase: PASSPHRASE, address });
      if (error) throw refuse(wallet, error);
      return sameTransaction(xdr, signedTxXdr);
    },
  };
}
