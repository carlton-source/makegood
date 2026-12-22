# Makegood

**If the group falls short, the first to pay get back more than they put in.**

Group fundraising on Stellar. Whoever starts a campaign locks a bonus before anyone pledges.

- **Target met:** the payee gets the money, and the bonus goes back to the organiser.
- **Target missed:** every backer is refunded in full, and the earliest pledges also earn the bonus.

Economists call this a refund bonus, or a dominant assurance contract. It gives people a reason to pay first instead of waiting to see who else does.

## Status

The contract and the app both run on Stellar testnet. You can start a campaign, pledge, send everyone their refund after a miss, and pay out after a success.

- **Try it:** [makegood-taupe.vercel.app](https://makegood-taupe.vercel.app). No wallet needed: the app makes a free test account in your browser. If you have one, sign with Varial (formerly Freighter) or Albedo.
- **Watch one miss:** the button on the home page opens a real campaign that ends in 90 seconds. Pledge 50, let it miss, and refund yourself 55.
- **Contract:** [CAC7DDVF…QHJEH2](https://stellar.expert/explorer/testnet/contract/CAC7DDVFCZS2SPRHGR7QZGZFFM2FKIQF2CPHBD7CIRORW6FRGIQHJEH2) on Stellar testnet
- **A campaign that missed:** [six backers refunded in one transaction](https://stellar.expert/explorer/testnet/tx/dfa1342ffbede38e52c1ceede986da32fef720c267d2683d5c3b574305120ba6)
- **Every transaction, and how to check it:** [docs/evidence](docs/evidence)

## Run it

Needs Node 22+, pnpm, Rust with the `wasm32v1-none` target, and the Stellar CLI.

```bash
pnpm install && pnpm dev                 # the app
cargo test                               # the contract's tests
stellar contract build                   # build the contract
node scripts/live-run.mjs my-run.json    # the whole flow on testnet, with throwaway accounts (about 2 minutes)
node scripts/keep-alive.mjs 14           # pay for 14 more days of storage on testnet
```

## Where things are

| Path | What it is |
|---|---|
| [contracts/campaign/src/lib.rs](contracts/campaign/src/lib.rs) | The contract. No admin and no upgrade function |
| [contracts/campaign/src/test.rs](contracts/campaign/src/test.rs) | Its tests, including random campaigns that must always end at exactly zero |
| [src](src) | The app. It reads everything from the contract; there is no database |
| [scripts](scripts) | The live testnet run, the evidence checker, the daily storage top-up, and the late-refund test |

## Limits

- Testnet only, with a test token that has no value. Not audited.
- The contract can't check that the payee delivers what was promised.
- An organiser can pledge to their own campaign, either to reach the target or to take the early places.
- Campaign titles and backer names are public and permanent.
- Someone has to send the refunds after a missed deadline. Anyone can, for everyone at once.
- Network fees are separate from pledges and are not refunded.
- Stellar archives storage nobody pays to keep. A daily job here pays for the test contract. An archived campaign comes back with the next transaction that uses it, which costs that sender a fee, and the app says how much before asking them to sign. We tested this on a private Stellar node with testnet's settings and a two-minute storage lifetime ([result](docs/evidence/6-refund-after-archiving.json)), because testnet itself takes a week to archive anything. Bringing back the contract's own code at testnet's prices is untested; it costs far more than a campaign.
- When several people pledge in the same few seconds, some of the transactions fail. No pledge money moves, but the network keeps its fee. The app sends them again for its own test accounts, and asks you to try again if you use a wallet. With three test accounts at once, the last place took 20 seconds to confirm.
- Varial can warn that a testnet account has too little XLM when it has plenty. Its own balance server was out of date when we tested; choosing “Got it” continues.

## Licence

[MIT](LICENSE)
