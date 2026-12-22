import type { Campaign } from "@/lib/campaign";
import { show } from "@/lib/money";

/** The queue as a table: who paid, in what order, and what each gets if the campaign misses. */
export function Line({ campaign: c, settled = false, me = null }: { campaign: Campaign; settled?: boolean; me?: string | null }) {
  if (c.pledges.length === 0)
    return (
      <p className="self-start border-y-2 border-text py-6">
        <strong className="font-semibold">Place #1 is open.</strong> Whoever pledges first starts the wall.
      </p>
    );
  const met = c.pledged >= c.target; // Nothing comes back, so there is no such column.
  return (
    <table className="w-full border-collapse text-left tabular-nums">
      <thead className="text-small text-text-muted">
        <tr className="border-b-2 border-text">
          <th scope="col" className="w-14 py-2 font-medium">Place</th>
          <th scope="col" className="w-2/5 py-2 font-medium sm:w-auto">Name</th>
          <th scope="col" className="py-2 text-right font-medium">Put in</th>
          {!met && <th scope="col" className="py-2 text-right font-medium">{settled ? "Got back" : "Back if it misses"}</th>}
        </tr>
      </thead>
      <tbody>
        {c.pledges.map((p) => (
          <tr key={p.n} className="border-b border-divider">
            <td className="py-3"><span className="chip carved inline-block min-w-9 px-1.5 text-center font-display text-small font-extrabold" data-plain={p.bonus > 0 ? undefined : true}>#{p.n}</span></td>
            <td className="max-w-0 truncate py-3 pr-3 font-medium">{p.backer === me && <span className="mr-2 rounded-sm bg-text px-1.5 text-small text-white">You</span>}{p.name || "No name"}</td>
            <td className="py-3 text-right">{show(p.amount)}</td>
            {!met && <td className="py-3 text-right font-semibold">
              {show(p.amount + p.bonus)}
              {p.bonus > 0 ? (
                <span className="chip ml-2 inline-block min-w-14 px-1.5 text-center text-small">+{show(p.bonus)}</span>
              ) : (
                <span className="ml-2 inline-block min-w-14 text-center text-small font-normal text-text-muted">in full</span>
              )}
            </td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
