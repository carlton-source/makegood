import Link from "next/link";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import site from "@/lib/site.json";

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="px-4 pt-2 pb-16 sm:px-8">
        <h1 className="font-display text-display font-extrabold tracking-[-0.025em] text-balance">There’s nothing at this address.</h1>
        <p className="mt-4">If you followed a campaign link, check the number at the end.</p>
        <Link href="/" className="mt-2 inline-flex min-h-11 items-center underline underline-offset-4">
          Back to {site.name}
        </Link>
      </main>
      <Footer />
    </>
  );
}
