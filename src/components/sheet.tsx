"use client";

import { Drawer } from "@base-ui/react/drawer";
import { TOKEN } from "@/lib/config";
import { show } from "@/lib/money";
import { WALLETS, type Wallet } from "@/lib/my-address";
import type { Step } from "@/lib/test-account";

export const PRIMARY = "key h-13 rounded-md px-5 text-lg font-semibold text-white tabular-nums";
export const SECONDARY = "key key-light h-13 rounded-md px-5 font-semibold";

const STEPS: Record<Step, string> = {
  account: "Getting your account ready…",
  money: `Getting you test ${TOKEN.code}…`,
  fee: "Working out the network fee…",
};
/** Said once everything is prepared and only the signature is missing. */
export const readyText = (wallet: Wallet) =>
  wallet === "test"
    ? "Ready. A test account in this browser signs it, so you don’t need a wallet."
    : `Ready. ${WALLETS[wallet]} will ask you to approve it.${wallet === "varial" ? " If it warns about your XLM balance first, choose “Got it”: its testnet balance can be out of date." : ""}`;
export const sendingText = (wallet: Wallet) =>
  wallet === "test" ? "Sent. Waiting for the network to confirm…" : `Approve it in ${WALLETS[wallet]}. Then the network takes a few seconds to confirm.`;
export const stepText = (step: Step) => STEPS[step];

/** The panel every signature happens in. Slides from the bottom, closes with a swipe or Escape. */
export function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <Drawer.Portal>
      <Drawer.Backdrop className="drawer-back" />
      <Drawer.Viewport className="fixed inset-0 flex items-end justify-center">
        <Drawer.Popup className="drawer max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-md bg-surface-raised px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] outline-none sm:px-6">
          <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-divider" />
          <Drawer.Content>{children}</Drawer.Content>
        </Drawer.Popup>
      </Drawer.Viewport>
    </Drawer.Portal>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt>{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

export function Fee({ max, idle = false }: { max: bigint | null; idle?: boolean }) {
  return (
    <Row label="Network fee">
      {max === null && idle ? (
        <span className="font-normal text-text-muted">not worked out yet</span>
      ) : max === null ? (
        <span role="img" aria-label="working it out" className="inline-block h-4 w-28 animate-pulse rounded-sm bg-divider" />
      ) : (
        <>up to {show(max)} test XLM</>
      )}
    </Row>
  );
}

export function ByteCount({ used, max }: { used: number; max: number }) {
  return (
    <span className={`text-small tabular-nums ${used <= max ? "text-text-muted" : "font-semibold text-danger"}`}>
      {used} of {max} bytes
    </span>
  );
}

/** A visitor's own wallet pays with its own test USDC. If it's short, a swap comes first. */
export function Short({ need, wallet, working }: { need: bigint; wallet: Wallet; working: boolean }) {
  return working ? (
    <>Approve the swap in {WALLETS[wallet]}…</>
  ) : (
    <>
      <strong className="font-semibold">
        This account needs {show(need)} more test {TOKEN.code}.
      </strong>{" "}
      You can swap some of its free test XLM for it. {WALLETS[wallet]} will ask you to approve that first.
    </>
  );
}
