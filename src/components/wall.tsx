import type { Campaign } from "@/lib/campaign";
import { layWall } from "@/lib/bricks";
import { show } from "@/lib/money";

// Laid out three times, once per width, so a phone gets a taller wall of fewer bricks
// instead of a shrunken desktop one. Only one is ever displayed.
const LAYOUTS = [
  { per: 7, label: 3, className: "sm:hidden", name: "@min-[4.5rem]:inline" },
  { per: 10, label: 2.5, className: "hidden sm:block lg:hidden", name: "@min-[6rem]:inline" },
  { per: 12, label: 2, className: "hidden lg:block", name: "@min-[8rem]:inline" },
];

const amount = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

export function Wall({ campaign: c, you, newest }: { campaign: Campaign; you: number; newest: number | null }) {
  return (
    <div aria-hidden className="wall relative">
      <div className="flex justify-end px-4 sm:px-8">
        <span className="rounded-t-sm bg-text px-3 py-1 text-small font-semibold text-white tabular-nums">Target {show(c.target)}</span>
      </div>
      <div className="mb-1 border-t-2 border-text" />
      {LAYOUTS.map((l) => (
        <div key={l.per} className={l.className}>
          {layWall(c, l.per, l.label, you, newest).map((course, row) => (
            <div key={row} className="relative h-(--row)">
              {course.bricks.map((b, i) => (
                <span
                  key={i}
                  className="brick"
                  data-kind={b.kind}
                  data-tone={b.tone}
                  data-early={b.early || undefined}
                  data-new={b.isNew || undefined}
                  data-gone={b.gone || undefined}
                  style={{ left: `calc(${b.left}% + 1px)`, width: `calc(${b.width}% - 2px)`, "--i": b.i } as React.CSSProperties}
                />
              ))}
              {course.labels.map((t) => (
                <span
                  key={t.n}
                  className="@container absolute inset-y-0 overflow-hidden font-display text-[0.9375rem] font-extrabold whitespace-nowrap sm:text-lg lg:text-2xl"
                  style={{ left: `${t.left}%`, width: `${t.width}%` }}
                >
                  <span className="flex h-full items-center gap-1.5 px-2 sm:gap-2 sm:px-3">
                    <span className="font-sans text-label font-semibold tabular-nums sm:text-small">#{t.n}</span>
                    <span className={`hidden truncate ${l.name}`}>{t.name || "No name"}</span>
                    <span className="hidden tabular-nums @min-[8.5rem]:inline">{t.back === null ? amount.format(t.amount) : `${amount.format(t.back)} back`}</span>
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
