"use client";
// Everything that changes money. Each action is simulated first, then signed, sent, and
// only reported as done once the network has confirmed it.
import { StrKey, contract } from "@stellar/stellar-sdk";
import type { Campaign } from "./campaign";
import { PASSPHRASE, TOKEN } from "./config";
import { makegood } from "./contract";
import { ActionError, type Role, type Step, account, holdUsdc, usdcBalance } from "./test-account";

const REFUNDS_PER_TX = 20;

async function clientFor(role: Role) {
  const key = await account(role);
  const client = makegood({ publicKey: key.publicKey(), ...contract.basicNodeSigner(key, PASSPHRASE) });
  return { key, client };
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
  for (let tries = 1; ; tries++) {
    const tx = await build();
    try {
      const sent = await tx.signAndSend();
      if (sent.getTransactionResponse?.status === "SUCCESS") {
        const { txHash: hash, ledger } = sent.getTransactionResponse;
        return { value: sent.result.unwrap(), done: { hash, ledger } };
      }
    } catch (e) {
      const turnedAway = e instanceof contract.SentTransaction.Errors.SendFailed && !e.message.includes('"DUPLICATE"');
      if (!turnedAway) throw e;
      console.warn(e.message);
    }
    if (tries === ATTEMPTS) throw new ActionError("Others kept getting in at the same moment. Nothing was moved. Try again.", "refused");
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
  const { key, client } = await clientFor("visitor");
  return checked(await client.pledge({ id: p.id, backer: key.publicKey(), name: p.name, amount: p.amount, min_bonus: p.minBonus }));
}

/** Gets the account ready and returns the most the network can charge, in XLM units. */
export const reviewPledge = (p: PledgeInput, onStep: (s: Step) => void) =>
  guarded(async () => {
    onStep("account");
    const key = await account("visitor");
    onStep("money");
    await holdUsdc(key, p.amount);
    onStep("fee");
    return maxFee(await buildPledge(p));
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
  const { key, client } = await clientFor(role);
  return checked(
    await client.create({
      organiser: key.publicKey(),
      payee: n.payee ?? key.publicKey(),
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
  guarded(async () => {
    onStep("account");
    const key = await account("visitor");
    if (n.payee !== null) {
      if (!StrKey.isValidEd25519PublicKey(n.payee)) throw new ActionError("That isn't a Stellar address. It should start with G and have 56 characters.", "refused");
      if ((await usdcBalance(n.payee)) === null) throw new ActionError("That account can't receive test USDC yet, so it could never be paid. Use another address.", "refused");
    }
    onStep("money");
    await holdUsdc(key, n.bonus);
    onStep("fee");
    return maxFee(await buildCreate("visitor", n));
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
    const [helper, visitor] = await Promise.all([account("helper"), account("visitor")]);
    onStep("money");
    await Promise.all([holdUsdc(helper, n.bonus), holdUsdc(visitor, visitorNeeds)]);
    onStep("open");
    return create("helper", n);
  });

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

/** Refunds every backer still owed, 20 to a transaction. */
export const refundEveryone = (c: Campaign) =>
  guarded(async () => {
    const { client } = await clientFor("visitor");
    const sends: Done[] = [];
    let paid = 0;
    for (let from = 0; from < c.pledges.length; from += REFUNDS_PER_TX) {
      if (c.pledges.slice(from, from + REFUNDS_PER_TX).every((p) => p.refunded)) continue;
      const build = () => onceOpen(() => client.refund_many({ id: c.id, from, limit: REFUNDS_PER_TX }));
      // Zero means the rest can't receive the token right now. Don't pay a fee to learn that.
      if ((await build()).result.unwrap() === 0) continue;
      const sent = await send(build);
      sends.push(sent.done);
      paid += sent.value;
    }
    return { paid, sends };
  });

/** Sends the bonus nobody earned back to the organiser. */
export const returnBonus = (id: number) =>
  guarded(async () => {
    const { client } = await clientFor("visitor");
    return (await send(() => onceOpen(() => client.reclaim({ id })))).done;
  });

export const payOut = (id: number) =>
  guarded(async () => {
    const { client } = await clientFor("visitor");
    return (await send(async () => checked(await client.payout({ id })))).done;
  });
