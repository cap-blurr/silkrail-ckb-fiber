# CODEBASE_XRAY.md — Living Architecture, Call Graph & Cell Layout Map

> **Current Phase:** `Phase 1 Part A Complete` (Shared Constants + 3 Testnet Wallets + `fnn v0.10.1` Configs + Operational Scripts; awaiting Testnet CKB/RUSD faucet funding for Phase 1 Part B channel & Hold Invoice smoke test)
> **Updated:** `2026-12-03`
> **Rule:** Updated at the end of **every** phase per `GRAVITY_BUILD_BLUEPRINT.md` Section 0, Rule 3.

---

## 0. Verified Toolchain & Runtime Topology (Phase 0)

**Hybrid Path A Architecture:**
- **Windows Host (`c:\Users\wwamb\OneDrive\Desktop\ckb_project`):** Runs `Node.js v24.13.0`, `pnpm 10.28.0`, `@offckb/cli 0.5.0`, official `ckb-devrel/ccc` skills (`.agents/skills/`), and will host the TypeScript ESM backend (`apps/api`) and Next.js App Router frontend (`apps/web`).
- **WSL2 Ubuntu (`Ubuntu 26.04 Resolute Raccoon`, `/mnt/c/Users/wwamb/OneDrive/Desktop/ckb_project`):** Runs the Rust CKB-VM compiler toolchain and the 3 isolated `fnn v0.10.1` Fiber Testnet nodes (`127.0.0.1:8227/8229/8231` forwarded transparently to Windows `localhost`).
  - *Why Hybrid Path A + WSL2:* Native Windows Visual Studio Build Tools 2022 (`17.14.24`) was in a canceled/incomplete state (missing Windows SDK `.lib`/headers) and Windows Smart App Control blocked unsigned downloaded `.exe` binaries (`cargo-binstall.exe`). Running Rust/Clang/LLVM/yasm/make and `fnn v0.10.1` inside WSL2 Ubuntu avoids both issues cleanly with zero toolchain drift, while `Docker Desktop` (`nervos/fiber:0.10.1`) remains an optional backup (daemon currently stopped).

| Tool / Component | Environment | Verified Version / Path |
|---|---|---|
| `git` | Windows / WSL2 | `2.52.0.windows.1` / `2.53.0` |
| `node` / `pnpm` | Windows | `v24.13.0` / `10.28.0` |
| `@offckb/cli` | Windows (`%LOCALAPPDATA%\pnpm`) | `0.5.0` |
| `ckb-devrel/ccc` skills | Workspace `.agents/skills/` | 6 skills installed (`ckb-ccc-udt` skipped upstream due to YAML parse error) |
| `rustc` / `rustup` | WSL2 Ubuntu | `1.100.1 (20ddd0171 2026-11-25)` (`stable-x86_64-unknown-linux-gnu`) |
| RISC-V Target | WSL2 Ubuntu | `riscv64imac-unknown-none-elf` |
| `cargo-generate` | WSL2 Ubuntu (`~/.cargo/bin/cargo-generate`) | `0.26.0` |
| `clang` / `llvm` / `lld` | WSL2 Ubuntu (`/usr/lib/llvm-21/bin`) | `Ubuntu clang version 21.1.8` |
| `yasm` / `make` | WSL2 Ubuntu | `yasm 1.3.0` / `GNU Make 4.4.1` |
| `fnn` & `fnn-cli` | WSL2 Ubuntu (`/home/wwamb/.fiber/fnn`, `fnn-cli`) | `fnn Fiber v0.10.1 (d9b6bbd 2026-11-14)` |
| `ckb-cli` | WSL2 Ubuntu (`/home/wwamb/.local/bin/ckb-cli`) | `v1.12.0` |

---

## 1. Current Directory Tree

### Present at End of Phase 1 Part A
```text
ckb_project/
├── .agents/                          # Installed ckb-devrel/ccc AI skills (6 skills)
├── .claude/                          # Skill symlinks created by skills CLI
├── .git/                             # Initialized Git repository
├── .gitignore                        # Ignores node_modules, .env, fiber keys/stores, build artifacts
├── .env                              # Local env template (user to add QADI_API_KEY; gitignored)
├── .env.example                      # Canonical env template (Qadi, CKB RPC, Fiber RPCs, ports)
├── AGENTS.md                         # Engineering & CKB security guardrails
├── GRAVITY_BUILD_BLUEPRINT.md        # Phased build contract (Phases 0-5)
├── README.md                         # Root war room index
├── package.json                      # Root pnpm workspace ("type": "module", WSL2 contract scripts)
├── pnpm-workspace.yaml               # apps/*, packages/*, scripts
├── tsconfig.base.json                # Shared ESM TS config ("moduleResolution": "bundler")
├── docs/
│   ├── 01-hackathon-brief-and-project-evaluation.md
│   ├── 02-system-architecture-and-china-rails.md
│   ├── 03-solidity-to-ckb-developer-guide.md
│   ├── 04-windows-dev-setup-and-14day-execution-plan.md
│   ├── 05-testnet-funding-and-minds-eye-map.md
│   ├── CODEBASE_XRAY.md              # This living architecture map
│   └── WORKING_VS_SIMULATED.md       # Honest disclosure matrix for judges
├── fiber-nodes/
│   ├── wallets.public.json           # Public ckt1... addresses, lockHashes, RPC/P2P ports
│   ├── merchant/{config.yml,ckb/key} # RPC 127.0.0.1:8227 | P2P 8228 (key gitignored)
│   ├── hub/{config.yml,ckb/key}      # RPC 127.0.0.1:8229 | P2P 8230 (key gitignored)
│   └── hk-desk/{config.yml,ckb/key}  # RPC 127.0.0.1:8231 | P2P 8232 (key gitignored)
├── packages/
│   └── shared/
│       ├── package.json              # @silkrail/shared ("type": "module")
│       ├── tsconfig.json             # Extends tsconfig.base.json
│       └── src/
│           ├── index.ts              # Barrel export
│           └── constants.ts          # Testnet RUSD type script, reserves, node ports, formatRusd/parseRusd
└── scripts/
    ├── package.json                  # @silkrail/scripts ("@ckb-ccc/shell", "@ckb-ccc/fiber", "tsx")
    ├── tsconfig.json                 # Extends tsconfig.base.json
    ├── fiber-rpc.ts                  # Typed Fiber v0.10.1 JSON-RPC + Hold Invoice wrapper
    ├── generate-testnet-wallets.ts   # Generates 3 keys + config.ymls + wallets.public.json
    ├── check-testnet-balances.ts     # Queries live Testnet CKB + RUSD balances
    ├── distribute-rusd.ts            # Splits hub RUSD to merchant (50) & hk-desk (25)
    ├── start-fiber-cluster.ps1       # Syncs configs/keys to WSL2 ext4 & boots 3 fnn v0.10.1 daemons
    └── setup-fiber-channels.ts       # Connects peers, opens 30 RUSD channels, runs 1 RUSD Hold test
```

### Generated Public Fiber Node Wallets (Phase 1 Part A)
| Role | RPC / P2P | Address (`ckt1...`) | Lock Hash |
|---|---|---|---|
| `merchant` | `127.0.0.1:8227` / `8228` | `ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsq29f2vx4etujzaj7mx4l9f4znkh8p0yu6csj7v2m` | `0x6bd16e01a202d29b1ee7156bc1ef75ba9893c5b7e03d760645f051848fa59fc4` |
| `hub` | `127.0.0.1:8229` / `8230` | `ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqfqk2kcgxqn432t9tjrvzaljlq8cfrwexg6hptaq` | `0x7076eafab1d64e9296734a1f693bb2c6c24734befd663b105c86a3e07b6b9968` |
| `hk-desk` | `127.0.0.1:8231` / `8232` | `ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsq0dm46ruwcz9q7xh3wvlqhy5csuyjd34vqvt94ul` | `0xcc1ec05d1d498eb7d1aba83928dd8d8e26013ad0dd8118660bfa16643bc80ddc` |

### Planned Directories & Files (Phases 2–5)
- `[Planned - Phase 2]` `contracts/contracts/triple-entry-receipt-type/`, `contracts/contracts/merchant-bond-type/`, `contracts/tests/`, `packages/shared/src/deployed-scripts.json`
- `[Planned - Phase 3]` `packages/shared/src/{types,codec}.ts`, `apps/api/src/{index.ts,store/trace-log.ts,services/{qadi,ai-invoice,fiber-orchestrator,china-payout,ckb-receipt}.ts,routes/{trades,xray}.ts}`
- `[Planned - Phase 4]` `apps/api/src/services/{credit-engine,bond-service,pool-allocator,repayment-streamer}.ts`, `apps/api/src/routes/{bonds,pools}.ts`, `scripts/e2e-smoke.ts`
- `[Planned - Phase 5]` `apps/web/src/app/{layout,providers,page}.tsx`, `apps/web/src/components/{ImporterCheckoutTab,MerchantCreditBondTab,InvestorPoolMarketTab,ProtocolXRayDrawer}.tsx`

---

## 2. Function-to-Function Call Graph

### Implemented Operational Graph (Phase 1 Part A)
- `scripts/generate-testnet-wallets.ts` -> `ccc.SignerCkbPrivateKey` -> derives `ckt1...` & `lockHash` -> writes `fiber-nodes/*/ckb/key`, `fiber-nodes/*/config.yml`, `fiber-nodes/wallets.public.json`
- `scripts/check-testnet-balances.ts` -> `ccc.ClientPublicTestnet.getBalanceSingle()` + `findCellsByLock(RUSD)` -> prints live CKB & RUSD readiness
- `scripts/distribute-rusd.ts` -> `resolveRusdCellDep()` -> `tx.completeInputsByUdt()` -> `tx.completeInputsByCapacity()` -> `tx.completeFeeBy()` -> `signer.sendTransaction()`
- `scripts/start-fiber-cluster.ps1` -> copies configs/keys to WSL2 `~/.fiber-cluster/*` -> boots 3 `fnn v0.10.1` nodes -> polls `node_info` on `127.0.0.1:8227/8229/8231`
- `scripts/setup-fiber-channels.ts` -> `FiberNodeClient` (`scripts/fiber-rpc.ts`) -> `connectPeer` -> `openRusdChannel(30 RUSD)` -> `hkDesk.newHoldInvoice` -> `merchant.sendPayment` (`Inflight`) -> `hkDesk.settleInvoice(preimage)` -> `Success`

### Planned 12-Step Execution Call Graph (Phases 1–5)
1. `[Phase 5]` `ImporterCheckoutTab.tsx` -> `POST /api/trades` (`apps/api/src/routes/trades.ts`)
2. `[Phase 3]` `trades.ts` -> `ai-invoice.ts::generateCommercialInvoice()` (HS `8517.13.00` JSON + PDF + `blake2b256` `invoiceHash`)
3. `[Phase 3]` `trades.ts` -> `qadi.ts::createKenyaQuote()` (`POST /v1/onramps/quote` for `ke-mpesa-rail-04` / `ke-bank-rail-01`)
4. `[Phase 3]` `POST /api/trades/:id/qadi-webhook` -> `qadi.ts::handleQadiWebhook()` (`fiat_order.fulfilled`, Base USDC settled)
5. `[Phase 3]` `fiber-orchestrator.ts::createSupplierHoldInvoice()` -> `hkDeskSdk.newInvoice({ currency: "Fibt", payment_hash, udt_type_script: RUSD })`
6. `[Phase 3]` `fiber-orchestrator.ts::lockHoldPayment()` -> `merchantSdk.sendPayment({ invoice })` (routes via `hub`, TLC locked `Inflight`)
7. `[Phase 3]` `china-payout.ts::ChinaPayoutAdapter.initiateUsdPayout()` -> HK CHATS / LianLian USD payout tagged with `invoiceHash`
8. `[Phase 3]` `fiber-orchestrator.ts::settleHoldInvoice()` -> `hkDeskSdk.settleInvoice({ payment_hash, payment_preimage })` -> `merchantSdk.getPayment` (`Success`)
9. `[Phase 3]` `ckb-receipt.ts::mintTripleEntryReceipt()` -> `@ckb-ccc/shell` tx (`TripleEntryReceiptCell`, `triple-entry-receipt-type`)
10. `[Phase 4]` `credit-engine.ts::computeCreditScore()` (`client.findCellsByType`) -> `bond-service.ts::issueMerchantBond()` (`MerchantBondCell` + `BondShare` xUDT)
11. `[Phase 4]` `pool-allocator.ts::allocateDiversifiedBasket()` -> 1 atomic CKB tx delivering independent `BondShare` xUDT cells across 25 merchants (`<= 5%` single-merchant cap)
12. `[Phase 4]` `repayment-streamer.ts::streamSaleRepayment()` -> `merchantSdk.sendPayment` (10% M-Pesa Till retail sale split in Fiber RUSD) + `trace-log.ts` SSE push to `ProtocolXRayDrawer.tsx`

---

## 3. Data Contract & Binary Layout Table

### Locked Onchain Cell Data Schemas (Little-Endian Fixed Layouts)

#### A. `TripleEntryReceiptData` — Exact **145 Bytes** (`[Phase 2-3]`)
| Byte Range | Field | Type | Encoding / Constraint |
|---|---|---|---|
| `[0..1]` | `version` | `u8` | Must equal `1` |
| `[1..33]` | `merchant_lock_hash` | `[u8; 32]` | Non-zero 32-byte blake2b lock hash of merchant |
| `[33..65]` | `supplier_id_hash` | `[u8; 32]` | Non-zero `blake2b(supplierName + ":" + bankAccount)` |
| `[65..97]` | `invoice_hash` | `[u8; 32]` | Non-zero `blake2b(canonicalCommercialInvoiceJson)` |
| `[97..129]` | `payment_hash` | `[u8; 32]` | Non-zero `sha256(preimage)` from Fiber Hold Invoice |
| `[129..137]` | `usd_cents` | `u64` (LE) | Must be `> 0` |
| `[137..145]` | `settled_at` | `u64` (LE) | Unix timestamp (seconds) |

#### B. `MerchantBondData` — Exact **68 Bytes** (`[Phase 2-4]`)
| Byte Range | Field | Type | Encoding / Constraint |
|---|---|---|---|
| `[0..1]` | `version` | `u8` | Must equal `1` |
| `[1..33]` | `merchant_lock_hash` | `[u8; 32]` | Non-zero merchant lock hash |
| `[33..41]` | `principal_usd_cents` | `u64` (LE) | Issuance invariant: `principal * 100 <= verified_90d_volume_cents * 35` |
| `[41..43]` | `coupon_bps` | `u16` (LE) | Annual coupon rate in basis points (e.g., `1450` = `14.50%`) |
| `[43..51]` | `maturity_epoch` | `u64` (LE) | CKB epoch number for safe `since` verification |
| `[51..59]` | `verified_90d_volume_cents` | `u64` (LE) | Summed from authentic `triple-entry-receipt-type` `cell_deps` |
| `[59..67]` | `repaid_usd_cents` | `u64` (LE) | Monotonically non-decreasing on updates |
| `[67..68]` | `status` | `u8` | `0=Fundraising`, `1=Active`, `2=Repaid`, `3=Defaulted` |

### Verified CKB Testnet & Fiber `v0.10.1` Constants
| Parameter | Verified Value |
|---|---|
| CKB Testnet RPC | `https://testnet.ckbapp.dev/` (`ckt1...` addresses) |
| Fiber Baseline & Currency | `fnn v0.10.1`, `currency: "Fibt"` (`--currency Fibt`) |
| Testnet RUSD Type Script (`8` decimals) | `code_hash: 0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a`, `hash_type: "type"`, `args: 0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b` |
| RUSD Units & Relay Minimum | `100000000` = `1 RUSD`; `2000000000` = `20 RUSD` public relay minimum |
| Fiber V2 Channel Reserves (per side) | `100 CKB` (native CKB channel) / **`181 CKB`** (RUSD UDT channel) |

---

## 4. Asset & State-Transition Ledger

| Step | Layer / Rail | Asset / Hash / Cell Transition | Status |
|---|---|---|---|
| **0** | Local Dev Environment | Hybrid Path A toolchain (`WSL2 Rust/Clang/fnn v0.10.1` + `Windows Node/pnpm/OffCKB`) & monorepo scaffold verified | **Done (Phase 0 — Zero live assets moved)** |
| **1–2** | AI Invoice + Qadi Kenya | Importer order -> HS `8517.13.00` JSON + `invoiceHash` -> Qadi KES quote (`ke-mpesa-rail-04` / `ke-bank-rail-01`) | Planned (Phase 3) |
| **3–4** | Qadi -> Fiber Liquidity Bridge | `fiat_order.fulfilled` (Base USDC in Qadi Treasury) triggers Fiber `hk-desk` Hold Invoice (`paymentHash = sha256(preimage)`) & `merchant -> hub -> hk-desk` RUSD TLC lock (`Inflight`) | Planned (Phase 1 & 3) |
| **5–6** | China Payout -> Fiber Settle | `ChinaPayoutAdapter` settles USD tagged with `invoiceHash` -> reveals `preimage` -> `settleInvoice` transitions RUSD TLC to `Success` | Planned (Phase 3) |
| **7** | CKB L1 Receipt | Mints immutable 145B `TripleEntryReceiptCell` (`triple-entry-receipt-type`, Type ID) | Planned (Phase 2 & 3) |
| **8–9** | CKB L1 Bond & 25-Pool | `credit-engine` indexes receipts -> mints 68B `MerchantBondCell` + `BondShare` xUDT -> 1 atomic tx allocates `<= 5%`/merchant across 25-merchant basket (zero pool UTXO contention) | Planned (Phase 2 & 4) |
| **10** | Fiber Micro-Coupon Stream | Retail M-Pesa Till sale triggers 10% RUSD micro-repayment via `merchantSdk.sendPayment` in `< 2s` | Planned (Phase 4) |
