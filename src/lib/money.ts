// Money is a bigint of token units (7 decimals) everywhere except on screen.
const DECIMALS = 7;
const UNIT = BigInt(10) ** BigInt(DECIMALS);
const ZERO = BigInt(0);
const BPS = BigInt(10_000);

const whole = new Intl.NumberFormat("en-GB");
const cents = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** For number components that animate. Screen only, never for arithmetic on money. */
export const toNumber = (units: bigint) => Number(units) / Number(UNIT);

/** "1,500" or "12.50". Rounds down to cents, so the screen never overstates an amount. */
export function show(units: bigint) {
  const floored = Number(units / (UNIT / BigInt(100))) / 100;
  return Number.isInteger(floored) ? whole.format(floored) : cents.format(floored);
}

/** Reads what someone typed. Null when it isn't a positive amount with at most two decimals. */
export function parseAmount(text: string): bigint | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.trim().replaceAll(",", ""));
  if (!match) return null;
  const units = BigInt(match[1]) * UNIT + BigInt((match[2] ?? "").padEnd(DECIMALS, "0"));
  return units > ZERO ? units : null;
}

/** The contract's own rule: total bonus earned once `pledged` units are in. */
function bonusAt(pledged: bigint, early: bigint, bps: number) {
  return ((pledged < early ? pledged : early) * BigInt(bps)) / BPS;
}

/** The bonus backers have earned so far. */
export const bonusEarned = (c: { pledged: bigint; early: bigint; bonusBps: number }) => bonusAt(c.pledged, c.early, c.bonusBps);

/** The whole bonus an organiser locks. */
export const lockedBonus = (early: bigint, bps: number) => bonusAt(early, early, bps);

/** The bonus a pledge would earn if it landed next. */
export function bonusFor(amount: bigint, c: { pledged: bigint; early: bigint; bonusBps: number }) {
  return bonusAt(c.pledged + amount, c.early, c.bonusBps) - bonusAt(c.pledged, c.early, c.bonusBps);
}
