import Link from "next/link";
import site from "@/lib/site.json";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-page px-4 py-16 sm:px-8 sm:py-24">
      <p className="text-small text-text-muted">{site.name}</p>
      <h1 className="mt-2 font-display text-h1 font-extrabold">There&rsquo;s nothing at this address.</h1>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center text-accent underline underline-offset-4">
        Back to {site.name}
      </Link>
    </main>
  );
}
