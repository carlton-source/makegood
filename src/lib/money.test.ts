import { describe, expect, it } from "vitest";
import { usdc } from "@/test/campaign";
import { bonusEarned, bonusFor, lockedBonus, parseAmount, show } from "./money";

const terms = { early: usdc(500), bonusBps: 1000 };

describe("the bonus, worked out the way the contract does", () => {
  it("gives the amounts six backers really got back on testnet", () => {
    // Campaign 3: docs/evidence/2-usdc-campaigns.json
    let pledged = BigInt(0);
    const back = [200, 150, 250, 80, 120, 40].map((put) => {
      const got = usdc(put) + bonusFor(usdc(put), { ...terms, pledged });
      pledged += usdc(put);
      return show(got);
    });
    expect(back).toEqual(["220", "165", "265", "80", "120", "40"]);
  });

  it("never promises more than the organiser locked, whatever people pledge", () => {
    let seed = 7;
    const random = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    for (let round = 0; round < 200; round++) {
      const c = { early: BigInt(1 + random(1e9)), bonusBps: 1 + random(10_000), pledged: BigInt(0) };
      let promised = BigInt(0);
      for (let i = 0; i < 12; i++) {
        const amount = BigInt(1 + random(2e8));
        promised += bonusFor(amount, c);
        c.pledged += amount;
      }
      expect(promised).toBe(bonusEarned(c));
      expect(promised <= lockedBonus(c.early, c.bonusBps)).toBe(true);
    }
  });
});

describe("amounts on screen", () => {
  it("rounds down, so it never overstates what someone gets", () => {
    expect(show(BigInt(19_999_999))).toBe("1.99");
    expect(show(BigInt(99_999))).toBe("0");
    expect(show(usdc(1500))).toBe("1,500");
    expect(show(usdc(12.5))).toBe("12.50");
  });
});

describe("amounts people type", () => {
  it.each([["25", 25], ["12.5", 12.5], ["12.50", 12.5], [" 1,500 ", 1500], ["0.01", 0.01]])("reads %j", (text, amount) => {
    expect(parseAmount(text)).toBe(usdc(amount));
  });
  it.each(["", "0", "0.00", "-5", "1e3", "12.345", ".5", "five", "9999999999"])("refuses %j", (text) => {
    expect(parseAmount(text)).toBeNull();
  });
});
