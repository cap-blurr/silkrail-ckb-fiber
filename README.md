# SilkRail: Africa-China Trade Settlement & Merchant Credit on CKB + Fiber Network

> **Live Production Demo (3-Node Fiber `v0.10.1` + CKB Testnet):** https://silkrail.duckdns.org (`GET /api/health` for live cluster balances)
>
> **Stack:** Nervos CKB (Rust `no_std` RISC-V Type-ID Scripts) · Fiber Network (`fnn v0.10.1`) · `@ckb-ccc/*` · Express ESM · Next.js 15

**SilkRail** converts African retail sales (Kenya M-Pesa / Nigeria Bank) into sub-250ms **Fiber Network** USD liquidity, settles Chinese factory orders via **multi-hop Fiber Hold Invoices**, anchors each trade as a **145B `TripleEntryReceiptCell`** on **CKB L1**, and underwrites **UTXO-native working-capital loans** that auto-repay from future sales.

---

## Architecture

![SilkRail Closed-Loop Architecture](./docs/architecture.jpg)

### Portals
- **Merchant (`/merchant`):** M-Pesa POS counter, AI Proforma extraction (PDF / photo / CN-EN text), downloadable SAFE 1039/0110 PDF invoices, 5-factor credit score, and working-capital loan issuance.
- **Exporter (`/exporter`):** Bilingual EN/中文 desk for locked Fiber Hold Invoices, Three-Way Match checks, bank payout release, and zero-gas refund testing.
- **Investor (`/investor`):** Live single-bond funding and 30-merchant diversified pool allocation (`<= 5%` single-merchant cap).
- **Protocol X-Ray:** Live SSE feed of Fiber RPC calls, Hold Invoice transitions, and CKB L1 transactions.

---

## CKB Testnet Deployments & Live Proofs

| Component | Details | CKB Testnet Explorer |
|---|---|---|
| **`triple-entry-receipt-type`** | `30,320 B` · `Type ID` (`0x8a01fc09...`) | [`0x10a3bbcb...`](https://explorer.nervos.org/aggron/transaction/0x10a3bbcbe8b67fe78615dc9e4b85e7ccde6d164def66de56ebc31458ca669c19) |
| **`merchant-bond-type`** | `24,864 B` · `Type ID` (`0xe87fafe2...`) | [`0x3e854494...`](https://explorer.nervos.org/aggron/transaction/0x3e854494e7f8f8a2789f5c0051e5685a37fcf07c5871ec0051120356d0c388db) |
| **145B Receipt Mint** | Loop 2 settled trade anchor | [`0xe99f43a8...`](https://explorer.nervos.org/aggron/transaction/0xe99f43a8f4859a38b91ee0d72ed40ffce302c12710171b51890e517c42ce8336) |
| **68B Bond + `BondShare` xUDT** | Loop 3 working-capital issuance | [`0x5cb96205...`](https://explorer.nervos.org/aggron/transaction/0x5cb96205fb7d2c1c529bc36df3d600f837dd7bb73d93d14b805f1ff6921b0042) |
| **L1 `verify_update()` Sync** | Live on-chain bond repayment update | [`0xb0f9fd9a...`](https://explorer.nervos.org/aggron/transaction/0xb0f9fd9a3729a58cd9dfa6999be2e7f57b1955a04324772e7c532416e6d25fe0) |

- **Security:** Both Rust scripts pass **12/12 `ckb-testtool` tests** covering honest controls and `LusoCryptoLabs/ckb-script-pitfalls` exploit classes (`#01, #02, #03, #07, #09, #17, #18, #20, #21, #22, #23`).
- **Live vs. Sandbox:** All Fiber payments, Hold Invoices, and CKB L1 transactions run live on Testnet. External fiat/bank/LLM adapters (Fonbnk, Qadi, Airwallex, GLM-5.3-Flash) run live when API keys are set in `.env` and otherwise use explicitly badged sandbox adapters (see [`docs/WORKING_VS_SIMULATED.md`](./docs/WORKING_VS_SIMULATED.md)).
- **Submission Media & Proofs:** Screenshots, market research visuals, diagrams, demo artifacts, and Testnet proof captures are hosted in [`media/`](./media/README.md) for CKBoost submission links.

---

## Quickstart

**Requirements:** Node.js `>= 20`, pnpm `>= 10`, and Docker (or native `fnn v0.10.1` binaries).

```bash
# 1. Install dependencies
pnpm install
cp .env.example .env

# 2. Start 3 Fiber nodes (merchant :8227, hub :8229, hk-desk :8231)
pnpm fiber:up

# 3. Generate wallets, fund Testnet CKB at https://faucet.nervos.org, mint sUSD & open channels
pnpm --dir scripts run wallets:generate
pnpm --dir scripts run usd:mint
pnpm fiber:channels

# 4. Run API (:4000) and Web (:3000)
pnpm dev
```

### Verification Commands
```bash
cargo test --manifest-path contracts/Cargo.toml    # Rust CKB-VM contract tests (12/12)
pnpm --dir scripts exec tsx verify-invariants.ts   # Binary codecs, waterfall & SAFE 1039/0110 invariants
pnpm smoke                                         # Full 13-step live Testnet E2E suite
```

---

## Repository Structure

```text
├── apps/api/          # Express ESM orchestrator (Fiber RPC, CKB CCC L1, AI invoice, credit, bonds, pools)
├── apps/web/          # Next.js 15 app (Merchant, Exporter, Investor portals + Protocol X-Ray)
├── contracts/         # Rust no_std RISC-V CKB-VM scripts + ckb-testtool exploit tests
├── packages/shared/   # Shared CKB/Fiber constants, deployed-scripts.json, 145B/68B binary codecs
├── scripts/           # Wallet bootstrap, sUSD minting, channel setup, E2E smoke & invariant suites
├── fiber-nodes/       # Fiber v0.10.1 configs (merchant, hub, hk-desk)
├── media/             # Hackathon screenshots, market research visuals, demos & proof captures
└── docs/              # Architecture diagram, live-vs-simulated matrix, codebase X-Ray
```
