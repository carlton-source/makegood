import type { Campaign, Pledge } from "@/lib/campaign";
import { bonusFor } from "@/lib/money";

/** Whole USDC to token units. */
export const usdc = (n: number) => BigInt(Math.round(n * 100)) * BigInt(100_000);

type Backer = { from: string; amount: number; name?: string; refunded?: boolean };

/** A campaign as the contract would hold it: each bonus is worked out in the order people paid. */
export function campaign({ backers = [], ...rest }: Partial<Omit<Campaign, "pledges" | "pledged">> & { backers?: Backer[] } = {}): Campaign {
  const base = { id: 7, title: "New boiler", organiser: "ORGANISER", payee: "PAYEE", target: usdc(1200), early: usdc(500), bonusBps: 1000, deadline: 1_000, settled: false, ledger: 50, readAt: "2026-12-22T20:00:00.000Z", ...rest };
  let pledged = BigInt(0);
  const pledges = backers.map((b, i): Pledge => {
    const amount = usdc(b.amount);
    const bonus = bonusFor(amount, { ...base, pledged });
    pledged += amount;
    return { n: i + 1, backer: b.from, name: b.name ?? "", amount, bonus, refunded: b.refunded ?? false };
  });
  return { ...base, pledged, pledges };
}
