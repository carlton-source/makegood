# Evidence

Everything here happened on Stellar testnet and can be read back from the network, except file 6.

| File | What it shows |
|---|---|
| [1-full-run.json](1-full-run.json) | The whole flow with a test token. A campaign missed its target and six backers were refunded in one transaction: 200 came back as 220, 150 as 165, 250 as 265, and the later three in full. Another met its target and paid the payee. Three attempts that should fail were refused. At the end the contract held exactly what the open campaign was owed. |
| [2-usdc-campaigns.json](2-usdc-campaigns.json) | The missed campaign shown on the home page, and the open one shown there before file 7, in Circle's testnet USDC. |
| [3-pledges-through-the-app.json](3-pledges-through-the-app.json) | Two pledges made through the app's own screens, each from a new browser. |
| [4-every-screen.json](4-every-screen.json) | The rest of the app's screens: a 90-second campaign that missed and returned 55 for 50, a new campaign, three people pledging at the same moment, and a payout. |
| [5-real-wallets.json](5-real-wallets.json) | Varial (formerly Freighter) and Albedo each signing every step: get test USDC, pledge, get 55 back for 50 after a miss, start a campaign, fill it, and pay out. |
| [6-refund-after-archiving.json](6-refund-after-archiving.json) | A refund and a payout made after the network had archived both campaigns. It ran on a private Stellar node, not testnet, so there are no testnet transactions to read back. Rerun it from the [late-refund workflow](../../.github/workflows/late-refund.yml). |
| [7-new-open-campaign.json](7-new-open-campaign.json) | The open campaign now on the home page, replacing the one in file 2. |

The accounts in every file are throwaway test accounts we control, holding free test money.

Check any file except 6 yourself. It reads every transaction back from Stellar:

```bash
node scripts/verify-evidence.mjs docs/evidence/1-full-run.json
```

The refusals in the first file were caught when the transaction was simulated, so they have no transaction hash.
