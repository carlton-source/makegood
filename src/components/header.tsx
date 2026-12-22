import Link from "next/link";
import site from "@/lib/site.json";
import { WalletButton } from "./wallet-picker";

export function Header({ start = true }: { start?: boolean }) {
  return (
    <header className="flex items-center justify-between px-4 py-4 sm:px-8">
      <Link href="/" className="inline-flex min-h-11 items-center font-display text-xl font-extrabold tracking-tight">
        {site.name}
      </Link>
      <div className="flex items-center gap-4 sm:gap-6">
        {start && (
          <Link href="/start" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
            <span className="sm:hidden">Start one</span>
            <span className="hidden sm:inline">Start a campaign</span>
          </Link>
        )}
        <WalletButton />
      </div>
    </header>
  );
}
