# Makegood

**If the group falls short, the first to pay get back more than they put in.**

![Makegood's home page: an open campaign where a pledge of 100 comes back as 110 if the target is missed, above a wall built from the pledges so far](docs/images/home.png)

Group fundraising on Stellar. Whoever starts a campaign locks a bonus before anyone pledges.

- **Target met:** the payee gets the money, and the bonus goes back to the organiser.
- **Target missed:** every backer is refunded in full, and the earliest pledges also earn the bonus.

## Who it's for

- **Groups paying for something they'll share:** a club resurfacing its pitch, a hall replacing its boiler, neighbours fixing a road. Everyone wants it, and everyone waits to see who pays first.
- **Anyone who needs enough people before they can commit:** a coach that only runs with 30 seats sold, or a supplier with a minimum order.

The organiser needs the bonus money up front. For a 1,200 USDC target where the first 500 earns 10%, that's 50 USDC, and all of it comes back if the target is met.

## Why the bonus

Plain all-or-nothing fundraising makes paying first safe, but gives nobody a reason to do it. Here, going first pays off even if the group lets you down.

Economists call this a refund bonus, or a dominant assurance contract. In lab experiments, [Cason, Tabarrok and Zubrickas (2021)](https://econpapers.repec.org/RePEc:eee:gamebe:v:129:y:2021:i:c:p:78-95) found that refund bonuses "can increase the rate of campaign success by 50% or more", and that paying only the early contributors worked as well as paying everyone while costing less. That's why Makegood's bonus goes to the first in line.

The idea isn't ours. When we searched in December 2026, we didn't find another project on Stellar that does it.

## Status

The contract and the app both run on Stellar testnet. You can start a campaign, pledge, send everyone their refund after a miss, and pay out after a success.

- **Try it:** [makegood-taupe.vercel.app](https://makegood-taupe.vercel.app). No wallet needed: the app makes a free test account in your browser. If you have one, sign with Varial (formerly Freighter) or Albedo.
- **Watch one miss:** the button on the home page opens a real campaign that ends in 90 seconds. Pledge 50, let it miss, and refund yourself 55.
- **Contract:** [CAC7DDVF…QHJEH2](https://stellar.expert/explorer/testnet/contract/CAC7DDVFCZS2SPRHGR7QZGZFFM2FKIQF2CPHBD7CIRORW6FRGIQHJEH2) on Stellar testnet
- **A campaign that missed, run by us as an example:** [six backers refunded in one transaction](https://stellar.expert/explorer/testnet/tx/dfa1342ffbede38e52c1ceede986da32fef720c267d2683d5c3b574305120ba6)
- **Recorded transactions, and how to check them:** [docs/evidence](docs/evidence)

## How to run

**The app** needs Node 22.12+ and pnpm. There are no environment variables or keys to set.

```bash
pnpm install && pnpm dev
```

Open http://localhost:3000. It talks to the live contract on testnet, so you can pledge straight away.

`pnpm test` runs the app's own tests, with no network: the money sums, what counts as a confirmed transaction, and the refund screens, failures included.

**The contract** needs Rust with the `wasm32v1-none` target, and the Stellar CLI.

```bash
cargo test                               # its tests
stellar contract build                   # build it
shasum -a 256 target/wasm32v1-none/release/campaign.wasm
node scripts/live-run.mjs my-run.json    # the whole flow on testnet, with throwaway accounts (about 2 minutes)
```

The third command should print the `wasmHash` in [deployments/testnet.json](deployments/testnet.json), which means the source here is the code that's live. We got a match with Rust 1.100.1 and Stellar CLI 30.1.0; other versions can produce a different file.

## Where things are

| Path | What it is |
|---|---|
| [contracts/campaign/src/lib.rs](contracts/campaign/src/lib.rs) | The contract. No admin and no upgrade function |
| [contracts/campaign/src/test.rs](contracts/campaign/src/test.rs) | Its tests, including random campaigns that must always end at exactly zero |
| [src](src) | The app. It reads everything from the contract; there is no database. Tests sit beside the code they check |
| [scripts](scripts) | The live testnet run, the evidence checker, the daily storage top-up, and the late-refund test |

## Limits

- Testnet only, with a test token that has no value. Not audited. Nothing in the app is mocked.
- No real group has used it yet. The two campaigns on the home page are examples we ran ourselves: the transactions are real, but the first three backers of one and all six of the other are our own test accounts.
- The contract can't check that the payee delivers what was promised.
- An organiser can pledge to their own campaign, either to reach the target or to take the early places.
- Campaign titles and backer names are public and permanent.
- The contract keeps no list per person, so the “Yours” page reads every campaign each time. That’s quick at today’s size and would need an index for thousands. It follows the account in use: a test account lives in one browser.
- Someone has to send the refunds after a missed deadline. Anyone can, for everyone at once.
- Network fees are separate from pledges and are not refunded.
- Stellar archives storage nobody pays to keep. A daily job here pays for the test contract. An archived campaign comes back with the next transaction that uses it, which costs that sender a fee, and the app says how much before asking them to sign. We tested this on a private Stellar node with testnet's settings and a two-minute storage lifetime ([result](docs/evidence/6-refund-after-archiving.json)), because testnet itself takes a week to archive anything. Bringing back the contract's own code at testnet's prices is untested; it costs far more than a campaign.
- When several people pledge in the same few seconds, some of the transactions fail. No pledge money moves, but the network keeps its fee. The app sends them again for its own test accounts, and asks you to try again if you use a wallet. With three test accounts at once, the last place took 20 seconds to confirm.
- Varial can warn that a testnet account has too little XLM when it has plenty. Its own balance server was out of date when we tested; choosing “Got it” continues.

## Licence

[MIT](LICENSE)
