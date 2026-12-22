"use client";

import { Drawer } from "@base-ui/react/drawer";
import { useState } from "react";
import { WALLETS, type Wallet, openAlbedoWindow, setAccount, shortAddress, useMyAddress, useWallet } from "@/lib/my-address";
import { SECONDARY, Sheet } from "./sheet";

const ABOUT: Record<Wallet, string> = {
  test: "Made and kept in this browser. Nothing to install.",
  varial: "The Stellar extension, formerly Freighter.",
  albedo: "Opens in its own window. Nothing to install.",
};

/** Choose what signs. Connecting only shares a public address. */
export function WalletPicker({ onPicked }: { onPicked: () => void }) {
  const wallet = useWallet();
  const address = useMyAddress();
  const [busy, setBusy] = useState<Wallet | null>(null);
  const [error, setError] = useState<React.ReactNode>(null);

  async function pick(next: Wallet) {
    setError(null);
    setBusy(next);
    let close = () => {};
    try {
      if (next === "test") {
        const { savedTestAddress } = await import("@/lib/test-account");
        setAccount("test", savedTestAddress());
      } else {
        if (next === "albedo") close = openAlbedoWindow();
        const { connect } = await import("@/lib/wallet");
        await connect(next);
      }
      onPicked();
    } catch (e) {
      close();
      setError(
        (e as { kind?: string }).kind === "not-installed" ? (
          <>
            Varial isn’t in this browser.{" "}
            <a href="https://varialwallet.com" target="_blank" rel="noreferrer" className="underline underline-offset-4">
              Get Varial
            </a>
            , then reload this page.
          </>
        ) : (
          (e as Error).message
        ),
      );
    }
    setBusy(null);
  }

  return (
    <div>
      <ul className="grid gap-3">
        {(Object.keys(WALLETS) as Wallet[]).map((w) => (
          <li key={w}>
            <button
              type="button"
              onClick={() => void pick(w)}
              disabled={busy !== null}
              aria-pressed={wallet === w}
              className="key key-light flex w-full items-center justify-between gap-4 rounded-md px-4 py-3 text-left"
            >
              <span>
                <span className="block font-semibold">{WALLETS[w]}</span>
                <span className="block text-small text-text-muted">{ABOUT[w]}</span>
              </span>
              <span className="shrink-0 text-small font-semibold tabular-nums">
                {busy === w ? "Waiting…" : wallet === w ? (address ? shortAddress(address) : "In use") : "Use"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div role="status" className="mt-4 mb-4 min-h-10 text-small">
        {error ? <span className="font-semibold text-danger">{error}</span> : "Stellar testnet only. Makegood never asks for real money."}
      </div>
    </div>
  );
}

/** The header's button: what's in use, and a way to change it. */
export function WalletButton() {
  const wallet = useWallet();
  const address = useMyAddress();
  const [open, setOpen] = useState(false);
  return (
    <Drawer.Root open={open} onOpenChange={setOpen}>
      <Drawer.Trigger className="key key-light h-11 rounded-md px-3 font-semibold whitespace-nowrap tabular-nums sm:px-4">
        {address ? (
          <>
            <span className="sr-only">{WALLETS[wallet]} </span>
            <span className="sm:hidden">…{address.slice(-4)}</span>
            <span className="hidden sm:inline">{shortAddress(address)}</span>
          </>
        ) : (
          <>
            <span className="sm:hidden">Wallet</span>
            <span className="hidden sm:inline">Connect wallet</span>
          </>
        )}
      </Drawer.Trigger>
      <Sheet>
        <Drawer.Title className="font-display text-h2 font-extrabold">Sign with</Drawer.Title>
        <Drawer.Description className="mt-1 mb-4 text-text-muted">You don’t need a wallet to try this. If you have one, use it.</Drawer.Description>
        <WalletPicker onPicked={() => setOpen(false)} />
        <Drawer.Close className={SECONDARY}>Close</Drawer.Close>
      </Sheet>
    </Drawer.Root>
  );
}

/** Inside a review: who is about to sign. */
export function SignsWith({ onChange, disabled }: { onChange: () => void; disabled: boolean }) {
  const wallet = useWallet();
  const address = useMyAddress();
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <dt>Signs with</dt>
      <dd className="flex items-center gap-3 text-right font-semibold">
        <span>
          {WALLETS[wallet]}
          {address && <span className="block text-small font-normal text-text-muted sm:ml-2 sm:inline">{shortAddress(address)}</span>}
        </span>
        <button type="button" onClick={onChange} disabled={disabled} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 disabled:opacity-60">
          Change
        </button>
      </dd>
    </div>
  );
}
