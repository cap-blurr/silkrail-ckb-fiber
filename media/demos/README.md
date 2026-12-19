# SilkRail End-to-End Hackathon Demo Video (Quest 2 & Quest 3)

## ▶ Watch the SilkRail Demo Video (Streams Directly in Browser — No Download)

[![Watch SilkRail Live End-to-End Demo (3:51)](./demo-thumbnail.jpg)](https://silkrail.duckdns.org/demo/)

- **▶ Stream in Browser (Instant HTML5 Player + Chapter Markers):** **https://silkrail.duckdns.org/demo/**
- **Direct MP4 Stream (`3m 51s`, `13.9 MB`, H.264 + AAC):** https://silkrail.duckdns.org/demo/silkrail-demo.mp4
- **Repo Archive Copy:** [`./silkrail-demo.mp4`](./silkrail-demo.mp4)
- **Live Production App (3-Node Fiber `v0.10.1` + CKB Public Testnet):** https://silkrail.duckdns.org
- **Live 3-Node Fiber Health Endpoint:** https://silkrail.duckdns.org/api/health

### What the Video Demonstrates
1. **Live 3-Node `fnn v0.10.1` Fiber Cluster on CKB Testnet (`On-Chain Proof (3/3)`):** `merchant`, `hub`, and `hk-desk` running live `ChannelReady` `sUSD` channels with deployed Rust Type ID scripts (`145B TripleEntryReceiptCell` + `68B MerchantBondCell`).
2. **Loop 1 — Retail M-Pesa Counter Checkout (`0:21 – 0:56`):** Live Safaricom Daraja STK Push (`ws_CO_191220260321381743931827`) -> Base Sepolia USDC -> `237ms` single-hop `hub -> merchant` Fiber `sUSD` delivery (`Receipt SR-POS-707851`, `KES 15,500 → $119.69 Settled`) with automatic active-loan repayment split (`-$11.97` / `10%`) and live Fiber wallet update.
3. **Loop 2A & 2B — AI Proforma Extraction, 2-Hop Fiber Hold Escrow & Clean HK->China USD Payout (`1:00 – 2:49`):** OpenRouter `z-ai/glm-5.3-flash` bilingual proforma auto-fill -> Hybrid (Wallet + Loan) funding -> 2-hop Fiber Hold Invoice (`merchant -> hub -> hk-desk`) -> Chinese Exporter Portal (`EN` / `中文`) inline invoice modal -> live Airwallex Hong Kong USD wire (`P261218-MQWTWLH`) triggering atomic `settle_invoice` preimage reveal and live `145B TripleEntryReceiptCell` anchoring on CKB Testnet (plus 0-gas `cancel_invoice` refund protection).
4. **Loop 3 — Risk Engine, 5–50 Business Pooled Bonds & Auto-Repayment (`1:00 – 1:25`, `2:49 – 3:51`):** L1-regularized WoE Logistic Regression PD scorecard + Ridge Limit & RAROC Yield pricing with slidable 10–13 week (2-week grace) funding dials -> risk-matched 5–50 business pooled bonds (`0.84%` vs `7.0%` single-default impact) -> live `$250 sUSD` pool investment minting CKB `BondShare` xUDTs -> anytime `sUSD` Wallet deposit/withdraw -> SVG Performance & History analytics.

### Live vs. Sandbox Transparency
- See [`docs/WORKING_VS_SIMULATED.md`](../../docs/WORKING_VS_SIMULATED.md) for the exact breakdown of live CKB Public Testnet + 3-node `fnn v0.10.1` Fiber Network execution vs. sandboxed fiat/banking adapters (Safaricom Daraja Sandbox, Airwallex Developer Sandbox, Base Sepolia Testnet USDC).
- **Production Fiber Verification Guide:** [`docs/PROD_FIBER_TESTING_GUIDE.md`](../../docs/PROD_FIBER_TESTING_GUIDE.md)
- **Live UI Screenshots:** [`media/screenshots/`](../screenshots/README.md)
