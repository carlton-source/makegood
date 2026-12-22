"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="px-4 py-16 sm:px-8 sm:py-24">
      <h1 className="max-w-[20ch] font-display text-h1 font-extrabold">We couldn’t read the campaign from Stellar testnet.</h1>
      <p className="mt-4 max-w-[56ch]">Your money isn’t affected: pledges live in the contract, not on this page.</p>
      <button onClick={reset} className="press mt-6 h-13 rounded-sm bg-accent px-6 text-lg font-semibold text-white">
        Read it again
      </button>
    </main>
  );
}
