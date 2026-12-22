export type Pledge = { n: number; backer: string; name: string; amount: bigint; bonus: bigint; refunded: boolean };

export type Campaign = {
  id: number;
  title: string;
  organiser: string;
  payee: string;
  target: bigint;
  /** The first `early` units pledged earn the bonus if the campaign misses. */
  early: bigint;
  bonusBps: number;
  pledged: bigint;
  /** Unix seconds. */
  deadline: number;
  settled: boolean;
  pledges: Pledge[];
  /** Where and when this was read. */
  ledger: number;
  readAt: string;
};

export type Status = "open" | "met" | "missed";

export function statusOf(c: Campaign, nowSeconds: number): Status {
  if (c.pledged >= c.target) return "met";
  return nowSeconds >= c.deadline ? "missed" : "open";
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "ends 20 Feb 2027", or a countdown once it's under an hour. */
export function ending(deadline: number, now: number) {
  const left = deadline - now;
  if (left <= 0) return "ended";
  if (left >= 3600) return `ends ${day.format(deadline * 1000)}`;
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`;
}

/** Every campaign an account started, pledged to or gets paid by. `complete` is false if any record couldn't be read. */
export type Yours = { campaigns: Campaign[]; complete: boolean };

const BIG = /^-?\d+n$/;
/** JSON can't carry bigints, so they travel as "123n". Names can't collide: only known fields are revived. */
const MONEY = new Set(["target", "early", "pledged", "amount", "bonus"]);
export const encode = (c: Campaign | Yours) =>
  JSON.stringify(c, (_, v) => (typeof v === "bigint" ? `${v}n` : v));
export const decode = <T extends Campaign | Yours = Campaign>(text: string): T =>
  JSON.parse(text, (k, v) => (MONEY.has(k) && typeof v === "string" && BIG.test(v) ? BigInt(v.slice(0, -1)) : v));
