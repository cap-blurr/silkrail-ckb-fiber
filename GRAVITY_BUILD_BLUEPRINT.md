# GRAVITY_BUILD_BLUEPRINT.md — Path A Setup & Full-Stack CKB/Fiber Build Contract

> **HOW TO USE THIS FILE IN ANTIGRAVITY IDE:**
> Feed this file to Antigravity IDE inside `c:\Users\wwamb\OneDrive\Desktop\ckb_project` and tell it:
> **"Read `AGENTS.md` and `GRAVITY_BUILD_BLUEPRINT.md`. Execute Phase 0 only, then STOP and give me the Phase Check-In Briefing."**
>
> **Environment & Prerequisites Confirmed by User:**
> - **OS / Toolchain Choice:** **Path A (Native Windows + `fnn v0.10.1` + Docker Desktop available)**
> - **Already Installed:** `Git 2.52.0`, `Node.js v24.13.0`, `npm`, `pnpm 10.28.0`, `Docker Desktop`, `Python 3.14`
> - **Already Completed:** CKBoost Quest 1 registration + Qadi Sandbox API key (`sk_test_...`)
> - **Target Deadline:** **Friday, Dec 18, 2026 at 23:59 UTC** (Hackathon: *Show Me the Use Case: Fiber Network Product Hackathon*)

---

## Section 0: Mandatory Anti-Vibe-Coding & Human-in-the-Loop Protocol

**Antigravity IDE MUST obey every rule below without exception:**

1. **Strict Phased Gatekeeper (STOP After Every Phase):**
   - Execute **ONLY ONE PHASE AT A TIME** (`Phase 0` -> `Phase 1` -> `Phase 2` -> `Phase 3` -> `Phase 4` -> `Phase 5`).
   - At the end of EVERY phase, **STOP** and present a structured **Phase Check-In Briefing** containing:
     1. **Files Created / Modified** (with clickable `file:///` links).
     2. **Plain-English Wiring Diagram:** What each function/module does, who calls it, and what it calls.
     3. **Asset, Hash & Cell Movement:** Exactly how KES, Base USDC, Fiber RUSD, `invoiceHash`, `paymentHash`, `preimage`, CKB Cells, or `xUDT` shares move in this phase.
     4. **Raw Verification Output:** Exact test/build/CLI output observed after the final edit.
     5. **"Explain It to Judges" Cheat Note:** 3 crisp sentences explaining *why* this phase matters to judging criteria.
   - **Wait for explicit user confirmation** before beginning the next phase.

2. **Mandatory `ARCHITECTURE:` Header in Every Code File:**
   Every `.rs`, `.ts`, and `.tsx` file created in this project MUST begin with this exact 5-line comment header:
   ```ts
   /**
    * ARCHITECTURE:
    *   ROLE: <1-sentence responsibility of this file>
    *   CALLED BY: <upstream callers / routes / scripts>
    *   CALLS: <downstream services / RPCs / contracts>
    *   ASSETS & STATE: <exact fiat/USDC/RUSD/CKB Cell/xUDT state touched>
    *   SECURITY INVARIANT: <key CKB pitfall, signature, or validation guarantee>
    */
   ```

3. **Living Codebase X-Ray (`docs/CODEBASE_XRAY.md`):**
   - Create `docs/CODEBASE_XRAY.md` at the end of Phase 0 and **update it at the end of every phase** with:
     - Current directory tree
     - Function-to-function call graph
     - Data contract & binary layout table
     - Asset & state-transition ledger

4. **Zero Silent Mocks (`docs/WORKING_VS_SIMULATED.md`):**
   - Never disguise simulated logic as real network integration.
   - Prefix simulated adapters clearly (`SandboxChinaBankSimulator`, `SeededCohortService`), badge them transparently in the UI, and maintain `docs/WORKING_VS_SIMULATED.md` accurately.

5. **Locked-In 5 First-Place Strategic Upgrades & `AGENTS.md` Obedience:**
   - **Upgrade 1 — Dual Fiber Engine:** Use Fiber Network for BOTH **(a) Atomic Trade Escrow via Hold Invoices** (HK/China bank payout confirmation reveals the preimage) AND **(b) "Pay-As-You-Sell" Micro-Coupon Streaming** (local M-Pesa Till retail sales stream instant RUSD micro-repayments to bondholders).
   - **Upgrade 2 — Legal China Supplier Payout Adapter:** Route via **Hong Kong CHATS / LianLian Global + BVNK / XTransfer USD Virtual Accounts** behind a clean `ChinaPayoutAdapter` interface, using the **AI HS-Coded Commercial Invoice + CKB `TripleEntryReceiptCell`** as the exact compliance invoice-matching proof that prevents bank freezes.
   - **Upgrade 3 — Explicit Qadi -> Fiber Treasury Liquidity Bridge:** Qadi supports USDC/USDT on 10 chains (Base/Solana/EVM/etc.), **not** CKB/Fiber. Implement an explicit **Dual-Sided Treasury Liquidity Orchestrator**: Qadi collects KES via `ke-mpesa-rail-04` / `ke-bank-rail-01` into Base USDC (`sandboxapi.qadi.io`), and its signed `fiat_order.fulfilled` webhook triggers instant **Testnet RUSD** settlement on Fiber (`fnn v0.10.1`).
   - **Upgrade 4 — UTXO-Native Bonds & Contention-Free 25-Merchant Pools:** Never create a global mutable shared pool cell. Build independent `TripleEntryReceiptCell`s, `MerchantBondCell`s, fractional `BondShare` `xUDT`s, and an **Atomic Multi-Merchant Basket Allocator** (combining live testnet merchants + 25 realistic seeded Nairobi electronics importer cohorts with a <= 5% single-merchant concentration cap).
   - **Upgrade 5 — `LusoCryptoLabs` Security & `fnn v0.10.1` Baseline:** Use `fnn v0.10.1` + Testnet **RUSD** (`8` decimals; NOT `USDI`, which is ceasing operations; NOT `v0.11.0-rc1` mixed with `v0.10.1`). Test Rust scripts with both honest control tests and named-error exploit tests in `ckb-testtool`.

---

## Section 1: Complete Monorepo Map & "Follow the Money & Cells" Trace

### Target Directory Tree
```text
ckb_project/
├── AGENTS.md                         # Engineering & CKB security guardrails (already exists)
├── GRAVITY_BUILD_BLUEPRINT.md        # This build contract
├── README.md                         # Root war room index
├── package.json                      # Root pnpm workspace ("type": "module")
├── pnpm-workspace.yaml               # packages/*, apps/*, scripts
├── tsconfig.base.json                # Shared TS config ("moduleResolution": "bundler")
├── .env.example                      # Qadi, Fiber RPCs, CKB RPC, AI keys
├── docs/
│   ├── CODEBASE_XRAY.md              # Living file-by-file map updated every phase
│   ├── WORKING_VS_SIMULATED.md       # Honest disclosure matrix for judges
│   └── ... (existing guides 01-05)
├── fiber-nodes/                      # 3 isolated fnn v0.10.1 Testnet configs & keys (gitignored keys!)
│   ├── merchant/                     # RPC 127.0.0.1:8227 | P2P 8228
│   ├── hub/                          # RPC 127.0.0.1:8229 | P2P 8230
│   └── hk-desk/                      # RPC 127.0.0.1:8231 | P2P 8232
├── scripts/                          # Operational scripts & smoke tests
│   ├── generate-testnet-wallets.ts   # Generates 3 secp256k1 keys + v0.10.1 config.ymls
│   ├── check-testnet-balances.ts     # Reads live CKB + RUSD balances for all 3 nodes
│   ├── start-fiber-cluster.ps1       # Boots merchant, hub, hk-desk fnn nodes cleanly
│   ├── setup-fiber-channels.ts       # Connects peers, opens 30 RUSD channels, runs 1 RUSD Hold test
│   └── e2e-smoke.ts                  # Runs full Trade -> Receipt -> Bond -> Basket -> Coupon test
├── contracts/                        # Rust CKB-VM workspace (ckb-script-templates)
│   ├── contracts/
│   │   ├── triple-entry-receipt-type/ # Append-only 137-byte receipt verifier
│   │   └── merchant-bond-type/       # Receipt-backed bond & safe since verifier
│   └── tests/                        # ckb-testtool unit + LusoCryptoLabs exploit tests
├── packages/
│   └── shared/                       # Shared TS types, binary encoders, Testnet constants, deployed Type IDs
│       └── src/
│           ├── constants.ts          # RUSD type script, CKB RPC, reserves
│           ├── types.ts              # TradeOrder, CommercialInvoice, Bond, BasketPlan, MicroCoupon
│           ├── codec.ts              # Exact 137B TripleEntryReceipt & MerchantBond byte codecs
│           └── deployed-scripts.json # Written in Phase 2 after testnet deployment
├── apps/
│   ├── api/                          # Express ESM TypeScript Orchestrator (port 4000)
│   │   └── src/
│   │       ├── index.ts
│   │       ├── store/trace-log.ts    # Live SSE + JSON protocol trace events for UI X-Ray drawer
│   │       ├── services/
│   │       │   ├── qadi.ts           # Qadi Sandbox API client + webhook signature/simulator
│   │       │   ├── ai-invoice.ts     # HS-coded commercial invoice generator + blake2b-256 hash
│   │       │   ├── fiber-orchestrator.ts # Treasury Liquidity Bridge + Hold Invoice lifecycle
│   │       │   ├── china-payout.ts   # ChinaPayoutAdapter + LianLianBvnkAdapter + SandboxChinaBankSimulator
│   │       │   ├── ckb-receipt.ts    # Mints TripleEntryReceiptCell on CKB Testnet
│   │       │   ├── credit-engine.ts  # Indexes CKB receipts -> Credit Score (0-100) & Bond Cap
│   │       │   ├── bond-service.ts   # Mints MerchantBondCell + BondShare xUDT
│   │       │   ├── pool-allocator.ts # 25-merchant cohort + Atomic Multi-Merchant Basket tx
│   │       │   └── repayment-streamer.ts # Pay-As-You-Sell M-Pesa Till -> Fiber RUSD micro-coupons
│   │       └── routes/
│   │           ├── trades.ts
│   │           ├── bonds.ts
│   │           ├── pools.ts
│   │           └── xray.ts
│   └── web/                          # Next.js App Router + @ckb-ccc/connector-react (port 3000)
│       └── src/
│           ├── app/
│           │   ├── layout.tsx
│           │   ├── providers.tsx     # "use client" <ccc.Provider>
│           │   └── page.tsx          # 3 user-friendly tabs + Live Protocol X-Ray Drawer
│           └── components/
│               ├── ImporterCheckoutTab.tsx
│               ├── MerchantCreditBondTab.tsx
│               ├── InvestorPoolMarketTab.tsx
│               └── ProtocolXRayDrawer.tsx
```

### Shared Data Contracts (`packages/shared/src/types.ts` & `codec.ts`)
- **`TripleEntryReceiptData` (Exact 137-Byte Fixed Layout — Little Endian):**
  - `[0..1]` `version`: `u8` (`1`)
  - `[1..33]` `merchant_lock_hash`: `[u8; 32]`
  - `[33..65]` `supplier_id_hash`: `[u8; 32]` (`blake2b(supplierName + ":" + bankAccount)`)
  - `[65..97]` `invoice_hash`: `[u8; 32]` (`blake2b(canonicalCommercialInvoiceJson)`)
  - `[97..129]` `payment_hash`: `[u8; 32]` (`sha256(preimage)` from Fiber Hold Invoice)
  - `[129..137]` `usd_cents`: `u64` (LE) — *(Wait: add `settled_at: u64` at `[137..145]` OR keep 137 bytes without timestamp and read block header timestamp off-chain; **let's lock exact 145 bytes** `[0..1] version`, `[1..33] merchant_lock_hash`, `[33..65] supplier_id_hash`, `[65..97] invoice_hash`, `[97..129] payment_hash`, `[129..137] usd_cents`, `[137..145] settled_at` so every cell is self-contained and matches both Rust and TypeScript `codec.ts` byte-for-byte!)*
- **`MerchantBondData` (Exact 68-Byte Fixed Layout — Little Endian):**
  - `[0..1]` `version`: `u8` (`1`)
  - `[1..33]` `merchant_lock_hash`: `[u8; 32]`
  - `[33..41]` `principal_usd_cents`: `u64`
  - `[41..43]` `coupon_bps`: `u16` (e.g., `1450` = 14.50% APR)
  - `[43..51]` `maturity_epoch`: `u64`
  - `[51..59]` `verified_90d_volume_cents`: `u64`
  - `[59..67]` `repaid_usd_cents`: `u64`
  - `[67..68]` `status`: `u8` (`0=Fundraising, 1=Active, 2=Repaid, 3=Defaulted`)

### The 12-Step "Follow the Money & Cells" End-to-End Trace

| Step | Action | Exact File & Function | Asset / State Movement |
|---|---|---|---|
| **1** | Importer initiates USD supplier payment in KES | `apps/web/.../ImporterCheckoutTab.tsx` -> `POST /api/trades` | Request `{ importerName, supplierName, items, kesOrUsdAmount, bankRail }` |
| **2** | AI creates customs/SAFE Commercial Invoice | `apps/api/src/services/ai-invoice.ts` -> `generateCommercialInvoice()` | Outputs HS `8517.13.00` JSON + PDF + `invoiceHash = blake2b_256(canonicalJson)` |
| **3** | Qadi creates KES M-Pesa Till / Bank quote | `apps/api/src/services/qadi.ts` -> `createOnrampQuote()` | Calls `POST https://sandboxapi.qadi.io/v1/onramps/quote` (`ke-mpesa-rail-04`) |
| **4** | Qadi confirms KES -> Base USDC settled | `apps/api/src/routes/trades.ts` -> `POST /api/trades/:id/qadi-webhook` | Signed `fiat_order.fulfilled` event; Base USDC lands in Qadi Treasury |
| **5** | HK Desk issues Fiber Hold Invoice | `apps/api/src/services/fiber-orchestrator.ts` -> `createSupplierHoldInvoice()` | Generates 32B `preimage` + `paymentHash = sha256(preimage)`, calls `hkDeskSdk.newInvoice({ currency: "Fibt", payment_hash, udt_type_script: RUSD })` |
| **6** | Merchant node locks RUSD in Fiber TLC | `apps/api/src/services/fiber-orchestrator.ts` -> `lockHoldPayment()` | Calls `merchantSdk.sendPayment({ invoice })` -> routes via `hub` -> state = `Inflight` |
| **7** | China/HK USD Bank Payout executes | `apps/api/src/services/china-payout.ts` -> `ChinaPayoutAdapter.initiateUsdPayout()` | Dispatches HK CHATS / LianLian payout tagged with `invoiceHash`; receives CHATS MT103 proof |
| **8** | Preimage reveals & Fiber settles atomically | `apps/api/src/services/fiber-orchestrator.ts` -> `settleHoldInvoice()` | Calls `hkDeskSdk.settleInvoice({ payment_hash, payment_preimage })` -> `merchantSdk.getPayment` -> `Success` |
| **9** | CKB L1 Triple-Entry Receipt anchored | `apps/api/src/services/ckb-receipt.ts` -> `mintTripleEntryReceipt()` | Builds tx via `@ckb-ccc/shell`, mints 145B `TripleEntryReceiptCell` (`triple-entry-receipt-type`) -> returns `txHash` |
| **10** | Onchain Credit Score & Bond Issuance | `credit-engine.ts` -> `computeCreditScore()` + `bond-service.ts` -> `issueMerchantBond()` | Scans CKB receipts via `client.findCellsByType`, verifies `principal <= 35% * 90dVol`, mints `MerchantBondCell` + `BondShare` xUDT |
| **11** | Investor buys Diversified 25-Bond Pool | `apps/api/src/services/pool-allocator.ts` -> `allocateDiversifiedBasket()` | Splits investment across 25 bonds (`<= 5%` max/merchant) in **1 atomic CKB tx** of independent `BondShare` cells (zero pool UTXO contention!) |
| **12** | Retail M-Pesa Till sale streams coupon | `apps/api/src/services/repayment-streamer.ts` -> `streamSaleRepayment()` | Retail KES sale -> 10% RUSD split sent via `merchantSdk.sendPayment` over Fiber channel in <1s -> updates `repaid_usd_cents` & SSE X-Ray |

---

## Section 2: Phase 0 — Path A Missing Dev Tools Setup & Monorepo Scaffold

### Goal
Install all missing Path A Windows tools (`Rust`, `riscv64imac-unknown-none-elf`, `cargo-generate`, `Clang/LLVM 18+`, `yasm`, `make`, `@offckb/cli`, `fnn v0.10.1`), initialize the pnpm monorepo + `.env`, and create `docs/CODEBASE_XRAY.md`.

### Commands to Execute (Path A — Normal Windows PowerShell / Terminal)
> **Windows Sandbox Rules:** Run `pnpm install -g` and downloads with network access (`BypassSandbox: true` when using `run_command` in Antigravity IDE).

1. **Install Rust & RISC-V Target:**
   ```powershell
   winget install --id Rustlang.Rustup -e --accept-package-agreements --accept-source-agreements
   # Refresh PATH in current shell:
   $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
   rustup default stable
   rustup target add riscv64imac-unknown-none-elf
   cargo install cargo-generate
   ```
2. **Install Scoop + LLVM (Clang 18+), `yasm`, and `make`:**
   ```powershell
   if (-not (Get-Command scoop -ErrorAction SilentlyContinue)) {
     Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser -Force
     Invoke-RestMethod -Uri https://get.scoop.sh | Invoke-Expression
   }
   scoop install llvm yasm make
   ```
3. **Install OffCKB & Official CCC Skills:**
   ```powershell
   pnpm install -g @offckb/cli
   npx skills add ckb-devrel/ccc --all
   ```
4. **Install `fnn` & `fnn-cli` (`v0.10.1`) Natively on Windows (Primary Local Runner) + Pull Docker Backup:**
   ```powershell
   $env:INSTALL_REF="v0.10.1"
   $env:FNN_VERSION="0.10.1"
   $env:NETWORK="testnet"
   $env:INSTALL_DIR="$HOME\.fiber"
   irm https://raw.githubusercontent.com/nervosnetwork/fiber/v0.10.1/tools/install/install.ps1 | iex
   # Optional Docker backup image (note: Docker port binding uses 0.0.0.0, which triggers Biscuit auth if RPC is exposed externally):
   docker pull nervos/fiber:0.10.1
   ```
   *Note:* Confirm where `fnn.exe` and `fnn-cli.exe` landed under `$HOME\.fiber` (and add to session/user PATH or reference full path in `scripts/start-fiber-cluster.ps1`).
5. **Create Monorepo Config Files:**
   - `package.json`: `"type": "module"`, scripts for `dev`, `build`, `test`, `contracts:build`, `contracts:test`, `smoke`.
   - `pnpm-workspace.yaml`: `packages: ["apps/*", "packages/*", "scripts"]`.
   - `tsconfig.base.json`: `"target": "ES2022"`, `"module": "ESNext"`, `"moduleResolution": "bundler"`, `"strict": true`.
   - `.env.example`:
     ```env
     QADI_BASE_URL=https://sandboxapi.qadi.io
     QADI_API_KEY=sk_test_replace_with_yours
     CKB_RPC_URL=https://testnet.ckbapp.dev/
     FIBER_MERCHANT_RPC=http://127.0.0.1:8227
     FIBER_HUB_RPC=http://127.0.0.1:8229
     FIBER_HK_DESK_RPC=http://127.0.0.1:8231
     OPENAI_API_KEY=optional_for_live_llm_invoice_else_deterministic_structured_fallback
     API_PORT=4000
     NEXT_PUBLIC_API_URL=http://localhost:4000
     ```
   - Create `docs/CODEBASE_XRAY.md` and `docs/WORKING_VS_SIMULATED.md`.

### Phase 0 Verification & STOP Gate
Run and print output of:
```powershell
rustc --version
rustup target list --installed | Select-String "riscv64"
clang --version
make --version
offckb --version
& "$HOME\.fiber\fnn.exe" --version
```
**STOP HERE.** Present the Phase 0 Check-In Briefing and wait for user approval before Phase 1.

---

## Section 3: Phase 1 — Testnet Wallets, CKB/RUSD Funding & 3-Node Fiber RUSD Cluster

### Goal
Create 3 distinct CKB Testnet wallets (`merchant`, `hub`, `hk-desk`), configure 3 isolated `fnn v0.10.1` nodes with verified Testnet RUSD support, guide the user through the 2-minute CKB + RUSD faucet funding pause, open live multi-hop RUSD channels, and execute a real **1 RUSD Hold Invoice** smoke test.

### Exact Config Baseline (`nervosnetwork/fiber v0.10.1/config/testnet/config.yml`)
Every node's `config.yml` MUST use the verified `v0.10.1` Testnet scripts (`FundingLock`, `CommitmentLock`, `ckb_auth` `out_point`, `bootnode_addrs`, and `RUSD udt_whitelist`):
```yaml
fiber:
  listening_addr: "/ip4/127.0.0.1/tcp/<P2P_PORT>"
  announced_node_name: "<NODE_NAME>"
  bootnode_addrs:
    - "/ip4/54.179.226.154/tcp/8228/p2p/Qmes1EBD4yNo9Ywkfe6eRw9tG1nVNGLDmMud1xJMsoYFKy"
    - "/ip4/16.163.7.105/tcp/8228/p2p/QmdyQWjPtbK4NWWsvy8s69NGJaQULwgeQDT5ZpNDrTNaeV"
  announce_listening_addr: false
  chain: testnet
  scripts:
    - name: FundingLock
      script:
        code_hash: 0x6c67887fe201ee0c7853f1682c0b77c0e6214044c156c7558269390a8afa6d7c
        hash_type: type
        args: 0x
      cell_deps:
        - type_id:
            code_hash: 0x00000000000000000000000000000000000000000000000000545950455f4944
            hash_type: type
            args: 0x3cb7c0304fe53f75bb5727e2484d0beae4bd99d979813c6fc97c3cca569f10f6
        - cell_dep:
            out_point:
              tx_hash: 0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7
              index: 0x0
            dep_type: code
    - name: CommitmentLock
      script:
        code_hash: 0x740dee83f87c6f309824d8fd3fbdd3c8380ee6fc9acc90b1a748438afcdf81d8
        hash_type: type
        args: 0x
      cell_deps:
        - type_id:
            code_hash: 0x00000000000000000000000000000000000000000000000000545950455f4944
            hash_type: type
            args: 0xf7e458887495cf70dd30d1543cad47dc1dfe9d874177bf19291e4db478d5751b
        - cell_dep:
            out_point:
              tx_hash: 0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7
              index: 0x0
            dep_type: code
rpc:
  listening_addr: "127.0.0.1:<RPC_PORT>"
ckb:
  rpc_url: "https://testnet.ckbapp.dev/"
  udt_whitelist:
    - name: RUSD
      script:
        code_hash: 0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a
        hash_type: type
        args: 0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b
      cell_deps:
        - type_id:
            code_hash: 0x00000000000000000000000000000000000000000000000000545950455f4944
            hash_type: type
            args: 0x97d30b723c0b2c66e9cb8d4d0df4ab5d7222cbb00d4a9a2055ce2e5d7f0d8b0f
      auto_accept_amount: 1000000000 # 10 RUSD (8 decimals)
services:
  - fiber
  - rpc
  - ckb
```

### Files to Build in Phase 1
1. `packages/shared/src/constants.ts`: Canonical `RUSD_TESTNET_TYPE_SCRIPT`, `CKB_TESTNET_RPC`, `FIBER_RESERVES` (`CKB: 100 CKB`, `RUSD_UDT: 181 CKB`), `RUSD_DECIMALS = 8`.
2. `scripts/generate-testnet-wallets.ts`: Generates 3 keys, saves raw 64-hex keys (NO `0x`) into `fiber-nodes/{merchant,hub,hk-desk}/ckb/key`, adds `.gitignore` rules for `fiber-nodes/**/ckb/key` and `.env`, writes the 3 `config.yml` files (`8227/8228`, `8229/8230`, `8231/8232`), and prints the 3 `ckt1...` addresses.
3. `scripts/check-testnet-balances.ts`: Queries `ccc.ClientPublicTestnet` for live CKB and RUSD balances across all 3 addresses.
4. **Mid-Phase Human Funding Action (Tell User Clearly to Fund Before Running Channel Setup):**
   - **Step A — Testnet CKB (`https://faucet.nervos.org/`):** Paste each of the 3 printed `ckt1...` addresses directly into the input box and click **Claim** -> gives **10,000 CKB** each (covers `181 CKB` RUSD channel reserves + CKB Cell capacity + tx fees).
   - **Step B — Testnet RUSD (`https://testnet0815.stablepp.xyz/faucet`):** Note that Stable++ requires connecting a wallet (`JoyID Passkey`, `MetaMask`, `OKX`, `UniSat`, or `UTXO Global`) — connect **MetaMask** or **JoyID Passkey**, claim `RUSD` on `/faucet` (backup: swap Testnet CKB -> RUSD on `https://testnet.utxoswap.xyz/` or mint with CKB collateral on `https://testnet0815.stablepp.xyz/stablecoin`), and send **>= 50 RUSD** to `merchant`, **>= 50 RUSD** to `hub`, and **>= 20 RUSD** to `hk-desk` (or let `scripts/distribute-rusd.ts` distribute from a single funded wallet key).
5. `scripts/start-fiber-cluster.ps1`: Starts all 3 `fnn.exe` processes (`FIBER_SECRET_KEY_PASSWORD`) in background jobs or windows and polls `get_node_info` until ready.
6. `scripts/setup-fiber-channels.ts`: Connects `merchant <-> hub` and `hub <-> hk-desk`, opens `30 RUSD` (`3000000000` raw) channels (and optional bidirectional liquidity by sending `5 RUSD` from `merchant` to `hub` and `hub` to `hk-desk`), verifies `ChannelReady`, and runs a **`1 RUSD` Hold Invoice smoke test** (`newInvoice` with `payment_hash` -> `sendPayment` -> `Inflight` -> `settleInvoice` -> `Success`).

### Phase 1 Verification & STOP Gate
Show `check-testnet-balances.ts` output, `listChannels` showing `ChannelReady` RUSD channels, and the `1 RUSD` Hold Invoice transition (`Inflight` -> `Success`). Update `docs/CODEBASE_XRAY.md`. **STOP and await user approval.**

---

## Section 4: Phase 2 — CKB Rust Smart Contracts & Security Test Suite (`contracts/`)

### Goal
Build, exploit-test, and deploy our 2 UTXO-native CKB Rust scripts to CKB Testnet using **Type ID**.

### Implementation Specs
1. Scaffold workspace:
   ```powershell
   cargo generate gh:nervosnetwork/ckb-script-templates workspace --name contracts
   cd contracts
   make generate CRATE=triple-entry-receipt-type
   make generate CRATE=merchant-bond-type
   ```
2. **`contracts/contracts/triple-entry-receipt-type/src/main.rs`:**
   - Uses `ckb_std::default_alloc!(16384, 1258306, 64);` and explicit `#[repr(i8)] enum Error` codes.
   - Enforces **append-only creation**: `GroupInput` count MUST equal `0` (cannot overwrite or delete settled trade receipts).
   - Validates every `GroupOutput`: exact `145` bytes, `version == 1`, `usd_cents > 0`, non-zero `merchant_lock_hash`, `supplier_id_hash`, `invoice_hash`, `payment_hash`.
   - Reads orchestrator attestation from `WitnessArgs.output_type` using **`.raw_data()`** (NEVER `.as_slice()`, Pitfall #03) and fails closed on `LengthNotEnough` (Pitfall #23).
   - Verifies attestation signature (secp256k1 / blake2b bound to the transaction's output receipt digests + spent first input `OutPoint` to prevent replay — Pitfall #21) and explicitly checks `if !verified { return Err(...); }` (Pitfall #18).
3. **`contracts/contracts/merchant-bond-type/src/main.rs`:**
   - On **bond issuance** (`GroupInput == 0, GroupOutput == 1`): inspects `Source::CellDep` and authenticates receipt cells ONLY by verifying `load_cell_type_hash(i, Source::CellDep) == Some(TRIPLE_ENTRY_RECEIPT_TYPE_HASH)` (Pitfall #22 — NEVER trust data shape alone!).
   - Sums `usd_cents` from matching `merchant_lock_hash` receipt cells (checking for overflow) and enforces `principal_usd_cents * 100 <= verified_90d_volume_cents * 35` (max 35% cap).
   - On **repayment update** (`GroupInput == 1, GroupOutput == 1`): enforces immutable `merchant_lock_hash`, `principal_usd_cents`, `coupon_bps`, `maturity_epoch`, monotonic `repaid_usd_cents >= old_repaid`, and pins **`output_capacity >= input_capacity`** (Pitfall #07).
   - On **maturity/default claim**: validates `since` metric/relative flags cleanly and rejects `0/0` epoch fractions (Pitfalls #09, #17, #20).
4. **Mandatory `ckb-testtool` Security Suite (`contracts/tests/src/`):**
   Write both **Honest Control Tests (must pass)** AND **Exploit Tests (must fail with exact named error code)** covering:
   - Pitfall #01 (double-counting single receipt/payment across 2 outputs)
   - Pitfall #02 (hostile Type Script attached to payment output)
   - Pitfall #03 (truncated / `.as_slice()` length-prefix mismatch)
   - Pitfall #07 (capacity theft on bond update)
   - Pitfall #17 / #20 (`0/0` epoch `since` & wrong-input relative `since`)
   - Pitfall #18 (`Ok(false)` verifier bypass check)
   - Pitfall #22 (forged 145-byte cell without authentic `triple-entry-receipt-type` Type Hash)
5. **Compile & Deploy with Type ID:**
   - Run `make build` and `make test` inside `contracts/`. Check binary sizes (`< 500 KB`, ideally `< 100 KB`).
   - Deploy both binaries to CKB Public Testnet via `offckb deploy --network testnet --type-id` (or CCC Type ID deploy script) and write `packages/shared/src/deployed-scripts.json` with exact `codeHash`, `hashType: "type"`, `args`, `typeId`, `cellDepOutPoint`.

### Phase 2 Verification & STOP Gate
Print raw `make test` output (showing all honest tests passing + all exploit tests rejecting with named error codes), binary sizes, and CKB Testnet Explorer links for both deployed Type ID scripts. Update `docs/CODEBASE_XRAY.md`. **STOP and await user approval.**

---

## Section 5: Phase 3 — Backend Orchestrator (`apps/api`) — Qadi + AI Invoice + Fiber Hold + China Payout + CKB Anchoring

### Goal
Build the complete payment, compliance invoicing, Hold Invoice escrow, China payout adapter, and CKB L1 Triple-Entry Receipt pipeline.

### Modules to Implement
1. `packages/shared/src/codec.ts`: Exact 145B & 68B serializers/deserializers matching Rust `contracts/` byte-for-byte.
2. `apps/api/src/store/trace-log.ts`: In-memory + JSON-persisted event bus emitting typed `XRayEvent`s (`QADI_QUOTE`, `AI_INVOICE_HASHED`, `FIBER_HOLD_CREATED`, `FIBER_PAYMENT_INFLIGHT`, `CHINA_PAYOUT_SETTLED`, `FIBER_PREIMAGE_REVEALED`, `CKB_RECEIPT_ANCHORED`, `BOND_ISSUED`, `BASKET_ALLOCATED`, `COUPON_STREAMED`) over SSE `GET /api/xray/stream`.
3. `apps/api/src/services/qadi.ts`:
   - Calls `https://sandboxapi.qadi.io` with `x-api-key: process.env.QADI_API_KEY`.
   - `ensureTreasuryWallet()`: `POST /v1/wallets` (`chains: ["evm", "solana"]`).
   - `createKenyaQuote(amountKes, rail)`: `POST /v1/onramps/quote` supporting `ke-mpesa-rail-04` (`mpesa-till`) and `ke-bank-rail-01` (`EQBLKENA`). Includes graceful transparent fallback if Sandbox rail returns unavailable in test mode (tagged `SANDBOX_FALLBACK` in X-Ray!).
   - Webhook handler `handleQadiWebhook()` + explicit `simulateSandboxPaymentWebhook()` endpoint for deterministic live demos.
4. `apps/api/src/services/ai-invoice.ts`:
   - Generates structured Commercial Invoice + Packing List (HS Code `8517.13.00`, FOB Shenzhen/HK, supplier corporate HK/Mainland beneficiary, buyer entity). Uses OpenAI/LLM if `OPENAI_API_KEY` is set, else a deterministic rule-based structured extractor (never blocks demo!).
   - Computes `invoiceHash = blake2b256(canonicalInvoiceJson)` via CCC/blake2b.
5. `apps/api/src/services/fiber-orchestrator.ts`:
   - Uses `@ckb-ccc/fiber` (`FiberSDK`) for all 3 nodes (`merchantSdk`, `hubSdk`, `hkDeskSdk`).
   - **Treasury Liquidity Bridge:** Upon Qadi confirmation, confirms `merchant` RUSD channel liquidity (auto-rebalances from `hub` if needed) -> creates Hold Invoice on `hkDeskSdk` with `payment_hash` -> calls `merchantSdk.sendPayment` (`Inflight`) -> holds until China payout settles -> calls `hkDeskSdk.settleInvoice({ payment_hash, payment_preimage })` -> polls `merchantSdk.getPayment` until `Success`. Also implements `cancelExpiredHold()` showing atomic refund!
6. `apps/api/src/services/china-payout.ts`:
   - Exports `ChinaPayoutAdapter` interface, production `LianLianBvnkAdapter` specification (HK CHATS / LianLian Global + BVNK API contract), and `SandboxChinaBankSimulator` (validates `invoiceHash`, generates mock HK CHATS MT103 proof `bankProofHash`, triggers Step 8 preimage reveal).
7. `apps/api/src/services/ckb-receipt.ts`:
   - Follows strict `@ckb-ccc/shell` order: `Transaction.from` -> `addCellDeps` (deployed `triple-entry-receipt-type`) -> `completeInputsByCapacity` -> `completeFeeBy` -> `sendTransaction` -> `waitTransaction(txHash, 1)`. Returns `txHash` and `https://explorer.nervos.org/aggron/transaction/<txHash>`.

### Phase 3 Verification & STOP Gate
Run an integration test script executing ONE full trade end-to-end (`KES -> Qadi Sandbox -> AI Invoice -> Fiber Hold Invoice Inflight -> Sandbox HK CHATS Settlement -> Preimage Revealed -> Live CKB Testnet TripleEntryReceiptCell`) and print the live Fiber payment hash + live CKB Testnet `txHash`. Update `docs/CODEBASE_XRAY.md` & `docs/WORKING_VS_SIMULATED.md`. **STOP and await user approval.**

---

## Section 6: Phase 4 — Credit Engine, Merchant Bonds, 25-Business Pool & Pay-As-You-Sell Fiber Streaming

### Goal
Turn onchain `TripleEntryReceiptCell`s into credit scores, mint `MerchantBondCell` + `BondShare xUDT`, enable **0-contention Atomic 25-Merchant Basket Allocation**, and stream **Pay-As-You-Sell Fiber RUSD micro-coupons**.

### Modules to Implement
1. `apps/api/src/services/credit-engine.ts`:
   - Queries real onchain `TripleEntryReceiptCell`s via `client.findCellsByType(receiptTypeScript)`.
   - Computes `Score = 0.35*V90 + 0.25*R_repay + 0.20*C_freq + 0.20*D_supp`, assigns Tier `A/B/C/D`, Max Bond Cap (up to `35%` of 90d verified volume), and APR (`10.5%–22%`).
2. `apps/api/src/services/bond-service.ts`:
   - Mints real `MerchantBondCell` (attaching authentic `TripleEntryReceiptCell`s as `cell_deps`!) + `BondShare` `xUDT` (`ccc.KnownScript.XUdt`) on CKB Testnet.
3. `apps/api/src/services/pool-allocator.ts`:
   - Combines live testnet merchants with `SeededCohortService` (25 realistic Nairobi CBD / Luthuli Ave / Mombasa electronics importers with varying credit tiers & HS-coded import histories).
   - Computes Senior/Junior tranche yields and Herfindahl–Hirschman Index (HHI) diversification score, enforcing **<= 5% max single-merchant weight**.
   - **Atomic Multi-Merchant Basket Allocator:** Builds a single CKB transaction assigning independent `BondShare` `xUDT` cells across the live testnet bonds directly to the investor's Lock Script (zero shared pool UTXO contention!).
4. `apps/api/src/services/repayment-streamer.ts`:
   - Simulates/receives a retail customer M-Pesa Till payment (`ke-mpesa-rail-04`, e.g., iPhone sale for KES 155,000 / ~\$1,200), computes 10% automated repayment split (`\$120` or scaled testnet `1.20 RUSD`), executes instant **`merchantSdk.sendPayment`** over Fiber RUSD channel to Bondholder/Hub node, and emits live `COUPON_STREAMED` X-Ray events!

### Phase 4 Verification & STOP Gate
Run `scripts/e2e-smoke.ts` showing: Credit Score computed from live CKB receipts -> `MerchantBondCell` minted -> 25-Merchant Basket allocated atomically -> Pay-As-You-Sell Fiber RUSD micro-coupon settled in `< 2s`. Update `docs/CODEBASE_XRAY.md` & `docs/WORKING_VS_SIMULATED.md`. **STOP and await user approval.**

---

## Section 7: Phase 5 — Consumer-Grade Next.js Frontend (`apps/web`) + Live Protocol X-Ray Drawer

### Goal
Build a polished, judge-ready, jargon-free Next.js App Router UI powered by `@ckb-ccc/connector-react` with an interactive **"Live Protocol X-Ray"** drawer so both SMEs love the UX and technical judges can inspect every Fiber Hold Invoice & CKB Cell proof in one click.

### Modules & UX Rules
1. `apps/web/src/app/providers.tsx`: `"use client"` wrapper around `<ccc.Provider name="SilkRail Trade & Credit" icon="/icon.png">` + `tsconfig.json` `"moduleResolution": "bundler"`.
2. **3 Clean, Jargon-Free Role Tabs:**
   - **Tab 1 — Importer Pay & Customs Ledger (`ImporterCheckoutTab.tsx`):**
     - Enter supplier order -> instant KES M-Pesa Till / Equity Bank quote -> generated HS-coded Commercial Invoice preview & PDF download -> live 4-stage visual stepper (`KES Collected` -> `RUSD Escrow Locked on Fiber` -> `HK CHATS Bank Paid` -> `Onchain Receipt Verified`) -> Ledger table with clickable CKB Testnet Explorer links.
   - **Tab 2 — Merchant Credit & Working-Capital Bonds (`MerchantCreditBondTab.tsx`):**
     - Displays transparent credit score breakdown derived from live CKB `TripleEntryReceiptCell`s -> 1-click **"Issue Working-Capital Bond"** -> **"Simulate Retail iPhone M-Pesa Sale"** button that triggers an instant Pay-As-You-Sell Fiber RUSD micro-coupon repayment!
   - **Tab 3 — Investor Bond & 25-Business Pool Marketplace (`InvestorPoolMarketTab.tsx`):**
     - Browse individual merchant bonds vs. curated **25-Importer Diversified Basket Pool** (Senior 11.2% / Balanced 14.5% / Junior 19.8% tranches, <= 5% single-merchant cap badge, live HHI risk gauge) -> 1-click **"Allocate to 25-Merchant Basket"** -> live Fiber micro-coupon cashflow feed.
3. **`ProtocolXRayDrawer.tsx` (Your Secret Judge Weapon):**
   - Slide-over drawer showing real-time SSE events from `/api/xray/stream`: raw Qadi payload, `invoiceHash`, Fiber `paymentHash` / `Inflight` -> `Preimage Revealed` -> `Success`, CKB `txHash` links, `BondShare` xUDT cell IDs, and explicit `LIVE TESTNET` vs. `SANDBOX SIMULATED` badges.

### Phase 5 Verification & Final Readiness Report
1. Run `pnpm build` across all workspaces (`packages/shared`, `apps/api`, `apps/web`) with zero TypeScript errors.
2. Start `fnn` cluster + `apps/api` + `apps/web` and verify full E2E browser flow (`Importer Pay -> Receipt -> Bond -> Basket -> Micro-Coupon -> X-Ray Drawer`).
3. Present final updated `docs/CODEBASE_XRAY.md` and `docs/WORKING_VS_SIMULATED.md` and confirm full hackathon readiness!
