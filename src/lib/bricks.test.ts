import { describe, expect, it } from "vitest";
import { campaign } from "@/test/campaign";
import { layWall } from "./bricks";

const lay = (c = campaign(), paidBefore?: Set<number>) => layWall(c, 12, 2, 0, null, paidBefore).flatMap((course) => course.bricks);
const backers = [{ from: "ADA", amount: 400 }, { from: "JOE", amount: 300 }];

describe("the wall", () => {
  it("covers exactly the share of the target that was pledged", () => {
    const bricks = lay(campaign({ backers }));
    const width = (some: typeof bricks) => some.reduce((sum, b) => sum + b.width, 0);
    expect(width(bricks.filter((b) => b.kind !== "gap")) / width(bricks)).toBeCloseTo(700 / 1200, 6);
  });
  it("is yellow only for money that earns the bonus", () => {
    const bricks = lay(campaign({ backers }));
    const width = (kind: string) => bricks.filter((b) => b.kind === kind).reduce((sum, b) => sum + b.width, 0);
    expect(width("bonus") / width("plain")).toBeCloseTo(500 / 200, 6);
  });
});

describe("refunds leaving the wall", () => {
  const paid = campaign({ backers: backers.map((b) => ({ ...b, refunded: true })) });
  const times = (bricks: ReturnType<typeof lay>) => [...new Set(bricks.map((b) => b.leaving).filter((t) => t !== null))].sort((a, b) => a - b);

  it("go in the order people paid", () => {
    expect(times(lay(paid, new Set()))).toEqual([0, 140]);
  });
  it("aren't replayed for refunds made before the page opened", () => {
    expect(times(lay(paid, new Set([1])))).toEqual([140]);
    expect(times(lay(paid))).toEqual([]);
    expect(lay(paid).some((b) => b.gone)).toBe(true);
  });
});
