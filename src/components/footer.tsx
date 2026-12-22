import { CONTRACT_ID, LAID, REPO_URL, contractUrl } from "@/lib/config";
import site from "@/lib/site.json";

const laid = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(LAID));

/**
 * What the wall stands on: the ground cut away to show the foundations. The contract is the
 * foundation stone, inscribed like one, and every stone leads to something anyone can check.
 * `grass` is off where the page already ends in turf.
 */
export function Footer({ grass = true }: { grass?: boolean }) {
  return (
    <footer className="mt-auto">
      {grass && <div className="turf z-10 h-9 sm:h-12" />}
      <div className="earth">
        <div className="footings">
          <div className="stone" data-laid>
            <div className="stone-face flex flex-col px-4 py-6 sm:px-8 sm:py-9">
              <p className="incised max-w-[21ch] font-display text-h1 font-extrabold tracking-tight text-balance">{site.thesis}</p>
              <p className="mt-5 font-semibold">Laid on Stellar testnet, {laid}</p>
              <p className="mt-1 text-small break-all">{CONTRACT_ID}</p>
              <a href={contractUrl} target="_blank" rel="noreferrer" className="stone-link mt-auto inline-flex min-h-11 items-end self-start pt-4 font-semibold underline underline-offset-4">
                View the contract
              </a>
            </div>
          </div>
          <Stone href={REPO_URL} title="Read the code">
            The contract, its tests and this site, on GitHub.
          </Stone>
          <Stone href={`${REPO_URL}/tree/main/docs/evidence`} title="Check the transactions">
            Our recorded test runs, and a script that reads them back from Stellar.
          </Stone>
        </div>
        <div aria-hidden className="rubble" />
        <p className="relative px-4 pt-5 pb-8 text-small sm:px-8">Stellar testnet. Test money only. Not audited.</p>
      </div>
    </footer>
  );
}

function Stone({ href, title, children }: { href: string; title: string; children: React.ReactNode }) {
  return (
    <div className="stone">
      <div className="stone-face flex flex-col px-4 py-5 sm:px-6 sm:py-6 lg:justify-center lg:px-8">
        <a href={href} target="_blank" rel="noreferrer" className="stone-link incised font-display text-h3 font-extrabold tracking-tight">
          {title}
        </a>
        <p className="mt-1 max-w-[34ch] text-small text-pretty sm:text-body">{children}</p>
      </div>
    </div>
  );
}
