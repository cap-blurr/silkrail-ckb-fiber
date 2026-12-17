# SilkRail — Live End-to-End Platform Testing Guide

This guide walks through starting the full SilkRail stack (**3-node Fiber Network `v0.10.1` cluster + Express API + 4-surface Next.js web app**) and testing every user journey end-to-end against **live Nervos CKB Public Testnet contracts** and **live Fiber `sUSD` payment channels**.

---

## 1. Platform Surfaces Overview

SilkRail separates its three user groups into dedicated workspaces behind one bilingual landing gateway:

| Route | Portal / Surface | Primary Audience & Capabilities |
| :--- | :--- | :--- |
| `/` | **Landing Gateway** (`EN \| 中文`) | Africa–China overview, live Testnet status strip, braided silk role selector linking to Signup / Sign In for each portal. |
| `/merchant` | **Merchant Dashboard** | Core business metrics + counter-ready **Kenya M-Pesa (`+254`)** checkout prompt (`KES -> Fiber sUSD` + auto loan repayment split). |
| `/merchant/transactions` | **Merchant Ledger** | Searchable history of M-Pesa counter sales, China supplier wires (with SAFE invoice download & CKB Explorer links), and loan sweeps. |
| `/merchant/loans` | **Working-Capital Loans** | Live 5-factor on-chain sales credit score, **68B Type-ID `MerchantBondCell`** issuance, Kenya M-Pesa repayment sweeps, and **CKB L1 `verify_update()` sync**. |
| `/merchant/pay-supplier` | **Pay Chinese Factory** | GLM-5.3-Flash AI proforma auto-fill, KES M-Pesa quote + SAFE `1039`/`0110` invoice, optional earmarked loan funding, **Lock Escrow Only** handoff, instant E2E settle, and 0-gas bank-rejection refund test. |
| `/exporter` | **Exporter Desk** (`EN \| 简体中文`) | Real-time incoming African buyer payments, **100% Locked Escrow** queue (**Confirm Dispatch & Release USD** or **Cancel**), and interrupted-receipt resume. |
| `/exporter/compliance` | **SAFE `1039 / 0110` Docs** | 5-point three-way match matrix (fail-closed), `blake2b-256` `invoiceHash`, and 1-click Commercial Invoice HTML download. |
| `/exporter/payouts` | **USD Bank Payout Ledger** | Hong Kong CHATS / XTransfer / Mainland SWIFT `OUR` payout audit trail with trusted-oracle bank attestation disclosure. |
| `/investor` | **Portfolio & Bond Pools** | Prominent **CKB CCC Wallet Connect** (JoyID, MetaMask, UniSat, OKX, UTXO Global), `SENIOR / BALANCED / JUNIOR` tranches, 1-tx atomic basket allocation (`<= 5.0%` max single-merchant cap). |
| `/investor/bonds` | **Individual Merchant Bonds** | Filterable 34-bond registry (`Live Testnet` vs `Seeded Cohort`) with direct single-bond funding (`BondShare` xUDT mint -> unlocks merchant earmarked supplier credit). |
| `/investor/yield` | **Yield & Waterfall Ledger** | Real-time accrual stream (`Principal Returned` + `82% Investor Interest` + `18% Protocol Share`) and 4-stream Protocol Treasury breakdown. |
| **On-Chain Proof** *(top bar)* | **Protocol X-Ray Drawer** | Live 3-node Fiber channel balances, deployed **145B Receipt Type ID** & **68B Bond Type ID** explorer links, and raw SSE proof payloads. |

---

## 2. Prerequisites & One-Time Setup

### Required Tools
- **Node.js `>= 20.0.0`** and **`pnpm >= 10.0.0`**
- **Docker Desktop** (Windows/macOS) or **Docker Engine + Compose v2** (Linux)

### Step A — Install Dependencies & Configure `.env`
```bash
git pull origin main
pnpm install
cp .env.example .env
```

> **Optional live external API keys in `.env`:**
> - `GLM_API_KEY` (Z.ai GLM-5.3-Flash live multimodal proforma extraction — falls back cleanly to deterministic bilingual extraction if blank)
> - `AIRWALLEX_CLIENT_ID` & `AIRWALLEX_API_KEY` (Airwallex HK Developer Sandbox — falls back cleanly to transparent HK/CN Bank Simulator if blank)
> - `FIBER_SECRET_KEY_PASSWORD` (default `silkrail-dev-testnet`)

### Step B — Place the Funded Testnet Keys (Gitignored)
Copy the 3 encrypted testnet node key files from your teammate into:
- `fiber-nodes/merchant/ckb/key`
- `fiber-nodes/hub/ckb/key`
- `fiber-nodes/hk-desk/ckb/key`

*(Keeping the same 3 key files preserves the already-funded testnet CKB/sUSD balances, deployed Type ID scripts, and existing receipts. See [`docs/DOCKER_SETUP.md`](./DOCKER_SETUP.md) if you ever need to bootstrap brand-new wallets instead.)*

### Step C — Boot the 3-Node Fiber `v0.10.1` Cluster
```bash
pnpm fiber:up
pnpm fiber:logs
```
Wait until all three nodes report ready (`[merchant] READY`, `[hub] READY`, `[hk-desk] READY`), then press `Ctrl+C` to detach from logs.

If this is the **first boot** on a fresh machine (or if channels are not open yet), initialize the `merchant <-> hub <-> hk-desk` `sUSD` channels once:
```bash
pnpm fiber:channels
```

### Step D — Start the API (`:4000`) & Web App (`:3000`)
```bash
pnpm dev
```
- **API Orchestrator:** `http://localhost:4000`
- **Next.js Web App:** `http://localhost:3000`

### Step E — Preflight Health Check
Run in a second terminal:
```bash
curl -s http://localhost:4000/api/health
```
Confirm:
- `"ok": true`
- `"deployedScriptsActive": true`
- All 3 Fiber nodes (`merchant`, `hub`, `hk-desk`) report `"online": true` with ready `sUSD` channels.

---

## 3. Automated Baseline Checks (Pre-UI Verification)

Run these before starting manual browser testing to verify compilation, state-machine safety, and financial invariants:

```bash
# 1. Full monorepo typecheck & Next.js production build
pnpm build

# 2. Unit & regression test suite (13 API tests + Web tsc)
pnpm test

# 3. Deterministic CKB codecs (145B/68B), Waterfall cent conservation & SAFE 1039/0110 gate
npx tsx scripts/verify-invariants.ts
```

Optional CLI smoke run (exercises API endpoints headlessly):
```bash
pnpm smoke
```

---

## 4. Live End-to-End Browser Test Walkthrough

> **Best way to test cross-portal real-time streaming:** Open **3 browser tabs side-by-side** once `pnpm dev` is running:
> - **Tab 1 (Merchant):** `http://localhost:3000/merchant`
> - **Tab 2 (Exporter):** `http://localhost:3000/exporter`
> - **Tab 3 (Investor):** `http://localhost:3000/investor`
>
> Because `SilkRailContext` subscribes to `/api/xray/stream` (SSE), actions taken in one portal automatically refresh the other open tabs within ~350ms.

---

### Test 1 — Landing Page, Bilingual Toggle & Role Onboarding (`/`)
1. Open `http://localhost:3000`.
2. Verify the top bar shows `EN | 中文`, pause/play animation toggle, **On-Chain Proof (`3/3`)**, and **Get started**.
3. Toggle **`中文`** and back to **`EN`** — confirm all hero copy, metrics, 3 braided-silk role sections, corridors strip, and footer translate cleanly.
4. Click **Sign up as Merchant** (`/merchant?mode=signup`):
   - Register a new merchant account (e.g., `test-shop@nairobi.ke`, password `>= 6` chars) → confirm it enters `/merchant` displaying your company name in the top bar.
   - Click the sign-out icon in the top right → try signing up with the same email again → confirm a clean duplicate-email error (`409`).
   - Try signing in with the wrong password → confirm rejection (`401`).
   - Sign out and click **Enter Live Demo Workspace** (or sign into your created account) across `/merchant`, `/exporter`, and `/investor`.

---

### Test 2 — Loop 1: Kenya M-Pesa Counter Checkout & Auto-Repayment (`/merchant`)
1. On `/merchant`, verify the 4 core metrics load (**Verified 90d Trade Volume**, **Available Loan Limit**, **Earmarked Factory Credit**, **Net Delivered Fiber sUSD**).
2. In **Prompt Customer via M-Pesa**:
   - Keep or edit the customer phone (`+254...`), amount (`KES 155,000`, min `KES 1,000`), and SKU description.
   - Click **Send M-Pesa Prompt · KES 155,000**.
3. **Verify:**
   - **Latest Counter Receipt** updates with live sub-second Fiber latency (`ms Fiber`), `Net to Merchant`, `Auto Loan Repayment` (if an active loan exists), M-Pesa/Fonbnk ref, and Fiber `paymentHash`.
   - Click **New buyer #** if testing multiple consecutive counter checkouts (reusing the exact same phone number 3× in a row intentionally triggers the anti-wash-sale buyer-entropy covenant guard).
4. Navigate to `/merchant/transactions` → confirm the checkout appears under **M-Pesa Sales**, and test the search bar.

---

### Test 3 — Loop 2A: Cross-Portal Escrow Handoff (Merchant Lock → Exporter Dispatch & Clean USD Release)
This verifies the core Africa → China closed-loop escrow flow across two portals.

1. **In Tab 1 (`/merchant/pay-supplier`):**
   - Click **HK CHATS Sample** (or **SWIFT OUR Sample**) → confirm AI extraction fills Supplier, Goods, Quantity, USD Total, HS Code (`8517.13.00` or solar inverter), SAFE export code (`1039` or `0110`), and Bank Rail.
   - Click **Create KES M-Pesa Quote & SAFE Invoice** → confirm the quote appears on the right with KES → USD breakdown and downloadable SAFE invoice.
   - Click **Lock Escrow Only (Hand off to Exporter Portal)**.
   - **Verify:** Step 1 (`KES M-Pesa Collected`) and Step 2 (`Fiber Hold Escrow Locked`) turn green, and the banner directs you to `/exporter`.
2. **In Tab 2 (`/exporter`):**
   - **Verify:** Without manual refresh, the order streams into the **Action Required — Confirm Dispatch & Claim USD** queue and **Locked Escrow (Ready to Ship)** KPI increases.
   - Toggle **`中文`** in the header → verify full `简体中文` exporter workflow (header, KPIs, action queue, table statuses).
   - Visit `/exporter/compliance` → verify the 5-point SAFE `1039 / 0110` compliance matrix (all green checkmarks), full 32-byte `blake2b-256` `invoiceHash`, and click **Download Invoice** (`下载商业发票`) → open the downloaded `.html` Commercial Invoice to verify formatting.
   - Return to `/exporter` and click **Confirm Dispatch & Release USD** (`确认发货并释放美元汇款`).
   - **Verify:**
     - Order moves from Locked Escrow → **Settled (CKB Anchored)** (`美元已结清`).
     - Click **CKB Proof** (`链上回执`) to verify the live **145B `TripleEntryReceiptCell`** transaction on **CKB Testnet Explorer (`testnet.explorer.nervos.org`)**.
   - Visit `/exporter/payouts` → verify the bank reference (`HK_CHATS` or `CN_SWIFT_OUR`), `SETTLED` (`已到账`) status, and CKB Receipt link.

---

### Test 4 — Loop 2B: Bank Rejection & Escrow Cancel (0-Gas Atomic Refund)
1. **In Tab 1 (`/merchant/pay-supplier`):**
   - Create a fresh supplier quote (**Create KES M-Pesa Quote & SAFE Invoice**).
   - Click **Test Bank Rejection → 0-Gas Atomic Refund**.
   - **Verify:** Trade locks the Fiber Hold, simulates a China bank payout rejection, automatically cancels the Hold Invoice on `hk-desk`, transitions to **`CANCELLED_REFUNDED`**, and spends **0 CKB gas**.
2. *(Optional)* Lock another quote with **Lock Escrow Only**, then click **Cancel** (`取消退回`) either on `/merchant/pay-supplier` or `/exporter` → verify `CANCELLED_REFUNDED`.

---

### Test 5 — Loop 4 & 3A: Credit Score → Working-Capital Loan (68B Cell) → Direct Bond Funding
1. **In Tab 1 (`/merchant/loans`):**
   - Inspect the live 5-factor credit score (`Turnover Velocity`, `90d Volume`, `Sweep Consistency`, `Restock Cadence`, `Supplier Diversity`), `Median DIO`, `Gross Margin`, `Buyer Entropy`, and `Covenant Guard`.
   - Under **Submit Loan Request**, enter a USD principal within your `Max` scored limit (e.g., `$2,500`) and click **Issue Working-Capital Loan**.
   - **Verify:** A live **68B Type-ID `MerchantBondCell`** + distinct Merchant `BondShare` xUDT mints on CKB Testnet. Click **Mint Tx** to confirm on CKB Explorer.
2. **In Tab 3 (`/investor/bonds`):**
   - *(Optional)* Click **Connect Wallet** in the top bar and connect a CKB Testnet wallet (JoyID Passkey, MetaMask, UniSat, OKX, or UTXO Global) so minted `BondShare` xUDTs route straight to your address (otherwise they route to the demo Testnet vault).
   - Click the **Live Testnet** filter pill → locate the newly issued bond.
   - Set **Direct Ticket (USD)** (e.g., `500`) and click **Fund $500**.
   - **Verify:** Live `BondShare` xUDT mint tx succeeds on CKB Testnet, and the merchant's **Earmarked Factory Credit** increases by `$500`.
3. **In Tab 1 (`/merchant/pay-supplier`):**
   - Confirm the **Fund with Earmarked Restocking Loan Credit (Optional)** dropdown now lists your funded bond with `$500 earmarked`.
   - Create & settle a trade funded by that bond → confirm earmarked credit deducts automatically upon CKB receipt anchoring.

---

### Test 6 — Loop 3B: Diversified 30-Merchant Pool Allocation, Live L1 Sync & Yield Waterfall
1. **In Tab 3 (`/investor`):**
   - Select a tranche (**SENIOR 11.8%**, **BALANCED 14.8%**, or **JUNIOR 19.2%**).
   - Enter an investment amount (e.g., `$500`, min `$100`) and click **Allocate**.
   - **Verify:** Single atomic CKB Testnet transaction mints Pool `BondShare` xUDTs across `20–30+` merchants with **max `<= 5.0%` per merchant** and live **HHI** diversification score. Expand the slice breakdown and click **View Atomic CKB Tx**.
2. **In Tab 1 (`/merchant/loans`):**
   - With an active unpaid loan present, click **Record 10% M-Pesa Sweep** (or trigger a checkout on `/merchant`).
   - Once `Repaid > L1 synced`, click **Sync to CKB L1** on the loan card.
   - **Verify:** Spends the previous 68B `MerchantBondCell` and produces an updated 68B cell passing the deployed Rust `merchant-bond-type` `verify_update()` script on CKB Testnet!
3. **In Tab 3 (`/investor/yield`):**
   - Confirm the live repayment appears in **Live Retail Sale Repayment Stream** and updates **Investor Principal Returned**, **Investor Interest Accrued (82%)**, **Protocol Interest Share (18%)**, and **Total Protocol Treasury** (`FX + Orig + Pool`).

---

### Test 7 — Live On-Chain Proof Drawer Verification
1. Click **On-Chain Proof** in the top bar from any page.
2. **Verify:**
   - All 3 Fiber nodes show green online indicators with live `Out` / `In` `sUSD` channel balances.
   - **145B Receipt Type ID** and **68B Bond Type ID** links open the live deployed Rust scripts on CKB Testnet Explorer.
   - Events stream in real time with explicit **`LIVE TESTNET`** vs **`SANDBOX SIMULATED`** badges and expandable raw JSON payloads.
   - Pressing `Escape` or clicking the backdrop closes the drawer.

---

## 5. What Is Live Testnet vs. Sandbox / Simulated

| Component | Mode | Notes |
| :--- | :--- | :--- |
| **CKB L1 Contracts (`145B Receipt` & `68B Bond`)** | **LIVE TESTNET** | Deployed Type ID RISC-V Rust scripts verified on `testnet.explorer.nervos.org`. |
| **Fiber Network Multi-Hop Hold & Micro-Coupons** | **LIVE TESTNET** | Real 3-node `fnn v0.10.1` cluster (`merchant <-> hub <-> hk-desk`) transferring `sUSD` xUDTs (scaled `0.10–5.00 sUSD` so repeated demos never drain channel liquidity). |
| **Merchant `BondShare` & Pool `BondShare` xUDTs** | **LIVE TESTNET** | Distinct xUDT type scripts minted on CKB Testnet (strictly separate from `sUSD`). |
| **AI Proforma Extraction (`GLM-5.3-Flash`)** | **LIVE** *(with key)* / **FALLBACK** | Uses live Z.ai GLM-5.3-Flash when `GLM_API_KEY` is set; deterministic bilingual classifier otherwise. |
| **Kenya M-Pesa (Fonbnk) & HK/CN Bank Wire (Airwallex)** | **SANDBOX / SIMULATED** | Regulated fiat edges operate in sandbox/simulator mode (or Airwallex Developer Sandbox when credentials are provided); bank confirmation uses trusted-oracle attestation before Fiber preimage reveal. |
| **30-Importer Investor Cohort** | **SEEDED COHORT** | Explicitly badged `SEEDED COHORT` alongside `LIVE TESTNET` bonds to demonstrate `<= 5%` diversification caps and HHI math. |

---

## 6. Troubleshooting Quick Fixes

| Symptom | Cause & Fix |
| :--- | :--- |
| **`Backend API (http://localhost:4000) is offline` banner** | Ensure `pnpm dev` is running and port `4000` is free. |
| **Pay Supplier shows yellow liquidity warning (`merchant needs...` or `hub needs...`)** | Check `pnpm fiber:logs`; if channels aren't open yet run `pnpm fiber:channels`. If repeated demos pushed liquidity to one side of the channel, trigger a few Loop 1 checkouts (`/merchant`) to push `sUSD` back `hub -> merchant`, or rebalance channels. |
| **Covenant Guard shows `FROZEN` and Loan Limit is `$0`** | Same customer phone was used 3+ times on `/merchant` checkouts (triggering anti-wash-sale protection). Submit 2–3 M-Pesa checkouts using **New buyer #** to restore healthy buyer entropy, or reset local demo state (see below). |
| **Want a fresh local state reset** | Stop `pnpm dev`, back up or delete `apps/api/data/state.json` (on-chain CKB receipts remain indexed live from CKB Testnet!), and restart `pnpm dev`. |
| **Docker Fiber nodes fail to start** | Confirm all three key files exist under `fiber-nodes/{merchant,hub,hk-desk}/ckb/key` and `FIBER_SECRET_KEY_PASSWORD` in `.env` matches them. |

---

## 7. Clean Shutdown

When finished testing:
1. Press `Ctrl+C` in the terminal running `pnpm dev` (stops API + Next.js).
2. Stop the 3-node Fiber container cleanly:
   ```bash
   pnpm fiber:down
   ```
