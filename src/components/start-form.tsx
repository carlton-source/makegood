"use client";

import { Drawer } from "@base-ui/react/drawer";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import type { NewCampaign } from "@/lib/actions";
import type { Campaign } from "@/lib/campaign";
import { MAX_TITLE_BYTES, TOKEN, byteLength } from "@/lib/config";
import { lockedBonus, parseAmount, show } from "@/lib/money";
import { holdWalletWindow, useWallet } from "@/lib/my-address";
import type { Step } from "@/lib/test-account";
import { ByteCount, Fee, PRIMARY, Row, SECONDARY, Sheet, Short, readyText, sendingText, stepText } from "./sheet";
import { Wall } from "./wall";
import { SignsWith, WalletPicker } from "./wallet-picker";

const LENGTHS = [
  { seconds: 10 * 60, label: "10 minutes" },
  { seconds: 86_400, label: "1 day" },
  { seconds: 7 * 86_400, label: "1 week" },
  { seconds: 30 * 86_400, label: "30 days" },
  { seconds: 90 * 86_400 - 600, label: "90 days, the longest allowed" },
];
const FIELD = "well mt-1.5 h-12 w-full rounded-md border-2 border-border bg-white px-3 aria-invalid:border-danger";
const ZERO = BigInt(0);

type Phase = { at: "preparing"; step: Step } | { at: "short"; need: bigint } | { at: "swapping"; need: bigint } | { at: "ready"; maxFee: bigint } | { at: "sending"; maxFee: bigint } | { at: "failed"; message: string };

export function StartForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("500");
  const [early, setEarly] = useState("200");
  const [percent, setPercent] = useState("10");
  const [seconds, setSeconds] = useState(LENGTHS[2].seconds);
  const [payTo, setPayTo] = useState<"me" | "other">("me");
  const [address, setAddress] = useState("");
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>({ at: "preparing", step: "account" });
  const [picking, setPicking] = useState(false);
  const wallet = useWallet();
  const run = useRef(0);
  const form = useRef<HTMLFormElement>(null);

  const targetUnits = parseAmount(target);
  const earlyUnits = parseAmount(early);
  const bps = /^\d{1,3}$/.test(percent) && Number(percent) >= 1 && Number(percent) <= 100 ? Number(percent) * 100 : null;
  const titleBytes = byteLength(title.trim());
  const errors = {
    title: titleBytes === 0 ? "Say what the money is for." : titleBytes > MAX_TITLE_BYTES ? "That’s too long. Accents and emoji take more than one byte each." : null,
    target: targetUnits === null ? "Enter an amount, like 500." : null,
    early: earlyUnits === null ? "Enter an amount, like 200." : targetUnits !== null && earlyUnits > targetUnits ? "This can’t be more than the target." : null,
    percent: bps === null ? "Enter a whole number from 1 to 100." : null,
    address: payTo === "other" && !/^G[A-Z2-7]{55}$/.test(address.trim()) ? "Enter a Stellar address. It starts with G and has 56 characters." : null,
  };
  const valid = Object.values(errors).every((e) => e === null);
  const bonus = earlyUnits !== null && bps !== null ? lockedBonus(earlyUnits, bps) : null;

  const plan: NewCampaign | null =
    valid && targetUnits !== null && earlyUnits !== null && bps !== null && bonus !== null
      ? { title: title.trim(), target: targetUnits, early: earlyUnits, bonusBps: bps, bonus, seconds, payee: payTo === "me" ? null : address.trim() }
      : null;

  async function review(p: NewCampaign) {
    const me = ++run.current;
    setPhase({ at: "preparing", step: "account" });
    try {
      const { reviewCreate } = await import("@/lib/actions");
      const found = await reviewCreate(p, (step) => run.current === me && setPhase({ at: "preparing", step }));
      if (run.current === me) setPhase("short" in found ? { at: "short", need: found.short } : { at: "ready", maxFee: found.maxFee });
    } catch (e) {
      if (run.current === me) setPhase({ at: "failed", message: (e as Error).message });
    }
  }

  async function swap(p: NewCampaign, need: bigint) {
    let close = () => {};
    setPhase({ at: "swapping", need });
    try {
      close = holdWalletWindow();
      const { getUsdc } = await import("@/lib/actions");
      await getUsdc(p.bonus);
      await review(p);
    } catch (e) {
      close();
      setPhase({ at: "failed", message: (e as Error).message });
    }
  }

  async function send() {
    if (phase.at !== "ready" || !plan) return;
    let close = () => {};
    setPhase({ at: "sending", maxFee: phase.maxFee });
    try {
      close = holdWalletWindow();
      const { createCampaign } = await import("@/lib/actions");
      const id = await createCampaign(plan);
      router.push(`/c/${id}`);
    } catch (e) {
      close();
      setPhase({ at: "failed", message: (e as Error).message });
    }
  }

  const preview: Campaign | null =
    targetUnits !== null && earlyUnits !== null && earlyUnits <= targetUnits && bps !== null
      ? { id: 0, title, organiser: "", payee: "", target: targetUnits, early: earlyUnits, bonusBps: bps, pledged: ZERO, deadline: 0, settled: false, pledges: [], ledger: 0, readAt: "" }
      : null;
  const at = (key: keyof typeof errors) => (tried ? errors[key] : null);
  const sending = phase.at === "sending" || phase.at === "swapping";
  const fee = "maxFee" in phase ? phase.maxFee : null;

  return (
    <>
      <form
        ref={form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!plan) {
            requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
            return;
          }
          setOpen(true);
          void review(plan);
        }}
        className="grid gap-8 px-4 pt-2 pb-8 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-16"
      >
        <div>
          <h1 className="painted max-w-[14ch] font-display text-display font-extrabold tracking-[-0.025em] text-balance">Put your money down first.</h1>
          <p className="mt-4 max-w-[52ch] text-pretty">
            You lock a bonus before anyone pledges. Reach the target and you get it back. Miss it, and it goes to the people who paid first. That’s what makes going first worth it.
          </p>
        </div>

        <div className="plate grid w-full max-w-xl gap-5 p-4 sm:p-6 lg:justify-self-end">
          <Field label="What’s it for?" error={at("title")} hint="Public and permanent. It can’t be edited or removed later." aside={<ByteCount used={titleBytes} max={MAX_TITLE_BYTES} />}>
            {(a) => <input {...a} className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New nets for the junior pitch" autoComplete="off" />}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={`Target in ${TOKEN.code}`} error={at("target")}>
              {(a) => <input {...a} className={`${FIELD} tabular-nums`} value={target} onChange={(e) => setTarget(e.target.value)} inputMode="decimal" autoComplete="off" />}
            </Field>
            <Field label="Open for">
              {(a) => (
                <select {...a} className={FIELD} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
                  {LENGTHS.map((l) => (
                    <option key={l.seconds} value={l.seconds}>
                      {l.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={`Bonus goes to the first ${TOKEN.code}`} error={at("early")}>
              {(a) => <input {...a} className={`${FIELD} tabular-nums`} value={early} onChange={(e) => setEarly(e.target.value)} inputMode="decimal" autoComplete="off" />}
            </Field>
            <Field label="Extra they get back, %" error={at("percent")}>
              {(a) => <input {...a} className={`${FIELD} tabular-nums`} value={percent} onChange={(e) => setPercent(e.target.value)} inputMode="numeric" autoComplete="off" />}
            </Field>
          </div>
          <fieldset>
            <legend className="font-semibold">Who gets paid if it’s met?</legend>
            <div className="mt-1 flex flex-wrap gap-x-6">
              {(["me", "other"] as const).map((v) => (
                <label key={v} className="inline-flex min-h-11 items-center gap-2">
                  <input type="radio" name="payee" checked={payTo === v} onChange={() => setPayTo(v)} className="size-5 accent-text" />
                  {v === "me" ? "Me" : "Another Stellar account"}
                </label>
              ))}
            </div>
          </fieldset>
          {payTo === "other" && (
            <Field label="Their Stellar address" error={at("address")} hint={`It must already be able to hold test ${TOKEN.code}. This can’t be changed later.`}>
              {(a) => <input {...a} className={FIELD} value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="off" spellCheck={false} />}
            </Field>
          )}
          <button type="submit" className={PRIMARY}>
            {bonus === null ? "Review" : `Review and lock ${show(bonus)}`}
          </button>
        </div>
      </form>

      {preview && <Wall campaign={preview} you={0} newest={null} />}
      <p className="turf z-10 px-4 pt-4 pb-3 text-small text-white sm:px-8">Your wall before anyone pledges. The pale bricks are the ones that earn the bonus.</p>

      <Drawer.Root
        open={open}
        onOpenChange={(next) => {
          if (sending) return;
          setPicking(false);
          setOpen(next);
          if (!next) run.current++;
        }}
      >
        <Sheet>
          {picking ? (
            <div>
              <Drawer.Title className="mb-4 font-display text-h2 font-extrabold">Sign with</Drawer.Title>
              <WalletPicker
                onPicked={() => {
                  setPicking(false);
                  if (plan) void review(plan);
                }}
              />
              <button type="button" onClick={() => setPicking(false)} className={SECONDARY}>
                Back
              </button>
            </div>
          ) : (
            <>
          <Drawer.Title className="font-display text-h2 font-extrabold text-balance break-words">{title.trim()}</Drawer.Title>
          <Drawer.Description className="mt-1 text-text-muted">Check this now. Nothing here can be changed once it’s open, by you or by us.</Drawer.Description>
          {plan && (
            <dl className="mt-4 divide-y divide-divider border-y-2 border-text tabular-nums">
              <Row label="Target">
                {show(plan.target)} {TOKEN.code}
              </Row>
              <Row label="Open for">{LENGTHS.find((l) => l.seconds === seconds)?.label.split(",")[0]}</Row>
              <Row label="You lock now">
                {show(plan.bonus)} {TOKEN.code}
              </Row>
              <Row label="If it’s met">you get {show(plan.bonus)} back</Row>
              <Row label="If it misses">early backers share up to {show(plan.bonus)}</Row>
              <Fee max={fee} idle={phase.at === "short" || phase.at === "swapping" || phase.at === "failed"} />
              <SignsWith disabled={sending} onChange={() => setPicking(true)} />
            </dl>
          )}
          <div role="status" className="mt-4 min-h-10 text-small">
            {phase.at === "preparing" && stepText(phase.step)}
            {(phase.at === "short" || phase.at === "swapping") && <Short need={phase.need} wallet={wallet} working={phase.at === "swapping"} />}
            {phase.at === "ready" && readyText(wallet)}
            {phase.at === "sending" && sendingText(wallet)}
            {phase.at === "failed" && <span className="font-semibold text-danger">{phase.message}</span>}
          </div>
          <div className="mt-2 flex gap-2">
            {phase.at === "failed" ? (
              <button type="button" onClick={() => plan && void review(plan)} className={`flex-1 ${PRIMARY}`}>
                Try again
              </button>
            ) : phase.at === "short" || phase.at === "swapping" ? (
              <button type="button" onClick={() => plan && void swap(plan, phase.need)} disabled={phase.at === "swapping"} className={`flex-1 ${PRIMARY}`}>
                {phase.at === "swapping" ? "Waiting…" : `Get ${show(phase.need)} test ${TOKEN.code}`}
              </button>
            ) : (
              <button type="button" onClick={send} disabled={phase.at !== "ready"} className={`flex-1 ${PRIMARY}`}>
                {phase.at === "sending" ? "Confirming…" : `Lock ${bonus === null ? "" : show(bonus)} and open`}
              </button>
            )}
            <Drawer.Close disabled={sending} className={SECONDARY}>
              Back
            </Drawer.Close>
          </div>
            </>
          )}
        </Sheet>
      </Drawer.Root>
    </>
  );
}

type Attributes = { id: string; "aria-invalid": boolean; "aria-describedby": string | undefined };

function Field({ label, error, hint, aside, children }: { label: string; error?: string | null; hint?: string; aside?: React.ReactNode; children: (a: Attributes) => React.ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        {aside}
      </div>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note ? `${id}-note` : undefined })}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-small ${error ? "font-semibold text-danger" : "text-text-muted"}`}>
          {note}
        </p>
      )}
    </div>
  );
}
