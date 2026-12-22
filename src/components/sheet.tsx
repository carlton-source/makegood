"use client";

import { Drawer } from "@base-ui/react/drawer";
import { TOKEN } from "@/lib/config";
import { show } from "@/lib/money";
import type { Step } from "@/lib/test-account";

export const PRIMARY = "press h-13 rounded-sm bg-accent px-5 text-lg font-semibold text-white tabular-nums disabled:opacity-60";
export const SECONDARY = "press h-13 rounded-sm border-2 border-border px-5 font-semibold disabled:opacity-60";

const STEPS: Record<Step, string> = {
  account: "Making you a free test account…",
  money: `Getting you test ${TOKEN.code}…`,
  fee: "Working out the network fee…",
};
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

export function Fee({ max }: { max: bigint | null }) {
  return (
    <Row label="Network fee">
      {max === null ? (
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
