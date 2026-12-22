import { CampaignLive } from "@/components/campaign-live";
import { Header } from "@/components/header";
import { Line } from "@/components/line";
import { Wall } from "@/components/wall";
import { WatchOne } from "@/components/watch-one";
import { CONTRACT_ID, FEATURED, MISSED, TOKEN, contractUrl, exampleNote, txUrl } from "@/lib/config";
import { show } from "@/lib/money";
import { readCampaignCached } from "@/lib/read";
import site from "@/lib/site.json";

export default async function Home() {
  const [live, missed] = await Promise.all([readCampaignCached(FEATURED), readCampaignCached(MISSED.id)]);
  if (!live || !missed) throw new Error("The featured campaigns are missing from the contract");
  const back = missed.pledges.reduce((sum, p) => sum + p.amount + p.bonus, BigInt(0));

  return (
    <>
      <Header />
      <main>
        <CampaignLive initial={live} intro={{ headline: site.thesis, lede: site.lede }} suggested="100" />

        <div className="sky pt-10">
          <Wall campaign={missed} you={0} newest={null} />
        </div>
        <p className="turf z-10 px-4 pt-4 pb-3 text-small text-white sm:px-8">“{missed.title}”, after the refund. Every hole is money that went back to the person who put it in.</p>
        <section className="paper px-4 py-(--gap) sm:px-8">
          <div className="grid gap-6 lg:grid-cols-[1fr_1.6fr] lg:gap-12">
            <div>
              <h2 className="font-display text-h2 font-extrabold tracking-tight text-balance">This one missed. Look what came back.</h2>
              <p className="mt-3 max-w-[48ch] text-pretty text-text-muted">
                “{missed.title}” reached {show(missed.pledged)} of {show(missed.target)} {TOKEN.code} before its deadline. All {missed.pledges.length} backers were repaid in one
                transaction: {show(back)} {TOKEN.code} in total.
              </p>
              <p className="mt-3 max-w-[48ch] text-pretty text-text-muted">{exampleNote(missed.id)}</p>
              <a href={txUrl(MISSED.refundTx)} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center underline underline-offset-4">
                View the refund transaction
              </a>
              <WatchOne />
            </div>
            <Line campaign={missed} settled />
          </div>
        </section>

        <section className="border-t border-divider paper px-4 py-(--gap) sm:px-8">
          <div>
            <h2 className="font-display text-h2 font-extrabold tracking-tight">What to know before you pledge</h2>
            <dl className="mt-6 grid gap-x-12 gap-y-6 sm:grid-cols-2">
              <Fact term="Nobody holds the keys">
                The contract has no admin and can’t be upgraded. Its terms can’t change after a campaign opens, and that includes us.
              </Fact>
              <Fact term="Refunds need one person to press send">
                After a missed deadline anyone can refund everybody at once. The money only ever goes to the people who pledged.
              </Fact>
              <Fact term="Fees are separate">Stellar charges a network fee for each pledge. It isn’t part of your pledge and doesn’t come back.</Fact>
              <Fact term="It can’t check the work gets done">If the target is met, the payee is paid. Whether they deliver is between you and them.</Fact>
              <Fact term="Organisers can pledge too">They could take early places themselves, or top up to reach the target. Every place in line is public.</Fact>
              <Fact term="This is a test network">
                Everything here runs on Stellar testnet with test money, and the contract hasn’t been audited.
              </Fact>
            </dl>
          </div>
        </section>
      </main>
      <footer className="paper px-4 pb-10 text-small text-text-muted sm:px-8">
        <p className="border-t border-divider pt-4 break-all">
          Contract{" "}
          <a href={contractUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            {CONTRACT_ID}
          </a>
        </p>
      </footer>
    </>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="border-t-2 border-text pt-3">
      <dt className="font-semibold">{term}</dt>
      <dd className="mt-1 max-w-[56ch] text-pretty text-text-muted">{children}</dd>
    </div>
  );
}
