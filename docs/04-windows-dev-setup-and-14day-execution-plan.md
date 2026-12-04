# Windows Dev Environment Setup & 14-Day Winning Execution Plan

> **Target Timeline:** 4-Day Working MVP (**Dec 4 – Dec 7, 2026**) + 10 Days Testing, Real Merchant Validation, Polish & Submission (**Dec 8 – Dec 18, 2026**)
> **Hard Deadline:** **Friday, Dec 18, 2026 at 23:59 UTC** (Submit >= 12 hours early!)

---

## 1. Local Machine Audit (Verified Status)

| Tool | Detected Status | Notes |
|---|---|---|
| **Git** | **Installed** (`2.52.0.windows.1`) | Also provides Git Bash (`bash`, `sed`, `coreutils`) |
| **Node.js / npm** | **Installed** (`v24.13.0`) | Exceeds Node 20+ requirement for `@offckb/cli` & `@ckb-ccc/*` |
| **pnpm** | **Installed** (`10.28.0`) | Ready for monorepo & Next.js + Express backend |
| **Docker Desktop** | **Installed** (`docker.exe`) | Ready for `nervos/fiber:0.10.1` multi-node cluster & reproducible builds |
| **Python / yt-dlp** | **Installed** (`Python 3.14`) | Ready for helper scripts |
| **Rust / `cargo` / `rustup`** | **Missing** | Needed for `ckb-script-templates` & `riscv64imac-unknown-none-elf` |
| **Clang 18+ / `yasm` / `make`** | **Missing** | Needed by `ckb-script-templates` CKB-VM compilation |
| **`@offckb/cli` / `ckb-cli` / `fnn` / `ckb-debugger`** | **Missing** | Core CKB & Fiber CLI/node binaries |
| **WSL2** | **Verify manually** | Check `wsl --list --verbose` from an elevated/normal Windows Terminal |

---

## 2. Dev Environment Setup (Choose Path A or Path B)

### Path A: Fastest Setup — Native Windows + Docker Fiber Nodes (~20 mins)
`nervosnetwork/fiber:0.10.1` Docker images + native Windows `ckb-script-templates` (which supports Windows + Scoop LLVM directly) get you running in under 20 minutes without waiting on full WSL distro setup.

1. **Install Rust + RISC-V Target + `cargo-generate` (PowerShell):**
   ```powershell
   # Download and run rustup-init from https://rustup.rs/ (choose default MSVC toolchain)
   # Then open a NEW PowerShell window and run:
   rustup target add riscv64imac-unknown-none-elf
   cargo install cargo-generate
   ```
2. **Install Clang 18+, `yasm`, and `make` via Scoop (PowerShell):**
   ```powershell
   # If Scoop isn't installed: Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser; Invoke-RestMethod -Uri https://get.scoop.sh | Invoke-Expression
   scoop install llvm yasm make
   ```
3. **Install OffCKB & CKB AI Skills (Normal Windows Terminal):**
   ```powershell
   pnpm install -g @offckb/cli
   npx skills add ckb-devrel/ccc --all
   ```
4. **Install `fnn` + `fnn-cli` (`v0.10.1`) — Native Windows OR Docker:**
   - *Option 1 (Native Windows PowerShell):*
     ```powershell
     $env:INSTALL_REF="v0.10.1"
     $env:FNN_VERSION="0.10.1"
     $env:NETWORK="testnet"
     $env:INSTALL_DIR="$HOME\.fiber"
     irm https://raw.githubusercontent.com/nervosnetwork/fiber/v0.10.1/tools/install/install.ps1 | iex
     ```
   - *Option 2 (Docker — great for running 2–3 isolated nodes simultaneously: Merchant, Hub, HK-Desk):*
     ```powershell
     docker pull nervos/fiber:0.10.1
     ```

### Path B: Cleanest Linux Experience — WSL2 Ubuntu (Recommended if `make` / LLVM coverage matters)
Run in **Administrator PowerShell** if you don't already have Ubuntu configured:
```powershell
wsl --install -d Ubuntu
```
Inside **Ubuntu (WSL2)**:
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y build-essential git make sed bash coreutils curl wget jq

# Clang 18
wget https://apt.llvm.org/llvm.sh && chmod +x llvm.sh && sudo ./llvm.sh 18 && rm llvm.sh

# Rust + RISC-V target + cargo-generate
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
rustup target add riscv64imac-unknown-none-elf
cargo install cargo-generate

# Node 22/24 + pnpm + OffCKB
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
npm install -g pnpm @offckb/cli

# Fiber v0.10.1 Testnet Node
curl -sSfL https://raw.githubusercontent.com/nervosnetwork/fiber/v0.10.1/tools/install/install.sh | INSTALL_REF=v0.10.1 FNN_VERSION=0.10.1 bash
```

---

## 3. Day 0 Pre-Flight Checklist (Do Before Writing App Code)

Complete these 6 steps tonight / Day 1 morning:
1. **Register on CKBoost Quest 1** (insert Telegram handle + Email) so your eligibility and \$20 AI tooling allowance are tracked:
   `https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450`
2. **Join Build on CKB Telegram:** `https://t.me/+FpFa74ubID4xNzg0`
3. **Create Qadi Sandbox Account (`< 10 mins`):** `https://sandbox.qadi.io` -> generate `sk_test_...` key and test `POST https://sandboxapi.qadi.io/v1/wallets` (`chains: ["evm", "solana"]`).
4. **Claim Testnet Funds (2–3 Testnet Accounts: Merchant, Hub, HK-Desk):**
   - Testnet CKB (>= **1,000 CKB** per node): `https://faucet.nervos.org/`
   - Testnet RUSD (>= **100 RUSD** per node): `https://testnet0815.stablepp.xyz/faucet`
5. **Verify Toolchain Smoke Test:**
   ```bash
   rustc --version
   rustup target list --installed | grep riscv64
   clang --version
   offckb --version
   ```
6. **Send Your First Real Testnet Fiber Payment (`1 RUSD` Hold Invoice):**
   Start Node A (`:8227`) and Node B (`:8229`), connect peers, open a `30 RUSD` channel (reserving `181 CKB` per side), create a Hold Invoice on Node B (`--currency Fibt`), pay from Node A, and settle with preimage on Node B!

---

## 4. The 4-Day MVP Build Sprint (Dec 4 – Dec 7, 2026)

### Day 1 (Fri, Dec 4): Fiber Cluster & Rust CKB Smart Contracts
- **Morning:** Boot 3 local/Docker `fnn v0.10.1` Testnet nodes (`Merchant`, `PlatformHub`, `HkSettlementDesk`). Fund each with >= 1,000 CKB + >= 50 RUSD. Open RUSD channels (`Merchant <-> PlatformHub <-> HkSettlementDesk`) and verify `ChannelReady` + multi-hop routing!
- **Afternoon:** Scaffold `contracts/` via `cargo generate gh:nervosnetwork/ckb-script-templates workspace --name ckb-contracts`.
- **Implement 2 Focused Rust Type Scripts:**
  1. `triple-entry-receipt-type`: Enforces append-only 137-byte receipt creation, positive `usd_cents`, non-zero `invoice_hash` & `payment_hash`, and verified attestation signature (guarded against Pitfalls #03, #18, #19, #21, #22, #23).
  2. `merchant-bond-type`: Verifies `cell_deps` contain authentic `triple-entry-receipt-type` cells (matching `code_hash` + `hash_type`!), checks `principal <= 35% * verified_90d_volume`, tracks `repaid_usd_cents`, and enforces maturity `since` safely (Pitfalls #09, #17, #20).
- **Evening:** Write positive + **negative exploit unit tests** in `ckb-testtool` (per `LusoCryptoLabs`), compile, and deploy both scripts to CKB Testnet (or OffCKB devnet first, then Public Testnet) using **Type ID**.

### Day 2 (Sat, Dec 5): Backend Orchestrator (`Qadi` + AI Invoice + Fiber Hold + CKB Receipt)
- Initialize ESM TypeScript backend (`"type": "module"`, `@ckb-ccc/shell`, `@ckb-ccc/fiber`).
- **Module 1 (`QadiClient`):** Integrate Qadi Sandbox (`POST /v1/wallets`, Kenya `ke-mpesa-rail-04` / `ke-bank-rail-01` quote + execute + signed webhook listener + local Sandbox Trigger button for demos).
- **Module 2 (`AiInvoiceService`):** Generate strict HS-coded Commercial Invoice JSON + downloadable PDF (HS `8517.13.00`, buyer/seller entities, HK CHATS beneficiary, Incoterms) + deterministic `blake2b-256` `invoiceHash`.
- **Module 3 (`FiberOrchestrator`):** Create Hold Invoice on `HkSettlementDesk`, execute `sendPayment` from `Merchant` -> `HkSettlementDesk` (`Inflight`), call `ChinaPayoutAdapter` (`SandboxChinaBankSimulator` + `LianLianBvnkAdapter` spec), and on simulated HK CHATS MT103 settlement, call `settleInvoice(preimage)`.
- **Module 4 (`CkbReceiptAnchoring`):** Immediately mint the `TripleEntryReceiptCell` on CKB Testnet via `@ckb-ccc/shell` and return the live CKB Explorer URL!

### Day 3 (Sun, Dec 6): Credit Engine, Merchant Bonds & Diversified 25+ Bond Pool
- **Receipt Indexer & Credit Scoring Engine:** Query live `TripleEntryReceiptCell`s via `client.findCellsByType(...)` + combine with Fiber repayment telemetry to compute Credit Score (0–100), Tier (A/B/C), Max Bond Cap, and Suggested APR.
- **Bond Issuance & `BondShare xUDT`:** Mint `MerchantBondCell` + fractional `BondShare` xUDT tokens (`1 BondShare = $1`).
- **Diversified Bond Pool Marketplace (25+ Businesses):**
  - Seed 25 realistic Kenyan electronics importer cohorts alongside your **2–3 live end-to-end testnet merchants**.
  - Build **Atomic Multi-Merchant Basket Allocator**: investor picks a target allocation (e.g., \$500 across Balanced Nairobi Electronics Pool — max 5% single-merchant cap), signs 1 transaction receiving fractional `BondShare` xUDT exposure across the basket (zero UTXO shared-pool contention!).
- **Pay-As-You-Sell Fiber Repayment Loop:** Triggering a local retail M-Pesa sale (`ke-mpesa-rail-04` Till webhook) automatically sweeps 10% over Fiber RUSD channels directly to bondholder repayment balances and updates the UI stream in real time!

### Day 4 (Mon, Dec 7): Frontend DApp (`@ckb-ccc/connector-react`) & Full E2E Test
- Build a clean, consumer-grade Next.js App Router frontend (`"use client"` CCC provider, `"moduleResolution": "bundler"`).
- **Hide crypto jargon!** Label buttons *"Pay Supplier in USD"*, *"Download Customs Invoice"*, *"View Audited Receipt"*, *"Fund Import Bond Basket"*, while putting CKB Explorer / Fiber Channel Inspector links in a clean *"Verify Onchain Proof"* drawer.
- **3 Crisp Tabs:**
  1. **Supplier Checkout & Triple-Entry Ledger** (KES M-Pesa -> AI Invoice -> Live Fiber Hold Invoice Status -> HK CHATS Confirmation -> CKB Receipt Proof).
  2. **Merchant Credit & Bond Studio** (Live credit score breakdown from CKB receipts -> 1-click issue working-capital bond -> live Pay-As-You-Sell Till sweep simulator).
  3. **Investor Bond & Pool Marketplace** (Individual merchant bonds + **25-Business Risk-Adjusted Pool** with Senior/Junior tranche yield, HHI diversification chart, and live Fiber micro-coupon ticker).
- **End-of-Day Milestone:** Complete E2E dry run from KES quote -> Fiber Hold Invoice -> CKB Receipt -> Bond Issue -> Basket Allocation -> Micro-Repayment!

---

## 5. Days 5–14: Hardening, Real Market Validation & Winning Submission (Dec 8 – Dec 18)

| Days | Dates | High-Leverage Winning Focus |
|---|---|---|
| **Days 5–7** | **Dec 8 – Dec 10** | **Security, Edge Cases & Hosting:**<br>• Run all 20 checks in `BEFORE-MAINNET.md` + `ckb-debugger` cycle profiling.<br>• Test failure modes: expired Fiber Hold Invoice auto-refund, failed China payout rollback, channel liquidity rebalancing alerts.<br>• Deploy hosted web UI (Vercel) + backend/Fiber testnet nodes on a VPS (enable **Biscuit Auth** if binding RPC to `0.0.0.0`!).<br>• *(Optional Bonus)* Spin up a separate `v0.11.0-rc1` Hosted LSP proof-of-concept video clip showing mobile non-custodial offline payment buffering. |
| **Days 8–10** | **Dec 11 – Dec 13** | **Markus Liman Secret Weapon — Real Customer Validation:**<br>• Talk to **3–5 real Kenyan electronics/iPhone importers** (e.g., Nairobi CBD / Luthuli Ave / Moi Ave) and 1–2 Shenzhen/HK trade agents.<br>• Capture exact real numbers (current SWIFT/hawala/M-Pesa-to-USDT fees, settlement wait times, invoice freeze headaches) + **signed waitlist/pilot LOIs**!<br>• Refine UX copy based on what confused real merchants ("Grandma Test"). |
| **Days 11–12** | **Dec 14 – Dec 15** | **Documentation & Killer 4-Minute Video Demo:**<br>• Write a crystal-clear submission package covering all **8 mandatory deliverables**.<br>• Include the explicit **Working vs. Simulated Disclosure Table**.<br>• Record a crisp 3–5 min demo video showing: (1) 30-sec problem hook + real merchant validation metrics, (2) live KES -> AI Invoice -> Fiber Hold Invoice (`Inflight` -> `Success` preimage reveal), (3) live CKB Testnet Explorer `TripleEntryReceiptCell`, (4) Bond issuance + 25-merchant Basket allocation + live Pay-As-You-Sell Fiber RUSD micro-coupon stream! |
| **Days 13–14** | **Dec 16 – Dec 18** | **Final Bug Bash & Early Submission:**<br>• Verify hosted UI works cleanly for judges without running local nodes (and video clearly shows full multi-node Fiber CLI/dashboard state).<br>• Invite judges' GitHub handles to your private repo (Rule 4).<br>• Submit on **CKBoost** + claim **\$20 AI tooling allowance** at least **12 hours BEFORE Friday, Dec 18, 23:59 UTC**! |
