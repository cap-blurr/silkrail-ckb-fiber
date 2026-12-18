# Live Production Fiber Network (`fnn v0.10.1`) & CKB Testnet Verification Log

- **Environment:** `https://silkrail.duckdns.org`
- **Verified:** `2026-12-18 21:16 - 22:12 UTC`
- **Test Guide:** [`docs/PROD_FIBER_TESTING_GUIDE.md`](../../docs/PROD_FIBER_TESTING_GUIDE.md)

## 1. Cluster Health (`/api/health`)

- `ok: true`, `deployedScriptsActive: true`
- AI extractor: `z-ai/glm-5.3-flash` (`zaiLive: true`, `aiProvider: openrouter`)
- All 3 `fnn v0.10.1` nodes online with `ChannelReady` `sUSD` channels:
  - `merchant` (`023ea98e322b8129be1cd84c3570f26197ee8376cb31d78585d0e95f99c8cb60a1`): 2 channels to `hub` (`0x9546312b...`, `0x3dbec707...`), baseline local `103.78875 sUSD`
  - `hub` (`03709e4979c174421e026203557f5a07f84c79ee6e943498cb1d271782194cb09c`): 3 channels bridging `merchant <-> hub <-> hk-desk`, baseline local `194.96125 sUSD`
  - `hk-desk` (`03c5462e5fc7996f8e63ec089aa8d3e18cdc9f3f97d65b583b82da9d9da6c0bef0`): 1 channel to `hub` (`0xaf59583b...`), baseline local `1.25 sUSD`

## 2. Single-Hop Off-Chain Delivery (`hub -> merchant`)

- Endpoint: `POST /api/checkouts` (`chk_2937fbb30e`, KES `155,000`, `sweepPct: 10`)
- Result: `status: Success`, `amountSUsd: 1.08`, `latencyMs: 221`, `bondAutoDeducted: true`
- Payment Hash: `0x0b124bab097d822ca71986bd4c413b713aed1ac8de0debab870a119766822bff`
- Verified Channel Balance Shift:
  - `merchant`: `103.78875 -> 104.86875 sUSD` (`+1.08`)
  - `hub`: `194.96125 -> 193.88125 sUSD` (`-1.08`)

## 3. Multi-Hop Hold Invoice Lock & Preimage Settle (`merchant -> hub -> hk-desk`) + CKB L1 Receipt

- AI Proforma Parse (`POST /api/trades/parse-proforma`): `generatorMode: GLM_5_3_FLASH`, HS `8517.13.00`, SAFE Code `1039`, `HK_CHATS`
- Hold Lock (`POST /api/trades/trd_fdfc5505a3/onramp-webhook` with `holdOnly: true`):
  - `stage: FIBER_HOLD_LOCKED`, `amountSUsd: 5.00`
  - Payment Hash: `0x2451a56d23c36614d89d484505dd9a05ae0284450f00af7b3c94ab7174587d59`
- Exporter Release (`POST /api/trades/trd_fdfc5505a3/release-payout`):
  - `stage: CKB_RECEIPT_ANCHORED`, `fiber.status: Success`, routing fee `0x7a120` (`0.005 sUSD`)
  - Preimage: `0x8f7af943d08f5e8d94d378902aff005389953b6a93a13a25f6bad2fab8556551`
  - Live CKB Testnet 145B `TripleEntryReceiptCell` TX:
    https://explorer.nervos.org/aggron/transaction/0xd0e8aa485973033cf1c55dfeb165608bd8a7a77a2c13cd9da0dfa121bc90eec7

## 4. Zero-Gas Atomic Hold Invoice Cancel (`cancel_invoice`)

- Trade: `trd_aad0f1b998` (`amountSUsd: 1.50`), `POST /api/trades/trd_aad0f1b998/onramp-webhook` with `simulateBankFailure: true`
- Result: `stage: CANCELLED_REFUNDED`, `fiber.status: Cancelled`, `refunded: true`, no CKB L1 tx
- Payment Hash: `0x48c96e0dc8061383c2d178e5453e0bf866211a9cc144b287cfebddcdd7a79f35`
- Verified Zero Balance Drift:
  - Before: `merchant 97.2925`, `hub 195.2075`, `hk-desk 7.5`
  - After: `merchant 97.2925`, `hub 195.2075`, `hk-desk 7.5`

## 5. Pay-As-You-Sell Micro-Coupon (`merchant -> hub`) + Live SSE Stream

- Endpoint: `POST /api/bonds/bond_live_e01d6ff3/repay-sale` (`cpn_382b9674bd`)
- Result: `fiberStatus: Success`, `fiberAmountSUsd: 1.20`, `latencyMs: 182`
- Payment Hash: `0xb6d9c380a0227d188924d25e8360521cd02d08e8bfdec02fbf435554facbc37c`
- Verified Channel Balance Shift:
  - `merchant`: `97.2925 -> 96.0925 sUSD` (`-1.20`)
  - `hub`: `195.2075 -> 196.4075 sUSD` (`+1.20`)
- Live SSE (`/api/xray/stream`) confirmed streaming `event: xray` over HTTPS; all 6 frontend portals (`/`, `/merchant`, `/merchant/pay-supplier`, `/merchant/loans`, `/exporter`, `/investor`) returned HTTP `200`.
