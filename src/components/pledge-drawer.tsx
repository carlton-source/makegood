"use client";

import { Drawer } from "@base-ui/react/drawer";
import { useId, useRef, useState } from "react";
import type { Campaign } from "@/lib/campaign";
import { MAX_NAME_BYTES, TOKEN, byteLength, txUrl } from "@/lib/config";
import { bonusFor, show } from "@/lib/money";
import type { Step } from "@/lib/test-account";
import { ByteCount, Fee, PRIMARY, Row, SECONDARY, Sheet, stepText } from "./sheet";

type Phase =
  | { at: "preparing"; step: Step }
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
      const maxFee = await reviewPledge({ id: campaign.id, name: "", amount: t.amount, minBonus: t.bonus }, (step) => {
        if (run.current === me) setPhase({ at: "preparing", step });
      });
      if (run.current === me) setPhase({ at: "ready", maxFee });
    } catch (e) {
      if (run.current === me) await fail(e);
    }
  }

  async function fail(e: unknown) {
    const error = e as Error & { kind?: string };
    if (error.kind === "bonus-taken") {
      const now = await refresh();
      const next = now ? bonusFor(terms.amount, now) : BigInt(0);
      setPhase({
        at: "failed",
        message: `Someone pledged first, so your bonus would now be ${show(next)} ${TOKEN.code}. Nothing was sent.`,
        again: "Review the new terms",
      });
    } else setPhase({ at: "failed", message: error.message, again: "Try again" });
  }

  async function send() {
    if (phase.at !== "ready" || !nameOk) return;
    setPhase({ at: "sending", maxFee: phase.maxFee });
    try {
      const { pledge } = await import("@/lib/actions");
      const done = await pledge({ id: campaign.id, name: name.trim(), amount: terms.amount, minBonus: terms.bonus });
      setPhase({ at: "done", ...done });
      await onPledged(done.n, done.ledger);
    } catch (e) {
      await fail(e);
    }
  }

  const sending = phase.at === "sending";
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
                  <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Drawer.Close className={PRIMARY}>See your bricks</Drawer.Close>
                    <a href={txUrl(phase.hash)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">
                      View the transaction
                    </a>
                  </div>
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
                      {terms.bonus > 0 && <span className="ml-2 rounded-sm bg-bonus px-1.5 text-small">+{show(terms.bonus)} bonus</span>}
                    </Row>
                    <Fee max={fee} />
                  </dl>
                  <p className="mt-3 text-small text-text-muted">The fee goes to the network, so it doesn’t come back with a refund.</p>
                  {terms.bonus > 0 && (
                    <p className="mt-2 text-small text-pretty">
                      <strong className="font-semibold">Your {show(terms.bonus)} bonus is protected.</strong> If someone pledges first and it would shrink, your pledge is refused and
                      nothing leaves your account.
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
                      className="mt-1.5 h-12 w-full rounded-sm border-2 border-border bg-white px-3"
                    />
                    <p id={`${nameId}-note`} className={`mt-1.5 text-small ${nameOk ? "text-text-muted" : "font-semibold text-danger"}`}>
                      {nameOk ? "Public and permanent. It can’t be edited or removed later." : "That’s too long. Accents and emoji take more than one byte each."}
                    </p>
                  </div>

                  <div role="status" className="mt-4 min-h-10 text-small">
                    {phase.at === "preparing" && stepText(phase.step)}
                    {phase.at === "ready" && "Ready. A test account in this browser signs it, so you don’t need a wallet."}
                    {sending && "Sent. Waiting for the network to confirm…"}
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
