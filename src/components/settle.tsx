"use client";

import { useState } from "react";
import type { Done } from "@/lib/actions";
import type { Campaign, Status } from "@/lib/campaign";
import { TOKEN, txUrl } from "@/lib/config";
import { bonusEarned, lockedBonus, show } from "@/lib/money";
import { WALLETS, holdWalletWindow, useWallet } from "@/lib/my-address";
import { PRIMARY } from "./sheet";

type Working = "refund" | "bonus" | "pay" | null;

/** What happens once a campaign is over. Anyone can press these; the money only goes where it's owed. */
export function Settle({ campaign: c, status, me, refresh }: { campaign: Campaign; status: Status; me: string | null; refresh: (since?: number) => Promise<unknown> }) {
  const wallet = useWallet();
  const [working, setWorking] = useState<Working>(null);
  const [error, setError] = useState<string | null>(null);
  /** The fee to bring this campaign back from the archive, waiting for a yes. */
  const [ask, setAsk] = useState<{ kind: Exclude<Working, null>; fee: bigint } | null>(null);
  const [sent, setSent] = useState<{ label: string; hash: string }[]>([]);

  async function run(kind: Exclude<Working, null>) {
    const agreed = ask?.kind === kind ? ask.fee : BigInt(0);
    setWorking(kind);
    setError(null);
    setAsk(null);
    let since = 0;
    let close = () => {};
    const record = (label: string, done: Done) => {
      since = Math.max(since, done.ledger);
      setSent((s) => [...s, { label, hash: done.hash }]);
    };
    let asking = false;
    const stop = (fee: bigint) => {
      asking = since === 0;
      close();
      setAsk({ kind, fee });
    };
    try {
      close = holdWalletWindow();
      const actions = await import("@/lib/actions");
      if (kind === "refund") {
        const { paid, sends, ...rest } = await actions.refundEveryone(c, agreed);
        sends.forEach((done) => record("the refund", done));
        if ("ask" in rest) stop(rest.ask);
        else if (paid === 0) setError(`These backers can’t receive ${TOKEN.code} right now. Their money stays in the contract until they can.`);
      } else if (kind === "bonus") {
        const got = await actions.returnBonus(c.id, agreed);
        if ("ask" in got) stop(got.ask);
        else record("the bonus return", got);
      } else {
        const got = await actions.payOut(c.id, agreed);
        if ("ask" in got) stop(got.ask);
        else record("the payout", got);
      }
    } catch (e) {
      close();
      setError((e as Error).message);
    }
    if (!asking) await refresh(since);
    setWorking(null);
  }

  const owed = c.pledges.filter((p) => !p.refunded);
  const owedTotal = owed.reduce((sum, p) => sum + p.amount + p.bonus, BigInt(0));
  const unearned = lockedBonus(c.early, c.bonusBps) - bonusEarned(c);
  const mine = c.pledges.filter((p) => p.backer === me);
  const myIn = mine.reduce((sum, p) => sum + p.amount, BigInt(0));
  const myBack = mine.reduce((sum, p) => sum + p.amount + p.bonus, BigInt(0));
  const iAmPaid = mine.length > 0 && mine.every((p) => p.refunded);

  return (
    <div className="mt-3 border-t-2 border-divider pt-3">
      {status === "met" ? (
        c.settled ? (
          <p className="font-semibold">Target met. {show(c.target)} {TOKEN.code} went to the payee, and the bonus went back to the organiser.</p>
        ) : (
          <>
            <p>
              <strong className="font-semibold">Target met.</strong> {show(c.target)} {TOKEN.code} is ready for the payee, and the bonus goes back to the organiser.
            </p>
            <button onClick={() => run("pay")} disabled={working !== null} className={`mt-3 w-full ${PRIMARY}`}>
              {working === "pay" ? "Confirming…" : `Pay out ${show(c.target)}`}
            </button>
          </>
        )
      ) : (
        <>
          {iAmPaid && (
            <dl className="mb-3 grid grid-cols-2 gap-4">
              <Figure label="You put in" value={show(myIn)} />
              <Figure label="You got back" value={show(myBack)} mark={myBack > myIn} />
            </dl>
          )}
          {owed.length > 0 ? (
            <>
              <p>
                <strong className="font-semibold">Time’s up, and the target was missed.</strong> {show(owedTotal)} {TOKEN.code} is owed{" "}
                {owed.every((p) => p.backer === me)
                  ? "to you"
                  : `to ${owed.length === 1 ? "one backer" : `${owed.length} places in line`}${mine.length > 0 && !iAmPaid ? `, including ${show(myBack)} to you` : ""}`}
                .
              </p>
              <button onClick={() => run("refund")} disabled={working !== null} className={`mt-3 w-full ${PRIMARY}`}>
                {working === "refund" ? "Confirming…" : `Refund everyone ${show(owedTotal)}`}
              </button>
              <p className="mt-2 text-text-muted">Anyone can send this. {ask ? "The" : "You pay a small network fee; the"} money only goes to the backers.</p>
            </>
          ) : c.pledges.length > 0 ? (
            <p className="font-semibold">Missed its target. Every backer has been refunded.</p>
          ) : (
            <p className="font-semibold">Time’s up. Nobody pledged, so there’s nothing to refund.</p>
          )}
          {owed.length === 0 && !c.settled && unearned > 0 && (
            <button
              onClick={() => run("bonus")}
              disabled={working !== null}
              className="press mt-2 inline-flex min-h-11 items-center text-left font-medium underline underline-offset-4 disabled:opacity-60"
            >
              {working === "bonus" ? "Confirming…" : `Send the unused ${show(unearned)} bonus back to the organiser`}
            </button>
          )}
        </>
      )}
      <div role="status" className="mt-2">
        {working !== null && wallet !== "test" && <p>Approve it in {WALLETS[wallet]}…</p>}
        {ask && (
          <p>
            <strong className="font-semibold">This one costs up to {show(ask.fee)} test XLM to send.</strong> Nobody has used this campaign for a while, so the network archived it. The money is still there; the fee brings it back. Press again to go ahead.
          </p>
        )}
        {error && <p className="font-semibold text-danger">{error}</p>}
        {sent.map((s) => (
          <a key={s.hash} href={txUrl(s.hash)} target="_blank" rel="noreferrer" className="mr-4 inline-flex min-h-11 items-center underline underline-offset-4">
            View {s.label}
          </a>
        ))}
      </div>
    </div>
  );
}

function Figure({ label, value, mark = false }: { label: string; value: string; mark?: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="font-display text-figure font-extrabold tabular-nums">
        <span data-bonus={mark || undefined} className={mark ? "tile carved -ml-1 inline-block px-3 py-1" : ""}>{value}</span>
      </dd>
    </div>
  );
}
