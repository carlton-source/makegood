// Lays a campaign out as courses of brick. Width is money: a pledge covers exactly its share
// of the wall, in the order it arrived, from the ground up.
import type { Campaign } from "./campaign";
import { toNumber } from "./money";

export type Kind = "bonus" | "plain" | "you" | "gap";
export type Brick = { left: number; width: number; kind: Kind; early: boolean; tone: number; isNew: boolean; gone: boolean; leaving: number | null; i: number };
export type Label = { left: number; width: number; n: number; name: string; amount: number; kind: Kind; back: number | null; leaving: number | null };
export type Course = { bricks: Brick[]; labels: Label[] };

const NICE = [1, 2, 5];
/** A round amount per brick that keeps the whole wall under about 80 bricks. */
export function brickSize(target: number) {
  let size = 0.01;
  for (let i = 0; target / size > 80; i++) size = NICE[i % 3] * 0.01 * 10 ** Math.floor(i / 3);
  return size;
}

type Run = { from: number; to: number; n: number; name: string; you: boolean; back: number | null };

export function layWall(c: Campaign, perCourse: number, labelBricks: number, you: number, newest: number | null, paidBefore?: Set<number>): Course[] {
  const target = toNumber(c.target);
  const early = toNumber(c.early);
  const size = brickSize(target);
  const course = size * perCourse;

  const runs: Run[] = [];
  // Refunds made while someone is watching leave in the order people paid, all within about a second.
  const step = Math.min(140, 1000 / Math.max(1, c.pledges.length));
  const leavesAt = (n: number, back: number | null) => (back !== null && paidBefore && !paidBefore.has(n) ? Math.round((n - 1) * step) : null);
  let at = 0;
  for (const p of c.pledges) {
    const to = at + toNumber(p.amount);
    runs.push({ from: at, to, n: p.n, name: p.name, you: false, back: p.refunded ? toNumber(p.amount + p.bonus) : null });
    at = to;
  }
  if (you > 0 && at < target) runs.push({ from: at, to: Math.min(at + you, target), n: c.pledges.length + 1, name: "You", you: true, back: null });

  const kindAt = (x: number): Kind => {
    const run = runs.find((r) => x > r.from && x < r.to);
    if (!run) return "gap";
    if (run.you) return "you";
    return x < early ? "bonus" : "plain";
  };

  const courses = Array.from({ length: Math.ceil(target / course) }, (_, row) => {
    const start = row * course;
    const end = Math.min(start + course, target);
    const labels: Label[] = [];
    const covered: { from: number; to: number; you: boolean }[] = [];
    for (const r of runs) {
      const pieces = [];
      for (let k = Math.floor(r.from / course); k * course < r.to; k++)
        pieces.push([k, Math.min(r.to, (k + 1) * course) - Math.max(r.from, k * course)]);
      const widest = pieces.reduce((a, b) => (b[1] > a[1] ? b : a));
      if (widest[0] !== row) continue;
      const from = Math.max(r.from, start);
      const to = Math.min(r.to, end, from + size * labelBricks);
      covered.push({ from, to, you: r.you });
      labels.push({
        left: ((from - start) / course) * 100,
        width: ((Math.min(r.to, end) - from) / course) * 100,
        n: r.n,
        name: r.name,
        amount: r.to - r.from,
        kind: kindAt(from + (to - from) / 2),
        back: r.back,
        leaving: leavesAt(r.n, r.back),
      });
    }

    const cuts = new Set([start, end]);
    for (let x = start + (row % 2 ? size / 2 : size); x < end; x += size) cuts.add(x);
    for (const x of [early, ...runs.flatMap((r) => [r.from, r.to])]) if (x > start && x < end) cuts.add(x);
    // A name is cut into one longer stone, so no joint runs through the lettering.
    // The bonus boundary still shows where it changes a brick's colour.
    const edges = [...cuts]
      .filter((x) => !covered.some((k) => x > k.from && x < k.to && (x !== early || k.you)))
      .sort((a, b) => a - b);

    const bricks = edges.slice(0, -1).map((from, i) => {
      const middle = (from + edges[i + 1]) / 2;
      const run = runs.find((r) => middle > r.from && middle < r.to);
      return {
        left: ((from - start) / course) * 100,
        width: ((edges[i + 1] - from) / course) * 100,
        kind: kindAt(middle),
        early: middle < early,
        tone: (row * 5 + i * 3) % 4 === 0 ? 1 : 0,
        isNew: newest !== null && run?.n === newest && !run.you,
        gone: run !== undefined && run.back !== null,
        leaving: run ? leavesAt(run.n, run.back) : null,
        i,
      };
    });
    return { bricks, labels };
  });
  return courses.reverse();
}
