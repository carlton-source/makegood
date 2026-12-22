"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { type Campaign, type Yours, decode, ending, statusOf } from "@/lib/campaign";
import { FEATURED, TOKEN } from "@/lib/config";
import { bonusEarned, lockedBonus, show } from "@/lib/money";
import { WALLETS, shortAddress, useMyAddress, useWallet } from "@/lib/my-address";
import { useNow } from "@/lib/use-now";
import { SECONDARY } from "./sheet";

const ZERO = BigInt(0);
const never = () => () => {};
/** False in the server's HTML, where nobody's account is known yet. */
const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);

type Read = { address: string; found: Yours | null };

/** What someone started, pledged to or gets paid by, with anything waiting on them first. */
export function YoursList() {
  const address = useMyAddress();
  const wallet = useWallet();
  const inBrowser = useInBrowser();
  const [read, setRead] = useState<Read | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!address) return;
    let current = true;
    fetch(`/api/yours/${address}`)
      .then(async (r) => (r.ok ? decode<Yours>(await r.text()) : null))
      .catch(() => null)
      .then((found) => current && setRead({ address, found }));
    return () => {
      current = false;
    };
  }, [address, tries]);

  const mine = read?.address === address ? read : null;
  const waiting = !inBrowser || (address !== null && mine === null);

  return (
    <>
      <section className="px-4 pt-2 pb-8 sm:px-8">
        <h1 className="painted font-display text-display font-extrabold tracking-[-0.025em]">Yours</h1>
        <p className="mt-4 max-w-[56ch] text-pretty">
          The campaigns you started and the ones you pledged to.
          {inBrowser && address && ` Showing ${wallet === "test" ? "this browser’s test account" : WALLETS[wallet]}, ${shortAddress(address)}.`}
        </p>
      </section>
      <section className="paper min-h-80 px-4 py-(--gap) sm:px-8" aria-busy={waiting}>
        {waiting ? (
          <p role="status">Reading the contract on Stellar testnet…</p>
        ) : mine && !mine.found ? (
          <div role="status">
            <p className="font-semibold">Stellar testnet didn’t answer.</p>
            <p className="mt-1 text-text-muted">Your money isn’t affected: pledges live in the contract, not on this page.</p>
            <button
              type="button"
              onClick={() => {
                setRead(null);
                setTries((n) => n + 1);
              }}
              className={`mt-4 ${SECONDARY}`}
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            {mine?.found && !mine.found.complete && (
              <p className="mb-6 max-w-[64ch] font-semibold">Some older records couldn’t be read, so something of yours may be missing from this list. It’s still in the contract.</p>
            )}
            {address && mine?.found && mine.found.campaigns.length > 0 ? <List campaigns={mine.found.campaigns} me={address} /> : <Nothing />}
          </>
        )}
      </section>
    </>
  );
}

function Nothing() {
  return (
    <div className="max-w-[56ch]">
      <h2 className="font-display text-h2 font-extrabold tracking-tight">Nothing here yet.</h2>
      <p className="mt-3 text-pretty text-text-muted">Pledge to a campaign or start one, and it’s listed here. If you used a wallet or another browser before, switch to that one.</p>
      <p className="mt-3 flex flex-wrap gap-x-6">
        <Link href={`/c/${FEATURED}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
          Pledge to an open campaign
        </Link>
        <Link href="/start" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
          Start a campaign
        </Link>
      </p>
    </div>
  );
}

type Item = { c: Campaign; state: string; todo: string | null; open: boolean };

function describe(c: Campaign, me: string, now: number): Item {
  const status = statusOf(c, now);
  const base = { c, open: status === "open" };
  if (status === "open") return { ...base, todo: null, state: `${show(c.pledged)} of ${show(c.target)} ${TOKEN.code} · ${ending(c.deadline, now)}` };
  if (status === "met") {
    return c.settled
      ? { ...base, todo: null, state: `Target met. ${show(c.target)} ${TOKEN.code} went to the payee.` }
      : { ...base, todo: "Go and pay out", state: `Target met. ${show(c.target)} ${TOKEN.code} is ready for the payee.` };
  }
  const owed = c.pledges.filter((p) => !p.refunded).reduce((sum, p) => sum + p.amount + p.bonus, ZERO);
  if (owed > ZERO) return { ...base, todo: "Go and refund everyone", state: `Missed its target. ${show(owed)} ${TOKEN.code} is waiting to go back.` };
  const unused = lockedBonus(c.early, c.bonusBps) - bonusEarned(c);
  const over = c.pledges.length > 0 ? "Missed its target. Every backer has been refunded." : "Ended with no pledges.";
  return c.organiser === me && !c.settled && unused > ZERO
    ? { ...base, todo: "Go and get it back", state: `${over} ${show(unused)} ${TOKEN.code} of your bonus wasn’t used.` }
    : { ...base, todo: null, state: over };
}

function List({ campaigns, me }: { campaigns: Campaign[]; me: string }) {
  const now = useNow(Math.floor(Date.parse(campaigns[0].readAt) / 1000));
  const rank = (i: Item) => (i.todo ? 0 : i.open ? 1 : 2);
  const items = campaigns
    .map((c) => describe(c, me, now))
    .sort((a, b) => rank(a) - rank(b) || (a.open && b.open ? a.c.deadline - b.c.deadline : b.c.id - a.c.id));
  const waiting = items.filter((i) => i.todo).length;

  return (
    <>
      <h2 className="font-display text-h2 font-extrabold tracking-tight">
        {waiting === 0 ? "Nothing needs you right now." : waiting === 1 ? "One of these needs someone to press send." : `${waiting} of these need someone to press send.`}
      </h2>
      <ul className="mt-6 border-t-2 border-text">
        {items.map((i) => (
          <Entry key={i.c.id} item={i} me={me} />
        ))}
      </ul>
    </>
  );
}

function Entry({ item: { c, state, todo, open }, me }: { item: Item; me: string }) {
  const mine = c.pledges.filter((p) => p.backer === me);
  const put = mine.reduce((sum, p) => sum + p.amount, ZERO);
  const back = mine.reduce((sum, p) => sum + p.amount + p.bonus, ZERO);
  const met = c.pledged >= c.target;
  const paid = mine.length > 0 && mine.every((p) => p.refunded);
  const roles = [c.organiser === me && "You started this", c.payee === me && (met ? (c.settled ? "you were paid" : "you get paid") : open ? "you get paid if it’s met" : null)].filter(Boolean).join(", and ");

  return (
    <li className="relative border-b border-divider py-6">
      <div className="grid gap-x-12 gap-y-3 lg:grid-cols-[1fr_1.2fr]">
        <div className="min-w-0">
          <h3 className="font-display text-h3 font-extrabold tracking-tight text-pretty wrap-anywhere">
            {/* The whole entry is the link. */}
            <Link href={`/c/${c.id}`} className="underline-offset-4 after:absolute after:inset-0 after:z-10 hover:underline">
              {c.title}
            </Link>
          </h3>
          <p className="mt-1 text-pretty tabular-nums">{state}</p>
          {roles && <p className="mt-1 text-text-muted">{roles[0].toUpperCase() + roles.slice(1)}.</p>}
        </div>
        <div className="min-w-0">
          <Strip campaign={c} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 tabular-nums">
            {mine.length > 0 ? (
              <p>
                You’re {mine.map((p) => `#${p.n}`).join(", ")} with {show(put)} in.{" "}
                {!met && (
                  <span className={back > put ? "chip px-1.5 font-semibold" : "font-semibold"}>
                    {show(back)} {paid ? "came back" : open ? "back if it misses" : "to come back"}
                  </span>
                )}
              </p>
            ) : (
              <p className="text-text-muted">{c.pledges.length === 0 ? "No pledges yet." : `${c.pledges.length} ${c.pledges.length === 1 ? "pledge" : "pledges"} so far.`}</p>
            )}
            {todo && (
              <span aria-hidden className="key inline-flex h-11 items-center rounded-md px-4 font-semibold text-white">
                {todo}
              </span>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/** The campaign as one course of brick: each pledge its share of the target, holes where money went back. */
function Strip({ campaign: c }: { campaign: Campaign }) {
  const share = (x: bigint) => (Number(x) / Number(c.target)) * 100;
  const stones = c.pledges.flatMap((p, i) => {
    const from = c.pledges.slice(0, i).reduce((sum, q) => sum + q.amount, ZERO);
    const to = from + p.amount;
    const cut = from < c.early && to > c.early ? [from, c.early, to] : [from, to];
    return cut.slice(1).map((end, k) => ({ from: cut[k], to: end, gone: p.refunded }));
  });
  if (c.pledged < c.target) stones.push({ from: c.pledged, to: c.target, gone: false });
  return (
    <div aria-hidden className="wall strip">
      <div className="course">
        {stones.map((s) => (
          <span
            key={`${s.from}`}
            className="brick"
            data-kind={s.from >= c.pledged ? "gap" : s.from < c.early ? "bonus" : "plain"}
            data-gone={s.gone || undefined}
            style={{ left: `calc(${share(s.from)}% + 1px)`, width: `max(2px, calc(${share(s.to - s.from)}% - 2px))` }}
          />
        ))}
      </div>
    </div>
  );
}
