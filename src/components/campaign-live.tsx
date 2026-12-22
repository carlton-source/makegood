"use client";

import NumberFlow from "@number-flow/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { type Campaign, decode, statusOf } from "@/lib/campaign";
import { TOKEN } from "@/lib/config";
import { bonusFor, lockedBonus, parseAmount, show, toNumber } from "@/lib/money";
import { useMyAddress } from "@/lib/my-address";
import { useNow } from "@/lib/use-now";
import { CopyLink } from "./copy-link";
import { Line } from "./line";
import { PledgeDrawer } from "./pledge-drawer";
import { Settle } from "./settle";
import { Wall } from "./wall";

const SPIN = { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" };
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "ends 20 Feb 2027", or a countdown once it's under an hour. */
function ending(deadline: number, now: number) {
  const left = deadline - now;
  if (left <= 0) return "ended";
  if (left >= 3600) return `ends ${day.format(deadline * 1000)}`;
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`;
}

/** With `intro`, the page leads with the product. Without it, the campaign is the page. */
export function CampaignLive({ initial, intro, suggested }: { initial: Campaign; intro?: { headline: string; lede: string }; suggested: string }) {
  const noteId = useId();
  const [c, setCampaign] = useState(initial);
  const [text, setText] = useState(suggested);
  const [stale, setStale] = useState(false);
  const [pledging, setPledging] = useState(false);
  const [newest, setNewest] = useState<number | null>(null);

  const wall = useRef<HTMLDivElement>(null);

  /** Pass the ledger of a change just made, and it reads again until it has caught up. */
  const refresh = useCallback(async (since = 0) => {
    try {
      let next: Campaign;
      for (let tries = 0; ; tries++) {
        const r = await fetch(`/api/campaign/${initial.id}`);
        if (!r.ok) throw new Error();
        next = decode(await r.text());
        if (next.ledger >= since || tries === 10) break;
        await new Promise((done) => setTimeout(done, 1000));
      }
      // A slower server can answer with an older ledger; never step backwards.
      setCampaign((now) => (next.ledger >= now.ledger ? next : now));
      setStale(false);
      return next;
    } catch {
      setStale(true);
      return null;
    }
  }, [initial.id]);

  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), 20_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const left = c.target - c.pledged;
  const amount = parseAmount(text);
  const tooMuch = amount !== null && left > 0 && amount > left;
  const ok = amount !== null && !tooMuch && left > 0;
  const bonus = ok ? bonusFor(amount, c) : BigInt(0);
  const now = useNow(Math.floor(Date.parse(c.readAt) / 1000));
  const status = statusOf(c, now);
  const me = useMyAddress();
  const bonusLocked = lockedBonus(c.early, c.bonusBps);
  const earlyLeft = c.early > c.pledged ? c.early - c.pledged : BigInt(0);

  return (
    <>
      <section className="grid gap-6 overflow-x-clip px-4 pt-2 pb-8 sm:px-8 lg:grid-cols-[1.4fr_1fr] lg:items-end lg:gap-12">
        <div>
          <h1 className="font-display text-display sm:max-w-[18ch] font-extrabold tracking-[-0.025em] text-balance">{intro?.headline ?? c.title}</h1>
          {intro ? (
            <p className="mt-4 hidden max-w-[56ch] text-body text-pretty lg:block">{intro.lede}</p>
          ) : (
            <div className="mt-4 max-w-[56ch]">
              <p className="text-pretty">
                {status === "met"
                  ? "It reached its target, so the money goes where it was promised and nobody needs a refund."
                  : `${status === "open" ? "If this misses its target," : "This missed its target, so"} everyone is refunded in full, and the first ${show(c.early)} ${TOKEN.code} pledged comes back with ${c.bonusBps / 100}% extra.`}
              </p>
              {status === "open" && <CopyLink />}
            </div>
          )}
        </div>
        <div className="w-full max-w-md lg:justify-self-end">
          {intro && <h2 className="font-semibold">{c.title}</h2>}
          <p className="text-body text-text-muted tabular-nums">
            {show(c.pledged)} of {show(c.target)} {TOKEN.code} ·{" "}
            <span className={status === "open" && c.deadline - now < 3600 ? "font-semibold text-text" : ""}>{status === "met" ? "target met" : ending(c.deadline, now)}</span>
          </p>
          {status === "open" || pledging ? (
            <form
              onSubmit={(e) => e.preventDefault()}
              noValidate
            >
              <dl className="mt-3 grid grid-cols-2 gap-4 border-t-2 border-text pt-2">
                <Outcome label="Target met: you pay" value={ok ? toNumber(amount) : null} note="and it gets built" />
                <Outcome
                  label="Missed: you get back"
                  value={ok ? toNumber(amount + bonus) : null}
                  note={bonus > 0 ? `including ${show(bonus)} bonus` : "in full, no bonus"}
                />
              </dl>
              <div className="mt-3 flex gap-2">
                <label className="relative w-32 shrink-0">
                  <span className="sr-only">Amount to pledge in {TOKEN.code}</span>
                  <input
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      setNewest(null);
                    }}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-invalid={!ok}
                    aria-describedby={noteId}
                    className="h-13 w-full rounded-sm border-2 border-border bg-white pr-13 pl-3 text-lg font-semibold tabular-nums"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-small text-text-muted">{TOKEN.code}</span>
                </label>
                <PledgeDrawer
                  campaign={c}
                  amount={ok ? amount : null}
                  bonus={bonus}
                  refresh={refresh}
                  onActive={setPledging}
                  onPledged={async (n, ledger) => {
                    setNewest(n);
                    await refresh(ledger);
                  }}
                  onSee={() => wall.current?.scrollIntoView({ block: "end", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })}
                />
              </div>
              <p id={noteId} role="status" className={`mt-2 min-h-6 text-body ${ok || left <= 0 ? "text-text-muted" : "font-semibold text-danger"}`}>
                {left <= 0
                  ? "The target is met."
                  : amount === null
                  ? "Enter an amount, like 25 or 12.50."
                  : tooMuch
                    ? `Only ${show(left)} ${TOKEN.code} is still needed.`
                    : earlyLeft > 0
                      ? `The next ${show(earlyLeft)} ${TOKEN.code} still earns the ${c.bonusBps / 100}% bonus.`
                      : "The bonus places are gone. A miss still refunds you in full."}
              </p>
            </form>
          ) : (
            <Settle campaign={c} status={status} me={me} refresh={refresh} />
          )}
        </div>
      </section>

      <div data-signature ref={wall} className="scroll-mb-4">
        <Wall campaign={c} you={ok && status === "open" && newest === null ? toNumber(amount) : 0} newest={newest} />
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 bg-turf px-4 py-3 text-small text-white sm:px-8">
        <Key className="bg-bonus">first {show(c.early)}: refund plus {c.bonusBps / 100}%</Key>
        <Key className="bg-brick">after that: refund in full</Key>
        <span className="tabular-nums sm:ml-auto">
          {stale ? "Couldn’t refresh. Showing the last read: " : "Read from "}Stellar testnet, ledger {c.ledger.toLocaleString("en-GB")}, {time.format(Date.parse(c.readAt))} UTC. Test money.
        </span>
      </div>

      <section className="bg-surface-raised px-4 py-(--gap) sm:px-8">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.6fr] lg:gap-12">
          <div>
            <h2 className="font-display text-h2 font-extrabold tracking-tight">{status === "open" ? "The line so far" : "The line"}</h2>
            <p className="mt-3 max-w-[48ch] text-pretty text-text-muted">
              Places are numbered in the order pledges arrive and can’t be changed. The bonus, {show(bonusLocked)} {TOKEN.code}, was
              locked in the contract before place #1 was taken.
            </p>
          </div>
          <Line campaign={c} me={me} settled={status === "missed" && c.pledges.length > 0 && c.pledges.every((p) => p.refunded)} />
        </div>
      </section>
    </>
  );
}

function Outcome({ label, value, note }: { label: string; value: number | null; note: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <span className="block font-display text-figure font-extrabold tabular-nums">
          {value === null ? "–" : <NumberFlow value={value} locales="en-GB" format={{ minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }} transformTiming={SPIN} spinTiming={SPIN} opacityTiming={SPIN} />}
        </span>
        <span className="block text-text-muted">{note}</span>
      </dd>
    </div>
  );
}

function Key({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2 tabular-nums">
      <i className={`h-3 w-6 rounded-[2px] ${className}`} />
      <span>{children}</span>
    </span>
  );
}
