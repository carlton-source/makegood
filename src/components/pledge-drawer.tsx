"use client";

import { Drawer } from "@base-ui/react/drawer";
import { useId, useRef, useState } from "react";
import type { Campaign } from "@/lib/campaign";
import { MAX_NAME_BYTES, TOKEN, txUrl } from "@/lib/config";
import { bonusFor, show } from "@/lib/money";
import type { Step } from "@/lib/test-account";

const STEPS: Record<Step, string> = {
  account: "Making you a free test account…",
  money: `Swapping free test XLM for ${TOKEN.code}…`,
  fee: "Working out the network fee…",
};
const bytes = (s: string) => new TextEncoder().encode(s).length;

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
  onSee,
}: {
  campaign: Campaign;
  amount: bigint | null;
  bonus: bigint;
  refresh: () => Promise<Campaign | null>;
  onPledged: (n: number) => Promise<void>;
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
  const used = bytes(name.trim());
  const nameOk = used <= MAX_NAME_BYTES;

  async function prepare(t: typeof terms) {
    const me = ++run.current;
    setTerms(t);
    setPhase({ at: "preparing", step: "account" });
    try {
      const { review } = await import("@/lib/test-account");
      const { maxFee } = await review({ id: campaign.id, name: "", amount: t.amount, minBonus: t.bonus }, (step) => {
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
      const { pledge } = await import("@/lib/test-account");
      const done = await pledge({ id: campaign.id, name: name.trim(), amount: terms.amount, minBonus: terms.bonus });
      setPhase({ at: "done", ...done });
      await onPledged(done.n);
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
        if (!isOpen && phase.at === "done") onSee();
      }}
      onOpenChange={(next) => {
        if (sending) return;
        setOpen(next);
        if (next && amount !== null) void prepare({ amount, bonus });
        else run.current++;
      }}
    >
      <Drawer.Trigger
        disabled={amount === null}
        className="press h-13 flex-1 rounded-sm bg-accent px-4 text-lg font-semibold text-white tabular-nums disabled:opacity-60"
      >
        Pledge {amount === null ? "" : show(amount)}
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Backdrop className="drawer-back" />
        <Drawer.Viewport className="fixed inset-0 flex items-end justify-center">
          <Drawer.Popup className="drawer max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-md bg-surface-raised px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] outline-none sm:px-6">
            <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-divider" />
            <Drawer.Content>
              {phase.at === "done" ? (
                <div>
                  <Drawer.Title className="font-display text-h2 font-extrabold">You’re #{phase.n} in line.</Drawer.Title>
                  <Drawer.Description className="mt-2 text-text-muted">
                    {show(terms.amount)} {TOKEN.code} is in, confirmed by the network. If the campaign misses its target, {show(terms.amount + terms.bonus)} comes back to you.
                  </Drawer.Description>
                  <div className="mt-5 flex flex-wrap items-center gap-4">
                    <Drawer.Close className="press h-13 rounded-sm bg-accent px-6 text-lg font-semibold text-white">See your bricks</Drawer.Close>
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
                    <Row label="Network fee">{fee === null ? <Pending /> : <>up to {show(fee)} test XLM</>}</Row>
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
                      <span className={`text-small tabular-nums ${nameOk ? "text-text-muted" : "font-semibold text-danger"}`}>
                        {used} of {MAX_NAME_BYTES} bytes
                      </span>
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
                    {phase.at === "preparing" && STEPS[phase.step]}
                    {phase.at === "ready" && "Ready. A test account in this browser signs it, so you don’t need a wallet."}
                    {sending && "Sent. Waiting for the network to confirm…"}
                    {phase.at === "failed" && <span className="font-semibold text-danger">{phase.message}</span>}
                  </div>
                  <div className="mt-2 flex gap-2">
                    {phase.at === "failed" ? (
                      <button
                        type="button"
                        onClick={() => void prepare({ amount: terms.amount, bonus: bonusFor(terms.amount, campaign) })}
                        className="press h-13 flex-1 rounded-sm bg-accent px-4 text-lg font-semibold text-white"
                      >
                        {phase.again}
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={phase.at !== "ready" || !nameOk}
                        className="press h-13 flex-1 rounded-sm bg-accent px-4 text-lg font-semibold text-white tabular-nums disabled:opacity-60"
                      >
                        {sending ? "Confirming…" : `Sign and pledge ${show(terms.amount)}`}
                      </button>
                    )}
                    <Drawer.Close disabled={sending} className="press h-13 rounded-sm border-2 border-border px-5 font-semibold disabled:opacity-60">
                      Cancel
                    </Drawer.Close>
                  </div>
                </form>
              )}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt>{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

function Pending() {
  return <span role="img" aria-label="working it out" className="inline-block h-4 w-28 animate-pulse rounded-sm bg-divider" />;
}
