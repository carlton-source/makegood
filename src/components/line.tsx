import type { Campaign } from "@/lib/campaign";
import { show } from "@/lib/money";

/** The queue as a table: who paid, in what order, and what each gets if the campaign misses. */
export function Line({ campaign: c, settled = false }: { campaign: Campaign; settled?: boolean }) {
  return (
    <table className="w-full border-collapse text-left tabular-nums">
      <thead className="text-small text-text-muted">
        <tr className="border-b-2 border-text">
          <th scope="col" className="w-12 py-2 font-medium">Place</th>
          <th scope="col" className="py-2 font-medium">Name</th>
          <th scope="col" className="py-2 text-right font-medium">Put in</th>
          <th scope="col" className="py-2 text-right font-medium">{settled ? "Got back" : "Back if it misses"}</th>
        </tr>
      </thead>
      <tbody>
        {c.pledges.map((p) => (
          <tr key={p.n} className="border-b border-divider">
            <td className="py-3 text-text-muted">#{p.n}</td>
            <td className="max-w-0 truncate py-3 pr-3 font-medium">{p.name || "No name"}</td>
            <td className="py-3 text-right">{show(p.amount)}</td>
            <td className="py-3 text-right font-semibold">
              {show(p.amount + p.bonus)}
              {p.bonus > 0 ? (
                <span className="ml-2 inline-block min-w-14 rounded-sm bg-bonus px-1.5 text-center text-small">+{show(p.bonus)}</span>
              ) : (
                <span className="ml-2 inline-block min-w-14 text-center text-small font-normal text-text-muted">in full</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
