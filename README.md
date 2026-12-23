# Hardcap

A launchpad for Solana coins paired with ZEC or WBTC, built on Meteora's Dynamic Bonding Curve program.

- No database and no API keys. Launches, logos and details are stored on Solana and indexed through a registry address.
- Transactions are built on the server and signed only in the user's wallet.
- `npm test` runs launch, buy, sell, claim and graduation for both pairs against the real program binaries in LiteSVM.

```
npm install
npm run dev
```

Pair assets and curve sizes are in `lib/config.ts`. Settings are in `.env.example`; all are optional. Set `PLATFORM_FEE_WALLET` before the first launch if you want a share of fees. It applies only to coins launched after it is set.
