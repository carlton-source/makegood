import { describe, expect, it } from "vitest";
import { campaign, usdc } from "@/test/campaign";
import { decode, encode, ending, statusOf } from "./campaign";

describe("a campaign's status", () => {
  const short = campaign({ backers: [{ from: "ADA", amount: 1199.99 }] });
  const full = campaign({ backers: [{ from: "ADA", amount: 1200 }] });

  it("misses at the deadline itself, not a second later", () => {
    expect(statusOf(short, 999)).toBe("open");
    expect(statusOf(short, 1_000)).toBe("missed");
  });
  it("stays met after the deadline", () => {
    expect(statusOf(full, 999)).toBe("met");
    expect(statusOf(full, 5_000)).toBe("met");
  });
});

describe("sending a campaign to the browser", () => {
  it("keeps every unit of money, past what a plain number can hold", () => {
    const c = campaign({ target: BigInt("9007199254740993") });
    expect(decode(encode(c))).toEqual(c);
  });
  it("leaves text alone, even when it looks like money", () => {
    const c = campaign({ title: "100n", backers: [{ from: "ADA", name: "50n", amount: 50 }] });
    const back = decode(encode(c));
    expect([back.title, back.pledges[0].name, back.pledges[0].amount]).toEqual(["100n", "50n", usdc(50)]);
  });
});

it("counts down in the last hour, and says so when it's over", () => {
  expect(ending(10_000, 6_400)).toBe("ends 1 Jan 1970");
  expect(ending(10_000, 9_935)).toBe("1:05 left");
  expect(ending(10_000, 10_000)).toBe("ended");
});
