"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PRIMARY } from "./sheet";

const UNIT = BigInt(10_000_000);
const STEPS = {
  accounts: "Making two free test accounts, one for you and one for the organiser…",
  money: "Getting them test USDC…",
  open: "Locking the bonus and opening the campaign…",
};

/** Opens a real campaign that ends in 90 seconds, then takes the visitor to it. */
export function WatchOne() {
  const router = useRouter();
  const [step, setStep] = useState<keyof typeof STEPS | "going" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    setStep("accounts");
    try {
      const { openPractice } = await import("@/lib/actions");
      const id = await openPractice(
        {
          title: "90-second test campaign",
          target: BigInt(1000) * UNIT,
          early: BigInt(200) * UNIT,
          bonusBps: 1000,
          bonus: BigInt(20) * UNIT,
          seconds: 90,
          payee: null,
        },
        BigInt(100) * UNIT,
        setStep,
      );
      setStep("going");
      router.push(`/c/${id}`);
    } catch (e) {
      setError((e as Error).message);
      setStep(null);
    }
  }

  return (
    <div className="mt-5">
      <button onClick={start} disabled={step !== null} className={PRIMARY}>
        {step === null ? "Watch one miss" : "Opening…"}
      </button>
      <p role="status" className={`mt-2 min-h-12 max-w-[48ch] text-pretty ${error ? "font-semibold text-danger" : "text-text-muted"}`}>
        {error ?? (step === null ? "Opens a real campaign that ends in 90 seconds. Pledge, let it miss, and refund yourself." : step === "going" ? "It’s open. Taking you there…" : STEPS[step])}
      </p>
    </div>
  );
}
