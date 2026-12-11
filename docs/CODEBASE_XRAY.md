# CODEBASE_XRAY.md — Living Architecture, Call Graph & Cell Layout Map

> **Current Phase:** `Closed-Loop 4-Loop Architecture Complete & Verified Live on CKB Public Testnet + 3-Node Bidirectional Fiber v0.10.1`
> **Updated:** `2026-12-10`
> **Rule:** Living architecture map maintained per `GRAVITY_BUILD_BLUEPRINT.md` Section 0, Rule 3.

---

## 0. Verified Toolchain, Live Testnet Proof Ledger & Runtime Topology

### Hybrid Path A + WSL2 Ubuntu Runtime
- **Windows Host (`c:\Users\wwamb\OneDrive\Desktop\ckb_project`):** `Node.js v24.13.0`, `pnpm 10.28.0`, `@offckb/cli 0.5.0`, Express ESM API (`apps/api`, port `4000`), Next.js 15 App Router UI (`apps/web`, port `3000`), operational & verification TypeScript scripts (`scripts/`).
- **WSL2 Ubuntu (`Ubuntu 26.04 Resolute Raccoon`):** `rustc 1.100.1` (`riscv64imac-unknown-none-elf`), `cargo-generate 0.26.0`, `clang 21.1.8`, `yasm 1.3.0`, `GNU Make 4.4.1`, `/home/wwamb/.fiber/fnn` (`fnn Fiber v0.10.1`), `/home/wwamb/.fiber/fnn-cli` (`0.10.1`), `/home/wwamb/.local/bin/ckb-cli` (`v1.12.0`).

### Live CKB Public Testnet & Bidirectional Fiber `v0.10.1` Verified Proofs
| Artifact / Milestone | Live Proof / Hash / Explorer Link |
|---|---|
| **Testnet `sUSD` xUDT Mint (`10,000 sUSD`, hub owner)** | [`0x3c87285cb3bd...`](https://explorer.nervos.org/aggron/transaction/0x3c87285cb3bda1defe2dd2e0810eb7488bb32b1158ce6a17b8f0ace102f03c59) (`hub` lockHash + `00000000`) |
| **Deployed `triple-entry-receipt-type` (Type ID, 30,320 B)** | [`0x10a3bbcbe8b6...`](https://explorer.nervos.org/aggron/transaction/0x10a3bbcbe8b67fe78615dc9e4b85e7ccde6d164def66de56ebc31458ca669c19) · `code_hash: 0x8a01fc0996aa50f2952b312e9347cdf2b74ca3a402df08814f6d16ab4ec40bed` |
| **Deployed `merchant-bond-type` (Type ID, 24,864 B)** | [`0x3e854494e7f8...`](https://explorer.nervos.org/aggron/transaction/0x3e854494e7f8f8a2789f5c0051e5685a37fcf07c5871ec0051120356d0c388db) · `code_hash: 0xe87fafe206a0607894f839f6c6c2c79f4c25071fef2ecf822312d8431980aa18` |
| **Bidirectional Fiber Channels (`merchant <-> hub <-> hk-desk`)** | `ChannelReady` (3 live channels): `merchant` (`80.773` out / `119.227` in), `hub` (`192.227` out / `107.773` in), `hk-desk` (`27` out / `73` in) `sUSD` |
| **Loop 1 POS Checkout + Active-Bond Auto-Split (`hub->merchant`)** | `Success` in **`157–179ms`** · `0x44e19c3cf5cd1d473982bb01947eb8694d6d664caee28a42d931d5084bfe85e2` (`+1.81 sUSD` net; `10%` waterfall split) |
| **Loop 2 Bank-Rejection -> Zero-Gas Atomic Fiber Refund** | Rail B (`CN_SWIFT_OUR` / `SAFE 0110`) FAILED → `hk-desk.cancel_invoice` auto-refunded `0x7080adeefeebf1c6f034b7a25f4e0a7e457f1d33b0e91ea1124b89bd8fa4f6b4` |
| **Loop 2 Type-ID-Enforced `145B TripleEntryReceiptCell`** | [`0x52cb734a9b32...`](https://explorer.nervos.org/aggron/transaction/0x52cb734a9b326e15d4d632f21ed9c9f7c18ae8059931dd5f90b35af62937d8ba) (Rail A `XTRANSFER_USD`, `SAFE 1039`, `HS 8517.13.00`) |
| **Loop 3 Type-ID-Enforced `68B MerchantBondCell` + Distinct `BondShare` xUDT** | [`0x86266045167f...`](https://explorer.nervos.org/aggron/transaction/0x86266045167f4fde963f32fb2c78eb071a7082381c9d469afe0a5ba2a7ee50d8) · `BondShare type_hash: 0xaf6ac7ffebbc...` (cryptographically distinct from `sUSD`) |
| **Loop 3 Single-Bond Funding (Closed-Loop Earmarked Credit)** | [`0x085d26d4b7f0...`](https://explorer.nervos.org/aggron/transaction/0x085d26d4b7f0b763f794e0f4b4ee22b69822c12f35f62f9e819936abefc2fca4) (`+500 BondShares` -> Investor; `$500` earmarked for Shenzhen supplier Hold Invoices) |
| **Loop 3 Live CKB L1 `68B MerchantBondCell` `verify_update()` Sync** | [`0x12a08c923ab5...`](https://explorer.nervos.org/aggron/transaction/0x12a08c923ab5fca555b7b2d74370699dd1bdf02c69084597b8cbe21e92f31a77) (Capacity pinned per Pitfall #07; `$179.58` repaid synced on-chain!) |
| **Loop 3 Tranche-Filtered Atomic Baskets (`SENIOR` / `BALANCED` / `JUNIOR`)** | `SENIOR` (`26` Tier A/B, `3.85%` max): [`0x81a805b6...`](https://explorer.nervos.org/aggron/transaction/0x81a805b6bf0157749ffa7017c74af6415c6a353353d663717722534ab8783b4d) · `BALANCED` (`32`, `3.13%`): [`0xe5d25078...`](https://explorer.nervos.org/aggron/transaction/0xe5d25078b5cfc36ed4086fa2b39f7559bf66a7cd9752adfbc39c4f20b871dfa0) · `JUNIOR` (`22` Tier B/C, `4.55%`): [`0x0f1750bb...`](https://explorer.nervos.org/aggron/transaction/0x0f1750bb6eb49e4da8ded0932234830d7989c3fbc953502f1e7e09f2a3b5b17f) |
| **Rust CKB-VM Security Suite & Deterministic Unit Invariants** | **12/12 `ckb-testtool` tests passing (`0.03s`)** + `scripts/verify-invariants.ts` passing (`145B/68B` codecs, integer-cent waterfall conservation, SAFE `1039/0110` gate) |

---

## 1. Current Directory Tree

```text
ckb_project/
├── .agents/skills/                         # 6 official ckb-devrel/ccc AI skills
├── .env / .env.example / .gitignore        # Env secrets (CKB_RPC_URL=https://testnet.ckb.dev/, Airwallex, Base Sepolia, Fonbnk, Qadi, Z.ai)
├── AGENTS.md                               # Engineering & CKB security guardrails
├── GRAVITY_BUILD_BLUEPRINT.md              # Phased build contract
├── README.md                               # Root war room index
├── package.json                            # Root pnpm workspace ("type": "module", WSL2 contract scripts)
├── pnpm-workspace.yaml                     # apps/*, packages/*, scripts
├── tsconfig.base.json                      # Shared ESM TS config ("moduleResolution": "bundler")
├── docs/
│   ├── 01..06*.md                          # Research, guides & Closed-Loop Architecture Spec (06)
│   ├── CODEBASE_XRAY.md                    # This living architecture map
│   └── WORKING_VS_SIMULATED.md             # Honest disclosure matrix for judges
├── fiber-nodes/
│   ├── wallets.public.json                 # Public ckt1... addresses, lockHashes, RPC/P2P ports
│   ├── susd-token.json                     # Live Testnet sUSD xUDT mint proof & script metadata
│   ├── merchant/{config.yml,ckb/key}       # RPC 127.0.0.1:8227 | P2P 8228 (BondShare xUDT owner)
│   ├── hub/{config.yml,ckb/key}            # RPC 127.0.0.1:8229 | P2P 8230 (sUSD owner & Servicing Hub)
│   └── hk-desk/{config.yml,ckb/key}        # RPC 127.0.0.1:8231 | P2P 8232 (Pool BondShare xUDT owner & Hold Desk)
├── contracts/                              # Rust CKB-VM workspace (ckb-script-templates)
│   ├── contracts/
│   │   ├── triple-entry-receipt-type/      # Append-only 145B receipt + OutPoint-bound attestation (30.3 KB)
│   │   └── merchant-bond-type/             # 68B bond, CellDep Type Hash auth, capacity pin & safe since (24.9 KB)
│   └── tests/src/tests.rs                  # 12 ckb-testtool honest control + LusoCryptoLabs exploit tests
├── packages/shared/src/
│   ├── index.ts                            # Barrel export (browser-safe ESM)
│   ├── constants.ts                        # CKB Testnet, RUSD & sUSD xUDT, EVM Relayer, Waterfall & Airwallex constants
│   ├── types.ts                            # Loop 1-4 domain models (Checkout, EvmIngress, Waterfall, Treasury, 5-Factor Credit, Trade, Bond, Pool)
│   ├── codec.ts                            # Byte-exact 145B TripleEntryReceipt & 68B MerchantBond LE codecs
│   └── deployed-scripts.json               # Live Testnet Type ID deployment manifest
├── scripts/
│   ├── fiber-rpc.ts                        # Typed fnn v0.10.1 JSON-RPC client
│   ├── generate-testnet-wallets.ts         # Idempotent 3-node key & v0.10.1 config.yml generator
│   ├── mint-test-usd.ts                    # Mints 10,000 live Testnet sUSD (KnownScript.XUdt)
│   ├── check-testnet-balances.ts           # Live CKB + sUSD + RUSD balance checker
│   ├── start-fiber-cluster.ps1             # Boots persistent WSL2 ext4 3-node fnn v0.10.1 cluster
│   ├── setup-fiber-channels.ts             # Ensures bidirectional 100 sUSD channels (merchant<->hub->hk-desk) + 1 sUSD Hold test
│   ├── deploy-contracts.ts                 # Type ID deployer -> packages/shared/src/deployed-scripts.json
│   ├── verify-invariants.ts                # Deterministic offline unit tests (codecs, waterfall cent conservation, SAFE gate)
│   └── e2e-smoke.ts                        # Full 13-step Closed-Loop Live Testnet E2E verification suite
├── apps/
│   ├── api/src/                            # Express 5 ESM TypeScript Orchestrator (127.0.0.1:4000)
│   │   ├── index.ts                        # Server bootstrap + /api/health + mounts all 5 routers
│   │   ├── store/trace-log.ts              # BigInt-safe JSON state store, EVM replay ledger, Protocol Treasury & SSE bus
│   │   ├── services/
│   │   │   ├── ckb-env.ts                  # Wallet/key loader, Testnet CCC client (2000n priority fee, 180s wait), manifest loader
│   │   │   ├── evm-relayer.ts              # Step 3 Base/Base Sepolia ERC-20 USDC Transfer watcher + replay guard
│   │   │   ├── waterfall-engine.ts         # Integer-cent Bond Servicing Waterfall (Merchant Net / Principal / 82% Inv / 18% Protocol)
│   │   │   ├── checkout-service.ts         # Loop 1 POS Checkout -> Fonbnk/Qadi -> EVM Relayer -> Fiber hub->merchant + Auto-Split
│   │   │   ├── ai-invoice.ts               # Z.ai GLM-5.3-Flash multimodal CN/EN extractor + SAFE 1039/0110 + blake2b-256 invoiceHash
│   │   │   ├── fonbnk.ts                   # Fonbnk v2 HMAC-SHA256 Kenya KES M-Pesa STK Push + SANDBOX_FALLBACK
│   │   │   ├── qadi.ts                     # Qadi Sandbox API Nigeria NGN Bank Transfer + SANDBOX_FALLBACK
│   │   │   ├── onramp-router.ts            # Corridor dispatcher: KE_MPESA -> Fonbnk, NG_BANK -> Qadi
│   │   │   ├── fiber-orchestrator.ts       # Bidirectional Fiber v0.10.1 engine (hub->merchant, Hold Invoices, persisted preimage vault)
│   │   │   ├── china-payout.ts             # AirwallexSandboxAdapter (4 real HTTP calls) + Rail A (1039) & Rail B SWIFT OUR (0110) Simulator
│   │   │   ├── ckb-receipt.ts              # Anchors 145B TripleEntryReceiptCell on CKB Public Testnet
│   │   │   ├── credit-engine.ts            # Loop 4 5-Factor Stock-to-Cash Velocity Engine (T_vel 30% + V_90 25% + R_stream 20% + C_freq 15% + D_supp 10%)
│   │   │   ├── bond-service.ts             # Mints 68B MerchantBondCell + distinct BondShare xUDT, Single-Bond Funding & live L1 verify_update() sync
│   │   │   ├── pool-allocator.ts           # 30-Importer SeededCohortService + Tranche-Filtered Atomic Baskets (distinct Pool BondShare xUDT)
│   │   │   └── repayment-streamer.ts       # Direct Pay-As-You-Sell Fiber sweep with full waterfall & treasury accounting
│   │   └── routes/{checkouts,trades,bonds,pools,xray}.ts
│   └── web/src/                            # Next.js 15 App Router + @ckb-ccc/connector-react (port 3000)
│       ├── lib/api.ts                      # Typed REST + SSE client for all 4 loops
│       ├── app/{layout,providers,page}.tsx
│       └── components/
│           ├── ImporterCheckoutTab.tsx     # Loop 1 POS Checkout & Loop 2 HK/Mainland Supplier Settlement + Bank-Reject Auto-Refund
│           ├── MerchantCreditBondTab.tsx   # Loop 4 5-Factor Velocity Credit, Covenants, Distinct Bond Issuance & L1 68B Sync
│           ├── InvestorPoolMarketTab.tsx   # Loop 3 Realtime Yield Waterfall Treasury, Single-Bond Funding & 30-Importer Tranches
│           └── ProtocolXRayDrawer.tsx      # Bidirectional Fiber balances + real-time SSE audit drawer
```

---

## 2. Closed-Loop Call Graph (All 4 Loops Verified End-to-End)

- **Loop 1 — Merchant POS Checkout & 4-Step Fiat → Fiber `sUSD` Ingress:**
  `ImporterCheckoutTab.tsx` → `POST /api/checkouts` (`routes/checkouts.ts`) → `checkout-service.ts::processMerchantCheckout()` → `onramp-router.ts` (Fonbnk KE / Qadi NG) → `evm-relayer.ts::verifyOrRecordEvmUsdcIngress()` → `waterfall-engine.ts::computeYieldWaterfall()` → `fiber-orchestrator.ts::deliverCheckoutProceedsToMerchant()` (`hub -> merchant`, `157–179ms`) → updates active bond & `ProtocolTreasuryLedger`.
- **Loop 2 — `GLM-5.3-Flash` Customs & HK → Mainland China USD Settlement:**
  `POST /api/trades/parse-proforma` (`ai-invoice.ts::extractProformaWithGlm()`) → `POST /api/trades` (`generateCommercialInvoice()` with SAFE `1039`/`0110` + `OUR`/`LOCAL_CHATS` + `ccc.hashCkb`) → `POST /api/trades/:id/onramp-webhook` → `fiber-orchestrator.ts::createSupplierHoldInvoice()` + `lockHoldPayment()` (`merchant -> hub -> hk-desk`) → `china-payout.ts::executeHkChinaPayout()` (`AirwallexSandboxAdapter` or `SandboxChinaBankSimulator`, Rail A `1039` or Rail B `CN_SWIFT_OUR` `0110`) → on `SETTLED`: `settleHoldInvoice(preimage)` → `ckb-receipt.ts::mintTripleEntryReceipt()` (`145B` Type-ID cell) + `1.25%` FX margin; on `FAILED`: `cancelHoldInvoice()` zero-gas atomic refund.
- **Loop 4 — 5-Factor Stock-to-Cash Velocity Credit Engine:**
  `GET /api/bonds/credit` → `credit-engine.ts::computeCreditScore()` → scans trailing-90d `findCellsByType(triple-entry-receipt-type)` + Loop 1 verified POS checkouts → computes `T_vel (30%, DIO + margin + buyer phone-hash Shannon entropy)`, `V_90 (25%)`, `R_stream (20%)`, `C_freq (15%)`, `D_supp (10%)` + `AntiGamingCovenantStatus` + strict monotonic Tier A (`35%`) / B (`25%`) / C (`15%`) / D (`0%`).
- **Loop 3 — Working-Capital Bonds, Distinct `BondShare` xUDTs, L1 Sync & 30-Importer Pools:**
  - `POST /api/bonds/issue` → `bond-service.ts::issueMerchantBond()` (signed by `merchant` -> `68B MerchantBondCell` + distinct `BondShare` xUDT `merchantLockHash + 00000000` `!= sUSD` + `0.75%` origination fee).
  - `POST /api/bonds/:id/fund` → `bond-service.ts::fundSingleBond()` (mints `BondShare` xUDT to investor + unlocks closed-loop `earmarkedSupplierCreditUsdCents`).
  - `POST /api/bonds/:id/sync-onchain` → `bond-service.ts::syncBondRepaymentOnchain()` (executes live `(1->1)` CKB L1 `merchant-bond-type::verify_update()` with pinned capacity).
  - `POST /api/pools/allocate` → `pool-allocator.ts::allocateDiversifiedBasket()` (filters `SENIOR` A/B `22+`, `BALANCED` A/B/C `30+`, `JUNIOR` B/C `20+`, `<= 5%` max weight, signed by `hk-desk` -> distinct Pool `BondShare` xUDT `hkDeskLockHash + 00000000` `!= sUSD` + `0.50%` pool management fee).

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
| `[137..145]` | `settled_at` | `u64` LE | `> 0` (Unix seconds, trailing-90d indexed) |

### B. `MerchantBondData` — Exact **68 Bytes** (Little-Endian; Rust `merchant-bond-type` & TS `codec.ts`)
| Byte Range | Field | Type | Validation |
|---|---|---|---|
| `[0..1]` | `version` | `u8` | `== 1` |
| `[1..33]` | `merchant_lock_hash` | `[u8; 32]` | Non-zero, immutable after issuance |
| `[33..41]` | `principal_usd_cents` | `u64` LE | `> 0`, `principal * 100 <= verified_90d_volume * 35` |
| `[41..43]` | `coupon_bps` | `u16` LE | `1..=5000`, immutable after issuance |
| `[43..51]` | `maturity_epoch` | `u64` LE | `> 0`, validated via safe `GroupInput[0]` absolute epoch `since` |
| `[51..59]` | `verified_90d_volume_cents` | `u64` LE | Exact sum of authentic `triple-entry-receipt-type` `cell_deps` |
| `[59..67]` | `repaid_usd_cents` | `u64` LE | Monotonically non-decreasing (verified live via `verify_update`) |
| `[67..68]` | `status` | `u8` | `0=Fundraising, 1=Active, 2=Repaid, 3=Defaulted` |

### C. Cryptographic xUDT Asset Separation on CKB L1 (Zero Collision Invariant)
| Asset | xUDT Owner Lock (`args[0..32]`) | Purpose |
|---|---|---|
| **`sUSD` Stablecoin** | `hub` (`0x7076eafa...`) | Fiber channel settlement liquidity (`merchant <-> hub <-> hk-desk`) |
| **Merchant `BondShare` xUDT** | `merchant` (`0x6bd16e01...`) | Individual working-capital bond fractional claims (`$1.00` face value) |
| **Pool `BondShare` xUDT** | `hk-desk` (`0xcc1ec05d...`) | Diversified 20–32 importer tranche basket fractional claims |
