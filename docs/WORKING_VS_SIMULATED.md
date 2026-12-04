# WORKING_VS_SIMULATED.md — Honest Live vs. Simulated Disclosure Matrix

> **Purpose:** Zero silent mocks. Every judge, reviewer, and user can verify exactly which parts of SilkRail run against **live networks / testnets** versus **transparently badged sandbox simulators**, both in code (`Sandbox*` / `Seeded*` naming) and in the UI (`LIVE TESTNET` vs `SANDBOX SIMULATED` badges).

---

## Component Disclosure Matrix

| Component | Module / File (Planned) | Real Network vs. Simulated | Details & Production Path | Current Status |
|---|---|---|---|---|
| **Path A Toolchain & Fiber Node Binary** | Local Host + WSL2 Ubuntu (`~/.fiber/fnn`) | **LIVE LOCAL BINARY** | `fnn v0.10.1`, `Rust 1.100.1` (`riscv64imac-unknown-none-elf`), `Clang 21.1.8`, `yasm 1.3.0`, `GNU Make 4.4.1`, `@offckb/cli 0.5.0` | **Verified (Phase 0)** |
| **3-Node Fiber RUSD Cluster & Hold Invoices** | `fiber-nodes/{merchant,hub,hk-desk}`, `fiber-orchestrator.ts` | **LIVE TESTNET** (`fnn v0.10.1`, `currency: "Fibt"`, Testnet RUSD) | Real multi-hop `merchant <-> hub <-> hk-desk` RUSD channels (`181 CKB` reserve/side), real TLC `Inflight` Hold Invoices & atomic `settleInvoice(preimage)` | Planned (Phase 1 & 3) |
| **CKB Rust Smart Contracts (Type ID)** | `contracts/contracts/{triple-entry-receipt-type,merchant-bond-type}` | **LIVE TESTNET** + `ckb-testtool` Security Suite | Compiled to `riscv64` RISC-V binaries, verified with honest controls + `LusoCryptoLabs` named-error exploit tests, deployed on CKB Testnet via Type ID | Planned (Phase 2) |
| **CKB L1 Receipt, Bond & Basket Transactions** | `ckb-receipt.ts`, `credit-engine.ts`, `bond-service.ts`, `pool-allocator.ts` | **LIVE TESTNET** (`https://testnet.ckbapp.dev/`, `@ckb-ccc/shell`) | Real `TripleEntryReceiptCell` (145B), `MerchantBondCell` (68B), `BondShare` xUDT, and atomic multi-merchant basket transactions visible on CKB Testnet Explorer | Planned (Phase 3 & 4) |
| **Kenya Fiat On-Ramp (KES -> Base USDC)** | `apps/api/src/services/qadi.ts` | **LIVE SANDBOX API** (`https://sandboxapi.qadi.io`) + transparent `SANDBOX_FALLBACK` | Calls live Qadi Sandbox (`ke-mpesa-rail-04`, `ke-bank-rail-01`). Includes explicit `simulateSandboxPaymentWebhook()` demo trigger & falls back transparently with `SANDBOX_FALLBACK` X-Ray badge if a sandbox rail is temporarily offline | Planned (Phase 3) |
| **AI Commercial Invoice & Hashing** | `apps/api/src/services/ai-invoice.ts` | **LIVE HASHING** (`blake2b-256`) + **OPTIONAL LLM / DETERMINISTIC FALLBACK** | Uses OpenAI LLM when `OPENAI_API_KEY` is provided; otherwise uses deterministic HS `8517.13.00` structured generator (flagged in metadata) + real `blake2b256` `invoiceHash` | Planned (Phase 3) |
| **China / HK USD Bank Payout** | `apps/api/src/services/china-payout.ts` | **SIMULATED ADAPTER** (`SandboxChinaBankSimulator`) behind `ChinaPayoutAdapter` | Validates `invoiceHash`, returns deterministic mock HK CHATS / MT103 `bankProofHash` to trigger Step 8 preimage reveal. Swappable 1:1 with production `LianLianBvnkAdapter` (HK CHATS / LianLian Global + BVNK) | Planned (Phase 3) |
| **25-Merchant Pool Cohort Depth** | `apps/api/src/services/pool-allocator.ts` | **HYBRID (LIVE TESTNET + SEEDED COHORT)** | Combines 2–3 live end-to-end CKB Testnet merchants with `SeededCohortService` (25 realistic Nairobi electronics importers) to demonstrate `<= 5%` concentration cap & HHI risk metrics at 25+ business scale | Planned (Phase 4) |
| **Pay-As-You-Sell Retail Till Trigger** | `apps/api/src/services/repayment-streamer.ts` | **SIMULATED RETAIL TRIGGER -> LIVE FIBER RUSD PAYMENT** | Simulated/sandbox M-Pesa Till retail sale event fires a **real** sub-second `merchantSdk.sendPayment` RUSD micro-coupon over the live Fiber channel | Planned (Phase 4) |
| **Web Frontend & Protocol X-Ray Drawer** | `apps/web` (`@ckb-ccc/connector-react`) | **LIVE UI + LIVE SSE TELEMETRY** | Every event in `ProtocolXRayDrawer.tsx` carries an explicit **`LIVE TESTNET`** or **`SANDBOX SIMULATED`** badge | Planned (Phase 5) |

---

## UI & Telemetry Badge Policy
1. **`LIVE TESTNET`** (Green): Backed by real CKB Public Testnet transactions (`explorer.nervos.org/aggron`), real `fnn v0.10.1` Fiber Hold Invoices/payments, or live Qadi Sandbox HTTP responses.
2. **`SANDBOX SIMULATED`** (Amber): Produced by `SandboxChinaBankSimulator`, `SeededCohortService`, `simulateSandboxPaymentWebhook()`, deterministic AI invoice fallback, or simulated retail Till sale triggers.
