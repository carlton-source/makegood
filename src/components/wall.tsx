import type { Campaign } from "@/lib/campaign";
import { type Brick, type Label, layWall } from "@/lib/bricks";
import { show } from "@/lib/money";

// Laid out three times, once per width, so a phone gets a taller wall of fewer bricks
// instead of a shrunken desktop one. Only one is ever displayed.
const LAYOUTS = [
  { per: 7, label: 3, className: "sm:hidden", name: "@min-[4.5rem]:inline" },
  { per: 10, label: 2.5, className: "hidden sm:block lg:hidden", name: "@min-[6rem]:inline" },
  { per: 12, label: 2, className: "hidden lg:block", name: "@min-[8rem]:inline" },
];

const amount = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** The street the wall is being built for. Far off, so it's pale. */
function Town() {
  return (
    <svg className="absolute inset-x-0 bottom-0 -z-10 h-[calc(100%-2.5rem)] w-full" viewBox="0 0 1440 400" preserveAspectRatio="xMidYMin slice">
      <path fill="#b9d8ee" d="M0 88C150 34 320 22 500 62s300 36 470-10 330-34 470 14v346H0Z" />
      <path
        fill="#a3c9e4"
        d="M0 136h34v-40l38-30 38 30v40h12V84l34-28 16 13V48h13v31l21 17v40h52c4-20 14-32 28-32s24 12 28 32h28V80l40-32 40 32v56h70v-26h66v26h34c-10-40 4-66 22-66s32 26 22 66h50V86l34-28 12 9V48h13v29l25 20v39h38l24-104 24 104h12v-34h72v34h44V94l38-30 38 30v42h36c-10-40 4-66 22-66s32 26 22 66h30V88l36-30 16 13V50h13v32l19 15v39h52c4-20 14-32 28-32s24 12 28 32h24V92l36-29 36 29v44h30V78l34-28 14 11V42h13v29l25 21v308H0Z"
      />
    </svg>
  );
}

/** `paidBefore`: refunds made before the page opened. Leave it out and every refund is history. */
export function Wall({ campaign: c, you, newest, paidBefore }: { campaign: Campaign; you: number; newest: number | null; paidBefore?: Set<number> }) {
  return (
    <div aria-hidden className="wall relative isolate">
      <div className="flex justify-end px-4 sm:px-8">
        <span className="tag relative rounded-t-md px-3 py-1 text-small font-semibold text-white tabular-nums">Target {show(c.target)}</span>
      </div>
      <div className="string relative z-30" />
      <Town />
      {LAYOUTS.map((l) => {
        const courses = layWall(c, l.per, l.label, you, newest, paidBefore);
        return (
          <div key={l.per} className={`relative ${l.className}`}>
            <div className="wall-plan">
              {courses.map((course, row) => (
                <div key={row} className="course">
                  <Bricks of={course.bricks.filter((b) => b.kind === "gap")} />
                </div>
              ))}
            </div>
            {courses.map((course, row) => (
              // Higher courses cover the tops of the ones below them.
              <div key={row} className="course" style={{ zIndex: courses.length - row }}>
                <Bricks of={course.bricks.filter((b) => b.kind !== "gap" && b.kind !== "you")} />
                <Names of={course.labels.filter((t) => t.kind !== "you")} from={l.name} />
                <div className="held">
                  <Bricks of={course.bricks.filter((b) => b.kind === "you")} />
                  <Names of={course.labels.filter((t) => t.kind === "you")} from={l.name} />
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Bricks({ of }: { of: Brick[] }) {
  return of.map((b) => (
    <span
      key={b.i}
      className="brick"
      data-kind={b.kind}
      data-tone={b.tone}
      data-early={b.early || undefined}
      data-new={b.isNew || undefined}
      data-gone={b.gone || undefined}
      data-leaving={b.leaving !== null || undefined}
      style={{ left: `calc(${b.left}% + 1px)`, width: `calc(${b.width}% - 2px)`, "--i": b.i, "--at": b.leaving === null ? undefined : `${b.leaving}ms` } as React.CSSProperties}
    />
  ));
}

/** `from` is how wide a stone must be before the name fits on it. */
function Names({ of, from }: { of: Label[]; from: string }) {
  return of.map((t) => (
    <span
      key={t.n}
      className="carved @container absolute inset-y-0 overflow-hidden font-display text-[0.9375rem] font-extrabold whitespace-nowrap sm:text-lg lg:text-2xl"
      data-leaving={t.leaving !== null || undefined}
      style={{ left: `${t.left}%`, width: `${t.width}%`, "--at": t.leaving === null ? undefined : `${t.leaving}ms` } as React.CSSProperties}
    >
      <span className="flex h-full items-center gap-1.5 px-2 sm:gap-2 sm:px-3">
        <span className="font-sans text-label font-semibold tabular-nums sm:text-small">#{t.n}</span>
        <span className={`hidden truncate ${from}`}>{t.name || "No name"}</span>
        <span className="hidden tabular-nums @min-[8.5rem]:inline">{t.back === null ? amount.format(t.amount) : `${amount.format(t.back)} back`}</span>
      </span>
    </span>
  ));
}
