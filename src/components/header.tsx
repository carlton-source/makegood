import Link from "next/link";
import site from "@/lib/site.json";
import { Logo } from "./logo";
import { WalletButton } from "./wallet-picker";

export function Header({ start = true }: { start?: boolean }) {
  return (
    <header className="flex items-center justify-between px-4 py-4 sm:px-8">
      <Link href="/" className="inline-flex min-h-11 items-center gap-2 font-display text-xl font-extrabold tracking-tight">
        <Logo className="h-5 w-auto shrink-0 max-[359px]:hidden sm:h-6" />
        {site.name}
      </Link>
      <div className="flex items-center gap-3 sm:gap-6">
        {start && (
          <Link href="/start" className="inline-flex min-h-11 items-center font-medium whitespace-nowrap underline underline-offset-4">
            <span className="sm:hidden">Start one</span>
            <span className="hidden sm:inline">Start a campaign</span>
          </Link>
        )}
        <WalletButton />
      </div>
    </header>
  );
}
