# CODEBASE_XRAY.md — Living Architecture, Call Graph & Cell Layout Map

> **Current Phase:** `Phases 0–5 Complete (Full-Stack Live Testnet MVP Verified)`
> **Updated:** `2026-12-06`
> **Rule:** Living architecture map maintained per `GRAVITY_BUILD_BLUEPRINT.md` Section 0, Rule 3.

---

## 0. Verified Toolchain, Live Testnet Proof Ledger & Runtime Topology

### Hybrid Path A + WSL2 Ubuntu Runtime
- **Windows Host (`c:\Users\wwamb\OneDrive\Desktop\ckb_project`):** `Node.js v24.13.0`, `pnpm 10.28.0`, `@offckb/cli 0.5.0`, Express ESM API (`apps/api`, port `4000`), Next.js 15 App Router UI (`apps/web`, port `3000`), operational TypeScript scripts (`scripts/`).
- **WSL2 Ubuntu (`Ubuntu 26.04 Resolute Raccoon`):** `rustc 1.100.1` (`riscv64imac-unknown-none-elf`), `cargo-generate 0.26.0`, `clang 21.1.8`, `yasm 1.3.0`, `GNU Make 4.4.1`, `/home/wwamb/.fiber/fnn` (`fnn Fiber v0.10.1`), `/home/wwamb/.fiber/fnn-cli` (`0.10.1`), `/home/wwamb/.local/bin/ckb-cli` (`v1.12.0`).

### Live CKB Public Testnet & Fiber v0.10.1 Verified Proofs
| Artifact / Milestone | Live Proof / Hash / Explorer Link |
|---|---|
| **Testnet `sUSD` xUDT Mint (10,000 sUSD)** | [`0x3c87285cb3bd...`](https://explorer.nervos.org/aggron/transaction/0x3c87285cb3bda1defe2dd2e0810eb7488bb32b1158ce6a17b8f0ace102f03c59) (`2,000` merchant / `5,000` hub / `3,000` hk-desk) |
| **Deployed `triple-entry-receipt-type` (Type ID, 30,320 B)** | [`0x10a3bbcbe8b6...`](https://explorer.nervos.org/aggron/transaction/0x10a3bbcbe8b67fe78615dc9e4b85e7ccde6d164def66de56ebc31458ca669c19) · `code_hash: 0x8a01fc0996aa50f2952b312e9347cdf2b74ca3a402df08814f6d16ab4ec40bed` |
| **Deployed `merchant-bond-type` (Type ID, 24,864 B)** | [`0x3e854494e7f8...`](https://explorer.nervos.org/aggron/transaction/0x3e854494e7f8f8a2789f5c0051e5685a37fcf07c5871ec0051120356d0c388db) · `code_hash: 0xe87fafe206a0607894f839f6c6c2c79f4c25071fef2ecf822312d8431980aa18` |
| **Fiber Channel `merchant -> hub` (100 sUSD)** | `ChannelReady` · `0x6ecbc49be7b4618860b6dd97b0ab4218f42983ac9b76d4977220e2a1d00cf71c` |
| **Fiber Channel `hub -> hk-desk` (100 sUSD)** | `ChannelReady` · `0x12ecad5fdacf8a53cb8571383f43e6bf2c22d05aa2a5c325d2bcd4f79959535c` |
| **Multi-Hop Hold Invoice (`merchant->hub->hk-desk`)** | `Inflight` -> `Received` -> `settle_invoice(preimage)` -> `Success` · `0x7fc4cdc50e293f93a06bf4f03956978240de2584b92874e49ec2537f54b8da9a` |
| **Type-ID-Enforced 145B `TripleEntryReceiptCell`** | [`0xfb76d1792866...`](https://explorer.nervos.org/aggron/transaction/0xfb76d179286685f22647ac109c23d6ff55e290df63b1f4bac25ee04d02efff76) |
| **Type-ID-Enforced 68B `MerchantBondCell` + `2500 BondShare xUDT`** | [`0xbf6979258b6a...`](https://explorer.nervos.org/aggron/transaction/0xbf6979258b6a415c171e098323d61b9d6e94df3ef843cd0b4a84a2a9f164bbc3) |
| **Atomic 27-Merchant Basket (HHI 370, Max 3.71%)** | [`0x6b7a386caea3...`](https://explorer.nervos.org/aggron/transaction/0x6b7a386caea390d52e7c153015ad2a5b28c1f971b4c59d96c6e34f413efb9ad8) |
| **Pay-As-You-Sell Fiber Micro-Coupon (`1.20 sUSD`)** | `Success` in **`219ms`** · `0xcbbcb9a781090e30a25e381b9dd99a72a3c941e8e2b3f879334427dd325a9584` |
| **Rust CKB-VM Security Suite (`make test`)** | **12/12 `ckb-testtool` honest controls + `LusoCryptoLabs` named-error exploit tests passing** (`66,577` & `45,050` cycles) · Manifest: `packages/shared/src/deployed-scripts.json` |

---

## 1. Current Directory Tree

```text
ckb_project/
├── .agents/skills/                     # 6 official ckb-devrel/ccc AI skills
├── .env / .env.example / .gitignore    # Env secrets & private keys gitignored
├── AGENTS.md                           # Engineering & CKB security guardrails
├── GRAVITY_BUILD_BLUEPRINT.md          # Phased build contract
├── README.md                           # Root war room index
├── package.json                        # Root pnpm workspace ("type": "module", WSL2 contract scripts)
├── pnpm-workspace.yaml                 # apps/*, packages/*, scripts
├── tsconfig.base.json                  # Shared ESM TS config ("moduleResolution": "bundler")
├── docs/
│   ├── 01..05*.md                      # Hackathon research & architecture guides
│   ├── CODEBASE_XRAY.md                # This living architecture map
│   └── WORKING_VS_SIMULATED.md         # Honest disclosure matrix for judges
├── fiber-nodes/
│   ├── wallets.public.json             # Public ckt1... addresses, lockHashes, RPC/P2P ports
│   ├── susd-token.json                 # Live Testnet sUSD xUDT mint proof & script metadata
│   ├── merchant/{config.yml,ckb/key}   # RPC 127.0.0.1:8227 | P2P 8228 (key gitignored)
│   ├── hub/{config.yml,ckb/key}        # RPC 127.0.0.1:8229 | P2P 8230 (key gitignored)
│   └── hk-desk/{config.yml,ckb/key}    # RPC 127.0.0.1:8231 | P2P 8232 (key gitignored)
├── contracts/                          # Rust CKB-VM workspace (ckb-script-templates)
│   ├── Cargo.toml / Makefile           # opt-level="z", LTO, panic="abort", -C passes=lower-atomic
│   ├── contracts/
│   │   ├── triple-entry-receipt-type/  # Append-only 145B receipt + OutPoint-bound attestation (30.3 KB)
│   │   └── merchant-bond-type/         # 68B bond, CellDep Type Hash auth, capacity pin & safe since (24.9 KB)
│   └── tests/src/tests.rs              # 12 ckb-testtool honest control + LusoCryptoLabs exploit tests
├── packages/
│   └── shared/src/
│       ├── index.ts                    # Barrel export (browser-safe ESM)
│       ├── constants.ts                # Testnet RPC, RUSD & sUSD xUDT scripts, Fiber reserves, node ports
│       ├── types.ts                    # TradeOrder, CommercialInvoice, Bond, Basket, MicroCoupon, XRayEvent
│       └── codec.ts                    # Byte-exact 145B TripleEntryReceipt & 68B MerchantBond LE codecs
├── scripts/
│   ├── fiber-rpc.ts                    # Typed fnn v0.10.1 JSON-RPC client (pubkey, Hold Invoices, sha256)
│   ├── generate-testnet-wallets.ts     # Idempotent 3-node key & v0.10.1 config.yml generator
│   ├── mint-test-usd.ts                # Mints 10,000 live Testnet sUSD (KnownScript.XUdt)
│   ├── check-testnet-balances.ts       # Live CKB + sUSD + RUSD balance checker
│   ├── distribute-rusd.ts              # Optional RUSD splitter from hub
│   ├── start-fiber-cluster.ps1         # Boots persistent WSL2 ext4 3-node fnn v0.10.1 cluster
│   ├── setup-fiber-channels.ts         # Connects peers, opens 100 sUSD channels, runs 1 sUSD Hold test
│   ├── deploy-contracts.ts             # Type ID deployer -> writes packages/shared/src/deployed-scripts.json
│   └── e2e-smoke.ts                    # Full 12-step live Testnet E2E integration test
├── apps/
│   ├── api/src/                        # Express 5 ESM TypeScript Orchestrator (127.0.0.1:4000)
│   │   ├── index.ts                    # Server bootstrap + /api/health
│   │   ├── store/trace-log.ts          # JSON-persisted state store + SSE /api/xray/stream bus
│   │   ├── services/
│   │   │   ├── ckb-env.ts              # Wallet/key loader, Testnet CCC client, deployed-scripts loader
│   │   │   ├── ai-invoice.ts           # HS-coded Commercial Invoice + blake2b-256 invoiceHash
│   │   │   ├── qadi.ts                 # Qadi Sandbox API client + transparent SANDBOX_FALLBACK
│   │   │   ├── fiber-orchestrator.ts   # Dual Fiber engine: Hold Invoice escrow + micro-coupon streamer
│   │   │   ├── china-payout.ts         # ChinaPayoutAdapter + LianLianBvnkAdapter spec + SandboxChinaBankSimulator
│   │   │   ├── ckb-receipt.ts          # Anchors 145B TripleEntryReceiptCell on CKB Public Testnet
│   │   │   ├── credit-engine.ts        # Scans onchain CKB receipts -> Score (0-100), Tier, 35% Bond Cap
│   │   │   ├── bond-service.ts         # Mints 68B MerchantBondCell + fractional BondShare xUDT
│   │   │   ├── pool-allocator.ts       # SeededCohortService (25 importers) + Atomic Multi-Merchant Basket tx
│   │   │   └── repayment-streamer.ts   # Pay-As-You-Sell M-Pesa Till -> instant Fiber sUSD micro-coupon
│   │   └── routes/{trades,bonds,pools,xray}.ts
│   └── web/src/                        # Next.js 15 App Router + @ckb-ccc/connector-react (port 3000)
│       ├── lib/api.ts                  # Typed REST + SSE client
│       ├── app/{layout,providers,page}.tsx
│       └── components/
│           ├── ImporterCheckoutTab.tsx
│           ├── MerchantCreditBondTab.tsx
│           ├── InvestorPoolMarketTab.tsx
│           └── ProtocolXRayDrawer.tsx
```

---

## 2. Function-to-Function Call Graph (All 12 Steps Implemented & Verified)

1. `ImporterCheckoutTab.tsx` -> `POST /api/trades` (`routes/trades.ts`)
2. `routes/trades.ts` -> `ai-invoice.ts::generateCommercialInvoice()` -> `ccc.hashCkb` (`invoiceHash`)
3. `routes/trades.ts` -> `qadi.ts::createKenyaQuote()` (`POST /v1/onramps/quote` or transparent `SANDBOX_FALLBACK`)
4. `POST /api/trades/:id/qadi-webhook` -> `qadi.ts::buildSimulatedWebhookPayload()` (Base USDC confirmed)
5. `routes/trades.ts` -> `fiber-orchestrator.ts::createSupplierHoldInvoice()` -> `hk-desk` `new_invoice` (`payment_hash`, `hash_algorithm="sha256"`)
6. `routes/trades.ts` -> `fiber-orchestrator.ts::lockHoldPayment()` -> `merchant` `send_payment` (`Inflight`) + `hk-desk` `get_invoice` (`Received`)
7. `routes/trades.ts` -> `china-payout.ts::SandboxChinaBankSimulator.initiateUsdPayout()` & `getPayoutStatus()` (verifies `invoiceHash`, returns HK CHATS MT103 proof)
8. `routes/trades.ts` -> `fiber-orchestrator.ts::settleHoldInvoice()` -> `hk-desk` `settle_invoice(preimage)` -> `merchant` `get_payment` (`Success`)
9. `routes/trades.ts` -> `ckb-receipt.ts::mintTripleEntryReceipt()` -> `@ckb-ccc/shell` 145B CKB Testnet cell (`TripleEntryReceiptCell`)
10. `MerchantCreditBondTab.tsx` -> `GET /api/bonds/credit` (`credit-engine.ts::computeCreditScore()`) + `POST /api/bonds/issue` (`bond-service.ts::issueMerchantBond()` -> 68B `MerchantBondCell` + `BondShare` xUDT)
11. `InvestorPoolMarketTab.tsx` -> `POST /api/pools/allocate` (`pool-allocator.ts::allocateDiversifiedBasket()` -> 1 atomic CKB tx delivering independent `BondShare` xUDT cells across 26 merchants, `<= 5%` max weight, HHI 385)
12. `MerchantCreditBondTab.tsx` -> `POST /api/bonds/:id/repay-sale` (`repayment-streamer.ts::streamSaleRepayment()` -> `fiber-orchestrator.ts::sendMicroCouponPayment()` in `<1s`) + SSE `/api/xray/stream` -> `ProtocolXRayDrawer.tsx`

---

## 3. Data Contract & Binary Layout Table

### A. `TripleEntryReceiptData` — Exact **145 Bytes** (Little-Endian; Rust `triple-entry-receipt-type` & TS `codec.ts`)
| Byte Range | Field | Type | Validation |
|---|---|---|---|
| `[0..1]` | `version` | `u8` | `== 1` |
| `[1..33]` | `merchant_lock_hash` | `[u8; 32]` | Non-zero |
| `[33..65]` | `supplier_id_hash` | `[u8; 32]` | Non-zero (`blake2b(supplier:account)`) |
| `[65..97]` | `invoice_hash` | `[u8; 32]` | Non-zero (`blake2b(canonicalInvoiceJson)`) |
| `[97..129]` | `payment_hash` | `[u8; 32]` | Non-zero (`sha256(preimage)`), unique per tx |
| `[129..137]` | `usd_cents` | `u64` LE | `> 0` |
| `[137..145]` | `settled_at` | `u64` LE | `> 0` (Unix seconds) |

### B. `MerchantBondData` — Exact **68 Bytes** (Little-Endian; Rust `merchant-bond-type` & TS `codec.ts`)
| Byte Range | Field | Type | Validation |
|---|---|---|---|
| `[0..1]` | `version` | `u8` | `== 1` |
| `[1..33]` | `merchant_lock_hash` | `[u8; 32]` | Non-zero, immutable after issuance |
| `[33..41]` | `principal_usd_cents` | `u64` LE | `> 0`, `principal * 100 <= verified_90d_volume * 35` |
| `[41..43]` | `coupon_bps` | `u16` LE | `1..=5000`, immutable after issuance |
| `[43..51]` | `maturity_epoch` | `u64` LE | `> 0`, validated via safe `GroupInput[0]` absolute epoch `since` |
| `[51..59]` | `verified_90d_volume_cents` | `u64` LE | Exact sum of authentic `triple-entry-receipt-type` `cell_deps` |
| `[59..67]` | `repaid_usd_cents` | `u64` LE | Monotonically non-decreasing |
| `[67..68]` | `status` | `u8` | `0=Fundraising, 1=Active, 2=Repaid, 3=Defaulted` |

---

## 4. Asset & State-Transition Ledger (All Verified Live)
| Stage | Rail / Layer | Verified Live Movement |
|---|---|---|
| **Token Rail** | CKB L1 `KnownScript.XUdt` | `10,000 sUSD` (`8` decimals) minted by `hub` to `merchant`/`hub`/`hk-desk` (`0x3c87285c...`) |
| **Escrow Leg** | Fiber `v0.10.1` (`merchant -> hub -> hk-desk`) | Multi-hop `100 sUSD` public channels (`ChannelReady`); `5.00 sUSD` Hold Invoice transitioned `Inflight -> Received -> Success` on preimage reveal |
| **3rd Ledger Entry** | CKB Public Testnet | 145B `TripleEntryReceiptCell` anchored live (`0xc61ad24c...`) |
| **Credit & Bonds** | CKB Public Testnet | Live receipt scan -> Score `72/100 (Tier B)` -> 68B `MerchantBondCell` + `2,500 BondShare xUDT` (`0xdf48d14f...`) |
| **25+ Pool Basket** | CKB Public Testnet | 1 atomic tx across 26 merchants (`3.85%` max weight, HHI `385`, `0x75431863...`) — zero pool UTXO contention |
| **Pay-As-You-Sell** | Fiber `v0.10.1` (`merchant -> hub`) | Retail KES 155,000 M-Pesa Till sale -> 10% (`1.20 sUSD`) micro-coupon settled in **`236ms`** |
