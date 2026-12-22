"use client";
// Everything that changes money. Each action is simulated first, then signed, sent, and
// only reported as done once the network has confirmed it.
import { StrKey, contract } from "@stellar/stellar-sdk";
import type { Campaign } from "./campaign";
import { TOKEN } from "./config";
import { makegood } from "./contract";
import { currentWallet } from "./my-address";
import { ActionError } from "./errors";
import { type Role, type Step, holdUsdc, makeSureItExists, testKey, usdcBalance } from "./test-account";
import { type Signer, testSigner, visitor } from "./wallet";

const REFUNDS_PER_TX = 20;

const signerFor = async (role: Role) => (role === "helper" ? testSigner(await testKey("helper")) : visitor());

async function clientFor(role: Role) {
  const signer = await signerFor(role);
  const client = makegood({ publicKey: signer.address, signTransaction: async (xdr) => ({ signedTxXdr: await signer.sign(xdr), signerAddress: signer.address }) });
  return { signer, client };
}

type Built<T> = contract.AssembledTransaction<contract.Result<T>>;

/** Turns a refusal found in simulation into an error, before anything is signed. */
function checked<T>(tx: Built<T>) {
  if (tx.result.isErr()) {
    const reason = tx.result.unwrapErr().message;
    const kind = reason.startsWith("Someone pledged first") ? "bonus-taken" : reason.startsWith("Refunds open only") ? "too-early" : "refused";
    throw new ActionError(reason, kind);
  }
  return tx;
}

const ATTEMPTS = 4;

/** A confirmed transaction, and the ledger a reader must reach to see what it did. */
export type Done = { hash: string; ledger: number };

/**
 * Signs, sends and waits for the network's answer.
 *
 * A transaction names the records it will touch before it runs, so when two people pledge
 * in the same few seconds, the second one points at a place in line that's just been taken
 * and fails. A failure the network has confirmed moved nothing but the fee, so it's safe to
 * build again from the new state, which also checks the terms again. A transaction whose
 * outcome isn't known is never resent.
 */
async function send<T>(build: () => Promise<Built<T>>) {
  // Only the test account signs by itself. A wallet asking twice for one click looks like a trick.
  const attempts = currentWallet() === "test" ? ATTEMPTS : 1;
  for (let tries = 1; ; tries++) {
    const tx = await build();
    try {
      const sent = await tx.signAndSend();
      if (sent.getTransactionResponse?.status === "SUCCESS") {
        const { txHash: hash, ledger } = sent.getTransactionResponse;
        return { value: sent.result.unwrap(), done: { hash, ledger } };
      }
    } catch (e) {
      if (e instanceof ActionError) throw e;
      const turnedAway = e instanceof contract.SentTransaction.Errors.SendFailed && !e.message.includes('"DUPLICATE"');
      if (!turnedAway) throw e;
      console.warn(e.message);
    }
    if (tries >= attempts) throw new ActionError("Someone else got in at the same moment, so this didn’t go through. At most it cost the network fee. Try again.", "refused");
    await pause(500 + Math.random() * 2000);
  }
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function guarded<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ActionError) throw e;
    // The visitor gets a plain sentence. The cause goes to the console for whoever is debugging.
    console.error(e);
    throw new ActionError("Stellar testnet didn't answer as expected. Check the page for the latest state before trying again.", "network");
  }
}

const maxFee = <T,>(tx: Built<T>) => BigInt(tx.built!.fee);

export type PledgeInput = { id: number; name: string; amount: bigint; minBonus: bigint };

async function buildPledge(p: PledgeInput) {
  const { signer, client } = await clientFor("visitor");
  return checked(await client.pledge({ id: p.id, backer: signer.address, name: p.name, amount: p.amount, min_bonus: p.minBonus }));
}

/**
 * What stands between the visitor and signing. `short`: their own wallet needs test USDC, which
 * takes its own approval, so they're asked first. The test account just gets it.
 */
export type Review = { short: bigint } | { maxFee: bigint };

async function prepareMoney(amount: bigint, onStep: (s: Step) => void): Promise<{ signer: Signer; short: bigint }> {
  onStep("account");
  const signer = await visitor();
  if (signer.wallet === "test") {
    onStep("money");
    await holdUsdc(signer, amount);
    return { signer, short: BigInt(0) };
  }
  await makeSureItExists(signer.address);
  const held = (await usdcBalance(signer.address)) ?? BigInt(0);
  return { signer, short: held >= amount ? BigInt(0) : amount - held };
}

/** Swaps some of the wallet's test XLM for the USDC it's short of. One approval. */
export const getUsdc = (amount: bigint) => guarded(async () => holdUsdc(await visitor(), amount));

/** Gets the account ready and returns the most the network can charge, in XLM units. */
export const reviewPledge = (p: PledgeInput, onStep: (s: Step) => void) =>
  guarded(async (): Promise<Review> => {
    const { short } = await prepareMoney(p.amount, onStep);
    if (short > 0) return { short };
    onStep("fee");
    return { maxFee: maxFee(await buildPledge(p)) };
  });

/** Returns the pledge's place in line. */
export const pledge = (p: PledgeInput) =>
  guarded(async () => {
    const { value, done } = await send(() => buildPledge(p));
    return { n: value + 1, ...done };
  });

export type NewCampaign = {
  title: string; target: bigint; early: bigint; bonusBps: number; bonus: bigint; seconds: number;
  /** Null pays this browser's own test account. */
  payee: string | null;
};

async function buildCreate(role: Role, n: NewCampaign) {
  const { signer, client } = await clientFor(role);
  return checked(
    await client.create({
      organiser: signer.address,
      payee: n.payee ?? signer.address,
      token: TOKEN.contract,
      title: n.title,
      target: n.target,
      deadline: BigInt(Math.floor(Date.now() / 1000) + n.seconds),
      early_cap: n.early,
      bonus_bps: n.bonusBps,
    }),
  );
}

export const reviewCreate = (n: NewCampaign, onStep: (s: Step) => void) =>
  guarded(async (): Promise<Review> => {
    if (n.payee !== null) {
      if (!StrKey.isValidEd25519PublicKey(n.payee)) throw new ActionError("That isn't a Stellar address. It should start with G and have 56 characters.", "refused");
      if ((await usdcBalance(n.payee)) === null) throw new ActionError("That account can't receive test USDC yet, so it could never be paid. Use another address.", "refused");
    }
    const { short } = await prepareMoney(n.bonus, onStep);
    if (short > 0) return { short };
    onStep("fee");
    return { maxFee: maxFee(await buildCreate("visitor", n)) };
  });

/** Returns the new campaign's number. */
export const createCampaign = (n: NewCampaign) => guarded(() => create("visitor", n));

async function create(role: Role, n: NewCampaign) {
  const { value: id } = await send(() => buildCreate(role, n));
  // The page is read by a different server, which can be a few seconds behind this one.
  for (let tries = 0; tries < 10 && !(await fetch(`/api/campaign/${id}`)).ok; tries++) await pause(1000);
  return id;
}

/** Opens a campaign from a second test account, and gets the visitor ready to pledge to it. */
export const openPractice = (n: NewCampaign, visitorNeeds: bigint, onStep: (s: "accounts" | "money" | "open") => void) =>
  guarded(async () => {
    onStep("accounts");
    const [helper, me] = await Promise.all([signerFor("helper"), signerFor("visitor")]);
    onStep("money");
    // A visitor's own wallet is only asked for anything at the step that needs it.
    await Promise.all([holdUsdc(helper, n.bonus), me.wallet === "test" && holdUsdc(me, visitorNeeds)]);
    onStep("open");
    return create("helper", n);
  });

/** The fee to bring storage back, when the visitor hasn't agreed to it yet. */
export type Ask = { ask: bigint };

const NOTABLE_FEE = BigInt(10_000_000); // 1 XLM. Below that there is nothing to warn about.

/**
 * The network archives a campaign nobody has used for a while. Its next transaction brings it
 * back and pays rent for it, which can cost far more than a normal fee, so say how much first.
 */
function askFirst<T>(tx: Built<T>, agreed: bigint): Ask | null {
  const { ext } = tx.simulationData.transactionData;
  const restores = ext.type === "resourceExt" && ext.resourceExt.archivedSorobanEntries.length > 0;
  // A little headroom, so the amount they agree to still covers the real one a moment later.
  return restores && maxFee(tx) > NOTABLE_FEE && maxFee(tx) > agreed ? { ask: (maxFee(tx) * BigInt(105)) / BigInt(100) } : null;
}

/** The contract goes by the network's clock, which can trail this one by a few seconds. */
async function onceOpen<T>(build: () => Promise<Built<T>>) {
  for (let tries = 0; ; tries++) {
    try {
      return checked(await build());
    } catch (e) {
      if (!(e instanceof ActionError) || e.kind !== "too-early" || tries >= 5) throw e;
      await pause(3000);
    }
  }
}

/** Refunds every backer still owed, a few to a transaction. Albedo gets one transaction per click; the button stays for the rest. */
export const refundEveryone = (c: Campaign, agreed: bigint) =>
  guarded(async () => {
    const { client } = await clientFor("visitor");
    const sends: Done[] = [];
    let paid = 0;
    for (let from = 0; from < c.pledges.length; from += REFUNDS_PER_TX) {
      if (c.pledges.slice(from, from + REFUNDS_PER_TX).every((p) => p.refunded)) continue;
      const build = () => onceOpen(() => client.refund_many({ id: c.id, from, limit: REFUNDS_PER_TX }));
      // Zero means the rest can't receive the token right now. Don't pay a fee to learn that.
      const first = await build();
      if (first.result.unwrap() === 0) continue;
      const ask = askFirst(first, agreed);
      if (ask) return { paid, sends, ...ask };
      const sent = await send(build);
      sends.push(sent.done);
      paid += sent.value;
      if (currentWallet() === "albedo") break;
    }
    return { paid, sends };
  });

/** Sends the bonus nobody earned back to the organiser. */
export const returnBonus = (id: number, agreed: bigint) =>
  guarded(async () => {
    const { client } = await clientFor("visitor");
    const build = () => onceOpen(() => client.reclaim({ id }));
    return askFirst(await build(), agreed) ?? (await send(build)).done;
  });

export const payOut = (id: number, agreed: bigint) =>
  guarded(async () => {
    const { client } = await clientFor("visitor");
    const build = async () => checked(await client.payout({ id }));
    return askFirst(await build(), agreed) ?? (await send(build)).done;
  });
