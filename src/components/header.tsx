import Link from "next/link";
import site from "@/lib/site.json";
import { Logo } from "./logo";
import { WalletButton } from "./wallet-picker";

export function Header({ start = true }: { start?: boolean }) {
  return (
    <header className="flex items-center justify-between px-4 py-4 sm:px-8">
      <Link href="/" className="inline-flex min-h-11 items-center gap-2 font-display text-xl font-extrabold tracking-tight">
        <Logo className="h-5 w-auto shrink-0 sm:h-6" />
        <span className="max-[359px]:sr-only">{site.name}</span>
      </Link>
      <nav aria-label="Main" className="flex items-center gap-3 sm:gap-6">
        <Link href="/yours" className="inline-flex min-h-11 items-center font-medium whitespace-nowrap underline underline-offset-4">
          Yours
        </Link>
        {start && (
          <Link href="/start" className="inline-flex min-h-11 items-center font-medium whitespace-nowrap underline underline-offset-4">
            <span>
              Start<span className="max-sm:sr-only"> a campaign</span>
            </span>
          </Link>
        )}
        <WalletButton />
      </nav>
    </header>
  );
}
