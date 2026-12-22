"use client";

import { Drawer } from "@base-ui/react/drawer";
import { useId, useRef, useState } from "react";
import type { Campaign } from "@/lib/campaign";
import { MAX_NAME_BYTES, TOKEN, byteLength, txUrl } from "@/lib/config";
import { bonusFor, show } from "@/lib/money";
import { holdWalletWindow, useWallet } from "@/lib/my-address";
import type { Step } from "@/lib/test-account";
import { ByteCount, Fee, PRIMARY, Row, SECONDARY, Sheet, Short, readyText, sendingText, stepText } from "./sheet";
import { SignsWith, WalletPicker } from "./wallet-picker";

type Phase =
  | { at: "preparing"; step: Step }
  | { at: "short"; need: bigint }
  | { at: "swapping"; need: bigint }
  | { at: "ready"; maxFee: bigint }
  | { at: "sending"; maxFee: bigint }
  | { at: "done"; n: number; hash: string }
  | { at: "failed"; message: string; again: string };

export function PledgeDrawer({
  campaign,
  amount,
  bonus,
  refresh,
  onPledged,
  onActive,
  onSee,
}: {
  campaign: Campaign;
  amount: bigint | null;
  bonus: bigint;
  refresh: () => Promise<Campaign | null>;
  onPledged: (n: number, ledger: number) => Promise<void>;
  /** True from opening until fully closed, so the page keeps this mounted even if the campaign ends meanwhile. */
  onActive: (active: boolean) => void;
  onSee: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phase, setPhase] = useState<Phase>({ at: "preparing", step: "account" });
  // What the backer is agreeing to. Frozen while the drawer is open, so a background refresh
  // can't change the terms under their finger.
  const [terms, setTerms] = useState({ amount: BigInt(0), bonus: BigInt(0) });
  const [picking, setPicking] = useState(false);
  const wallet = useWallet();
  const run = useRef(0);
  const nameId = useId();
  const used = byteLength(name.trim());
  const nameOk = used <= MAX_NAME_BYTES;

  async function prepare(t: typeof terms) {
    const me = ++run.current;
    setTerms(t);
    setPhase({ at: "preparing", step: "account" });
    try {
      const { reviewPledge } = await import("@/lib/actions");
      const found = await reviewPledge({ id: campaign.id, name: "", amount: t.amount, minBonus: t.bonus }, (step) => {
        if (run.current === me) setPhase({ at: "preparing", step });
      });
      if (run.current === me) setPhase("short" in found ? { at: "short", need: found.short } : { at: "ready", maxFee: found.maxFee });
    } catch (e) {
      if (run.current === me) await fail(e);
    }
  }

  async function fail(e: unknown) {
    const error = e as Error & { kind?: string };
    if (error.kind === "bonus-taken") {
      const now = await refresh();
      const next = now ? bonusFor(terms.amount, now) : BigInt(0);
      // The old terms are off the table, so stop showing them.
      setTerms({ amount: terms.amount, bonus: next });
      setPhase({
        at: "failed",
        message: `Someone pledged first, so ${next > 0 ? `your bonus would now be ${show(next)}` : "the bonus places are gone"}. Your ${show(terms.amount)} ${TOKEN.code} hasn’t moved.`,
        again: "Review the new terms",
      });
    } else setPhase({ at: "failed", message: error.message, again: "Try again" });
  }

  async function swap(need: bigint) {
    let close = () => {};
    setPhase({ at: "swapping", need });
    try {
      close = holdWalletWindow();
      const { getUsdc } = await import("@/lib/actions");
      await getUsdc(terms.amount);
      await prepare(terms);
    } catch (e) {
      close();
      await fail(e);
    }
  }

  async function send() {
    if (phase.at !== "ready" || !nameOk) return;
    let close = () => {};
    setPhase({ at: "sending", maxFee: phase.maxFee });
    try {
      close = holdWalletWindow();
      const { pledge } = await import("@/lib/actions");
      const done = await pledge({ id: campaign.id, name: name.trim(), amount: terms.amount, minBonus: terms.bonus });
      setPhase({ at: "done", ...done });
      await onPledged(done.n, done.ledger);
    } catch (e) {
      close();
      await fail(e);
    }
  }

  const sending = phase.at === "sending" || phase.at === "swapping";
  const fee = "maxFee" in phase ? phase.maxFee : null;

  return (
    <Drawer.Root
      open={open}
      onOpenChangeComplete={(isOpen) => {
        if (isOpen) return;
        if (phase.at === "done") onSee();
        onActive(false);
      }}
      onOpenChange={(next) => {
        if (sending) return;
        setPicking(false);
        setOpen(next);
        if (next) onActive(true);
        if (next && amount !== null) void prepare({ amount, bonus });
        else run.current++;
      }}
    >
      <Drawer.Trigger
        disabled={amount === null}
        className={`flex-1 ${PRIMARY}`}
      >
        Pledge {amount === null ? "" : show(amount)}
      </Drawer.Trigger>
      <Sheet>
              {phase.at === "done" ? (
                <div>
                  <Drawer.Title className="font-display text-h2 font-extrabold">You’re #{phase.n} in line.</Drawer.Title>
                  <Drawer.Description className="mt-2 text-text-muted">
                    {show(terms.amount)} {TOKEN.code} is in, confirmed by the network.{" "}
                    {campaign.pledged >= campaign.target ? "The target is met." : `If the campaign misses its target, ${show(terms.amount + terms.bonus)} comes back to you.`}
                  </Drawer.Description>
                  <p className="mt-2 text-text-muted">To find it again, open Yours at the top of any page{wallet === "test" ? " in this browser" : ""}.</p>
                  <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Drawer.Close className={PRIMARY}>See your bricks</Drawer.Close>
                    <a href={txUrl(phase.hash)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">
                      View the transaction
                    </a>
                  </div>
                </div>
              ) : picking ? (
                <div>
                  <Drawer.Title className="mb-4 font-display text-h2 font-extrabold">Sign with</Drawer.Title>
                  <WalletPicker
                    onPicked={() => {
                      setPicking(false);
                      void prepare(terms);
                    }}
                  />
                  <button type="button" onClick={() => setPicking(false)} className={SECONDARY}>
                    Back
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void send();
                  }}
                >
                  <Drawer.Title className="font-display text-h2 font-extrabold">
                    Pledge {show(terms.amount)} {TOKEN.code}
                  </Drawer.Title>
                  <Drawer.Description className="mt-1 text-text-muted">{campaign.title}</Drawer.Description>

                  <dl className="mt-4 divide-y divide-divider border-y-2 border-text tabular-nums">
                    <Row label="If the target is met">you pay {show(terms.amount)}</Row>
                    <Row label="If it misses">
                      {show(terms.amount + terms.bonus)} back
                      {terms.bonus > 0 && <span className="chip ml-2 px-1.5 text-small">+{show(terms.bonus)} bonus</span>}
                    </Row>
                    <Fee max={fee} idle={phase.at === "short" || phase.at === "swapping" || phase.at === "failed"} />
                    <SignsWith disabled={sending} onChange={() => setPicking(true)} />
                  </dl>
                  <p className="mt-3 text-small text-text-muted">The fee goes to the network, so it doesn’t come back with a refund.</p>
                  {terms.bonus > 0 && (
                    <p className="mt-2 text-small text-pretty">
                      <strong className="font-semibold">Your {show(terms.bonus)} bonus is protected.</strong> If someone pledges first and it would shrink, your pledge is refused and
                      your {show(terms.amount)} {TOKEN.code} stays with you.
                    </p>
                  )}

                  <div className="mt-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <label htmlFor={nameId} className="font-semibold">
                        Name on your bricks <span className="font-normal text-text-muted">(optional)</span>
                      </label>
                      <ByteCount used={used} max={MAX_NAME_BYTES} />
                    </div>
                    <input
                      id={nameId}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={sending}
                      autoComplete="off"
                      aria-invalid={!nameOk}
                      aria-describedby={`${nameId}-note`}
                      className="well mt-1.5 h-12 w-full rounded-md border-2 border-border bg-white px-3"
                    />
                    <p id={`${nameId}-note`} className={`mt-1.5 text-small ${nameOk ? "text-text-muted" : "font-semibold text-danger"}`}>
                      {nameOk ? "Public and permanent. It can’t be edited or removed later." : "That’s too long. Accents and emoji take more than one byte each."}
                    </p>
                  </div>

                  <div role="status" className="mt-4 min-h-10 text-small">
                    {phase.at === "preparing" && stepText(phase.step)}
                    {(phase.at === "short" || phase.at === "swapping") && <Short need={phase.need} wallet={wallet} working={phase.at === "swapping"} />}
                    {phase.at === "ready" && readyText(wallet)}
                    {phase.at === "sending" && sendingText(wallet)}
                    {phase.at === "failed" && <span className="font-semibold text-danger">{phase.message}</span>}
                  </div>
                  <div className="mt-2 flex gap-2">
                    {phase.at === "failed" ? (
                      <button
                        type="button"
                        onClick={() => void prepare({ amount: terms.amount, bonus: bonusFor(terms.amount, campaign) })}
                        className={`flex-1 ${PRIMARY}`}
                      >
                        {phase.again}
                      </button>
                    ) : phase.at === "short" || phase.at === "swapping" ? (
                      <button type="button" onClick={() => void swap(phase.need)} disabled={phase.at === "swapping"} className={`flex-1 ${PRIMARY}`}>
                        {phase.at === "swapping" ? "Waiting…" : `Get ${show(phase.need)} test ${TOKEN.code}`}
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={phase.at !== "ready" || !nameOk}
                        className={`flex-1 ${PRIMARY}`}
                      >
                        {sending ? "Confirming…" : `Sign and pledge ${show(terms.amount)}`}
                      </button>
                    )}
                    <Drawer.Close disabled={sending} className={SECONDARY}>
                      Cancel
                    </Drawer.Close>
                  </div>
                </form>
              )}
      </Sheet>
    </Drawer.Root>
  );
}
