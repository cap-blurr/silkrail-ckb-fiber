# SilkRail — Hackathon Project Outline & Target Customer Brief

> **Hackathon:** *Show Me the Use Case: Fiber Network Product Hackathon* (Nervos CKB & Fiber Network)
> **Prize Pool:** \$20,000 USD (**\$6,500 1st Place** + **\$1,000 Best Team** + Post-Hackathon VC Advisory with **BRI Ventures** & **MDI Ventures**)
> **Submission Deadline:** **Friday, December 18, 2026 at 23:59 UTC** *(Hard deadline — aim to submit at least 12 hours early)*
> **Project Name:** **SilkRail** (`silkrail-ckb-fiber`)

---

## 1. The One-Sentence Pitch ("Grandma Test")

> **For African electronics importers paying Chinese suppliers, SilkRail turns local M-Pesa and bank collections into instant Hong Kong/China USD supplier settlements with AI-verified commercial invoices—and converts that onchain payment history into fractional, cash-flow-backed working-capital bonds.**

In plain English: we are solving **two painful problems inside one unified product**:
1. **Cross-Border Settlement & Compliance:** Let local electronics importers pay Chinese suppliers in minutes instead of 3–5 days, without losing 3–7% to FX spreads or triggering Chinese bank freezes.
2. **Working-Capital Financing:** Turn those immutable onchain trade receipts into verifiable credit scores so importers can issue short-term onchain bonds—and let small and large investors earn risk-adjusted yield through **diversified 20–50 business bond pools** repaid automatically as merchants sell inventory.

---

## 2. Exact Target Customer Base (All 3 Sides of Our Network)

This hackathon is explicitly a **product hackathon** judged heavily on *real-world problem fit, UX, and market viability* (and advised by Southeast Asian fintech VCs BRI Ventures and MDI Ventures). Rather than building for "everyone," we target a razor-sharp, high-pain beachhead corridor with three clearly defined user groups:

### Side 1: Primary Beachhead Customers — Local Smartphone & Electronics Importers (Merchants)
- **Exact Geography & Wedge (Initial SOM):** Independent wholesale & retail iPhone, smartphone, and consumer-electronics importers in **Nairobi & Mombasa, Kenya** (specifically hubs like **Luthuli Ave, Moi Ave, Jamia Mall, and Mombasa wholesale markets**), expanding next into **Lagos/Abuja, Nigeria** (e.g., **Ikeja Computer Village**) and wider East Africa (Uganda, Tanzania, Somalia).
- **Business Profile:** Active SMEs importing **\$25,000–\$250,000/month** in high-turnover devices from Shenzhen, Guangzhou, and Hong Kong, operating on tight **10%–15% resale margins** where FX fees and restocking speed make or break profitability.
- **Their 4 Daily Pain Points:**
  1. **Slow & Expensive Bank Wires:** Traditional SWIFT transfers take **2–5 business days**, suffer CBK/FX liquidity bottlenecks, and bleed **3%–7%** in hidden FX spreads and correspondent fees.
  2. **Frozen Supplier Bank Accounts:** Many importers resort to informal OTC/USDT brokers or third-party Alipay/WeChat accounts—which routinely trigger Mainland Chinese police anti-fraud freezes (**冻卡**), halting inventory shipments.
  3. **Zero Bankable Credit History:** Even profitable shops doing \$100k+/month keep fragmented records across M-Pesa Tills, cash books, and WhatsApp proforma chats. Local banks reject them, forcing them into **25%–40%+ APR** informal/shylock working-capital loans.
  4. **Manual Customs & Invoice Errors:** Mismatched commercial invoices and packing lists delay clearing and cause overseas bank compliance rejections.

### Side 2: Counterparty Payees — Chinese Electronics & Smartphone Exporters (Suppliers)
- **Exact Profile:** Shenzhen (**Huaqiangbei**) and Guangzhou wholesale electronics suppliers exporting to African merchants.
- **How They Actually Receive USD:** Direct raw crypto settlement into Mainland Chinese corporate bank accounts is legally blocked under PBOC/SAFE rules. In reality, serious Shenzhen exporters receive USD through **Hong Kong corporate bank accounts (HK CHATS)** or **XTransfer / LianLian Global / PingPong virtual USD collection accounts**.
- **Why They Love SilkRail:**
  - Clean, **same-day USD bank settlement** into their HK/XTransfer corporate account—zero informal personal-account freeze risk.
  - Every payment arrives paired with an **AI-generated, HS-coded Commercial Invoice (`8517.13.00`)** and an immutable onchain receipt—giving their Hong Kong/Mainland bank the exact commercial invoice-matching proof required by compliance teams.
  - Zero counterparty payment risk before shipping because funds are atomically locked in a **Fiber Hold Invoice** until payout clears.

### Side 3: Capital Providers — Small & Large Bond Investors
- **Exact Profile:**
  - **Small Retail & Diaspora Investors (\$50 – \$5,000):** Want accessible, transparent USD yield backed by real-world African commerce instead of opaque DeFi farms.
  - **Larger Private Credit & Fintech Investors (\$10,000 – \$250,000+):** Want short-duration (30–90 day) SME trade-finance exposure with audited cash flows and programmatic downside diversification.
- **Why They Love SilkRail:**
  - **Verifiable Credit Underwriting:** Bond limits and interest rates (**10.5%–22% APR**) are derived transparently from immutable onchain trade receipts—not self-reported PDFs.
  - **Risk-Reduced 20–50 Business Bond Pools:** Investors can allocate into a curated basket of 20–50 importers with a **<= 5% maximum single-merchant weight** and Senior/Balanced/Junior risk tiers.
  - **Real-Time Repayment Visibility:** Instead of waiting 60 days to find out if a merchant defaulted, investors watch automated **Pay-As-You-Sell micro-coupons** stream over Fiber as phones sell locally.

### Market Sizing Snapshot (For Pitch & CKBoost Submission)

| Market Layer | Scope |
|---|---|
| **TAM (Total Addressable Market)** | Africa–China bilateral merchandise trade (**\$280B+/year**) & the broader emerging-market SME trade-finance credit gap. |
| **SAM (Serviceable Addressable Market)** | East & West Africa (Kenya, Nigeria, Uganda, Tanzania, Somalia) SME electronics, smartphone, and consumer-goods importers sourcing from Guangdong/Hong Kong. |
| **SOM (Serviceable Obtainable Market — 2–3 Years)** | High-frequency Nairobi, Mombasa, and Lagos mobile/electronics wholesalers processing **\$25k–\$250k/month** each via mobile money, local bank rails, and Hong Kong/Shenzhen supplier settlements. |

---

## 3. Exactly What We Are Building (End-to-End Architecture)

```mermaid
flowchart LR
    M["Kenyan Importer / Retail Shop (KES M-Pesa Till / Bank)"] -->|"1. KES Collection"| Q["Qadi API (ke-mpesa-rail-04 / ke-bank-rail-01)"]
    Q -->|"2. Base USDC + Signed Webhook"| B["Settlement Orchestrator (Treasury Liquidity Bridge)"]
    AI["AI Commercial Invoice Engine"] -->|"3. HS 8517.13 Invoice + blake2b Hash"| B
    B -->|"4. Route Testnet RUSD"| FM["Merchant Fiber Node (fnn v0.10.1)"]
    FM -->|"5. Fiber Hold Invoice (TLC Inflight)"| FD["HK / China Settlement Desk Fiber Node"]
    FD -->|"6. Compliant USD Payout (HK CHATS / LianLian / XTransfer)"| CN["Chinese Supplier USD Bank Account"]
    CN -->|"7. CHATS / MT103 Proof"| FD
    FD -->|"8. Reveal Preimage -> Atomic Settlement"| FM
    B -->|"9. Anchor 145B Proof"| CKB["CKB L1 TripleEntryReceipt Cell"]
    CKB -->|"10. Verified 90d Volume & Credit Score"| BOND["MerchantBond Cell + BondShare xUDT"]
    INV["Small & Large Investors"] -->|"11. 1 Atomic Multi-Merchant Basket Tx"| POOL["Diversified 20-50 Bond Pool (No UTXO Contention)"]
    M -->|"12. Retail iPhone M-Pesa Sales (10% Split)"| FM
    FM -->|"13. Sub-Second Fiber RUSD Micro-Coupons"| INV
```

### Module 1: Local Fiat Collection & Compliant China USD Payout
- **Kenya Fiat On-Ramp (`Qadi API`):** We already have a **Qadi Sandbox API key**. Qadi natively supports Kenya **`ke-mpesa-rail-04`** (M-Pesa, Lipa na M-Pesa Tills, Paybills) and **`ke-bank-rail-01`** (Equity Bank `EQBLKENA`), settling **USDC on Base** with built-in OFAC/blacklist AML screening.
- **Explicit Qadi -> Fiber Bridge:** Because Qadi settles on EVM/Solana/Tron (not CKB), our **Dual-Sided Treasury Liquidity Orchestrator** listens for Qadi's signed `fiat_order.fulfilled` webhook and immediately clears 1:1 **Testnet RUSD** liquidity across our live Fiber Hub (`fnn v0.10.1`), rebalancing Base USDC <-> CKB/RUSD in bulk off-band.
- **Card & Nigeria Expansion Architecture (`FiatOnrampAdapter`):** Global crypto card widgets (like CoinGate/Simplex) get blocked by Kenyan and Nigerian banks under **MCC 6051** (crypto/quasi-cash). Our pluggable `FiatOnrampAdapter` is built to pair **Qadi** (Kenya M-Pesa/Bank) with **HoneyCoin** or **Paystack/Flutterwave** (domestic KES/NGN Visa/Mastercard acquiring under legitimate Electronics Retail **MCC 5732** with ~95% approval rates) and **Yellow Card** (Nigeria NGN NIP bank transfers + 20 African markets).
- **Compliant China Supplier Payout (`ChinaPayoutAdapter`):** Routes USD through **Hong Kong CHATS / LianLian Global + BVNK / XTransfer Virtual USD Accounts** (never raw crypto to Mainland personal accounts), with every wire strictly matched to our AI Commercial Invoice hash.

### Module 2: AI Commercial Invoicing & CKB Triple-Entry Accounting
- **AI Commercial Invoice Generator:** Takes a supplier quote/order (e.g., `25x iPhone 16 Pro Max 256GB, FOB Shenzhen`), generates a compliance-ready Commercial Invoice + Packing List (HS Code `8517.13.00`, buyer/seller entity info, HK USD beneficiary details), and computes a deterministic **`invoice_hash = blake2b_256(canonical_json)`**.
- **Triple-Entry Accounting on CKB L1:** Traditional accounting has two private ledgers (Buyer's and Seller's) that can be edited or disputed. When a Fiber Hold Invoice settles, SilkRail mints an append-only, **145-byte `TripleEntryReceiptCell`** on Nervos CKB L1 containing `{ version, merchant_lock_hash, supplier_id_hash, invoice_hash, payment_hash, usd_cents, settled_at }`. This shared cryptographic 3rd ledger entry cannot be forged or altered—and becomes the verified oracle for credit pricing.

### Module 3: Onchain Credit Scoring, Merchant Bonds & 20–50 Business Bond Pools
- **Transparent Credit Scoring Engine:** Indexes live CKB `TripleEntryReceiptCell`s to calculate an importer's **Credit Score (0–100)** from 4 verifiable inputs: trailing 90-day import volume (35%), historical on-time Fiber repayment ratio (25%), shipment frequency (20%), and supplier diversity (20%).

| Credit Tier | Score Range | Max Bond Limit (% of 90d Verified Volume) | Target APR | Pool Eligibility |
|---|---|---|---|---|
| **Tier A (Prime)** | 80 – 100 | Up to **35%** | **10.5% – 13.0%** | Senior & Balanced Pools |
| **Tier B (Established)** | 60 – 79 | Up to **25%** | **13.5% – 17.5%** | Balanced Pool |
| **Tier C (Growth)** | 40 – 59 | Up to **15%** | **18.0% – 22.0%** | High-Yield / Junior Tranche |
| **Tier D (Unverified)** | < 40 | **0%** | Ineligible | Requires >= 3 settled receipts |

- **UTXO-Native Bonds & Contention-Free Pools:** On CKB's Cell Model (UTXO), building one Solidity-style global mutable `BondPool` cell causes severe block contention (only 1 investor tx succeeds per block). Instead:
  1. Each merchant bond is an independent **`MerchantBondCell`** whose Rust Type Script inspects authentic `TripleEntryReceiptCell`s in `cell_deps` on-chain to verify the merchant isn't borrowing above their verified volume cap.
  2. Fractional ownership is represented by standard CKB **`BondShare` xUDT tokens** held directly in investors' wallets.
  3. **Diversified 20–50 Business Pools** use an **Atomic Multi-Merchant Basket Allocator**: an investor's deposit is allocated across 25+ bonds (capped at **<= 5% per merchant**) inside a single atomic CKB transaction delivering independent `BondShare` cells—**zero shared-pool UTXO contention!**

### Module 4: "Pay-As-You-Sell" Fiber Micro-Repayment Streaming
- Whenever a funded merchant sells a single iPhone locally in Nairobi through their **M-Pesa Till**, a configured **10% automated repayment slice** instantly streams in **RUSD over Fiber Network payment channels** directly to bondholders/pool repayment balances in under a second—making Fiber indispensable not just for trade escrow, but for continuous micro-repayments that L1 gas fees could never support.

---

## 4. Why Nervos CKB & Fiber Network Are Essential Here

Judges score **Relevance to Fiber Network and CKB** as a core criterion. SilkRail is built natively around capabilities that only CKB + Fiber deliver together:
1. **Fiber Hold Invoices = Non-Custodial Trade Escrow:** Importer funds stay locked in-flight (`Inflight` TLC) across our 3-node Fiber cluster (`Merchant <-> Hub <-> HK Desk`) and **only settle when the HK/China USD bank proof releases the preimage**. If the bank wire fails, funds refund automatically.
2. **Fiber Multi-Asset Channels = Sub-Second "Pay-As-You-Sell" Micro-Coupons:** Streams real-time **Testnet RUSD** (`xUDT` stablecoin, 8 decimals; replacing `USDI` which is sunsetting) on every retail phone sale with negligible fees.
3. **CKB Cell Model = Tamper-Proof Receipts & Zero-Contention Bonds:** Every receipt and bond is an independently verifiable UTXO Cell (`1 CKB = 1 byte` state capacity) governed by Rust RISC-V Type Scripts deployed with upgradeable **`Type ID`**.
4. **Hardened Against Real CKB Script Pitfalls:** Our Rust scripts are tested in `ckb-testtool` against the official **24 CKB Script Bug Classes** (`LusoCryptoLabs/ckb-script-pitfalls`)—including verifying receipt cells strictly by **Type Script Hash** (never data shape), using `.raw_data()` instead of `.as_slice()`, pinning capacities, checking `Ok(false)` verifier booleans, and validating `since` epoch fractions.

---

## 5. User Experience (3 Clean Tabs + Built-In Judge X-Ray)

Per the hackathon startup workshop (*Markus Liman, BRI Ventures*), SMEs should never see raw shannons, lock hashes, or crypto jargon. The frontend presents a crisp, fintech-grade experience across **3 tabs**:
1. **Importer Pay & Customs Ledger:** Enter supplier order -> get KES M-Pesa/Bank quote -> download AI HS-coded Commercial Invoice -> track live 4-step settlement (`KES Paid` -> `RUSD Escrow Locked` -> `HK Bank Paid` -> `CKB Receipt Verified`) -> view immutable triple-entry ledger.
2. **Merchant Credit & Bond Studio:** View live credit score calculated from CKB receipts -> 1-click **"Issue Working-Capital Bond"** -> **"Simulate Retail iPhone M-Pesa Sale"** trigger that streams live RUSD micro-coupons over Fiber.
3. **Investor Bond & 25-Business Pool Marketplace:** Inspect individual merchant bonds or invest in a curated **25-Importer Diversified Basket Pool** (Senior/Balanced/Junior tranches, <= 5% single-merchant cap, diversification score) and watch live Fiber micro-coupon cashflows arrive.
- **Plus a Toggleable "Live Protocol X-Ray" Drawer:** For technical judges (and our demo video), clicking *"Inspect Onchain Proof"* opens a live real-time stream showing exact Qadi webhooks, AI `invoiceHash`, Fiber Hold Invoice `payment_hash` -> `Preimage Revealed` -> `Success`, clickable **CKB Testnet Explorer** links, and clear `LIVE TESTNET` vs. `SANDBOX SIMULATED` badges.

---

## 6. Transparent Hackathon Scope: Live vs. Simulated

The hackathon rules explicitly require functional demos and clear disclosure of what is live vs. simulated:

| Component | Hackathon Status | How It Runs |
|---|---|---|
| **Kenya KES On-Ramp (M-Pesa / Equity Bank)** | **Live Sandbox API** | Qadi Sandbox (`sandboxapi.qadi.io`) quotes, wallets, webhooks + deterministic demo trigger |
| **AI Commercial Invoice & `blake2b` Hashing** | **100% Live** | Structured HS `8517.13.00` invoice JSON + PDF + cryptographic hash bound to Fiber & CKB |
| **Fiber Hold Invoice Escrow & Micro-Coupons** | **100% Live Testnet** | 3 local/hosted **`fnn v0.10.1`** nodes (`Merchant`, `Hub`, `HK Desk`) running real **Testnet RUSD** channels |
| **Triple-Entry Receipt & Merchant Bond Scripts** | **100% Live Testnet** | Custom Rust RISC-V Type Scripts compiled via `ckb-script-templates`, exploit-tested in `ckb-testtool`, deployed with **Type ID** on CKB Public Testnet |
| **HK/China USD Bank Wire Clearing** | **Pluggable Adapter + Simulator** | Production `LianLianBvnkAdapter` spec + `SandboxChinaBankSimulator` emitting mock HK CHATS MT103 proof to trigger real Fiber preimage settlement *(pending real HK PSP KYB)* |
| **25-Merchant Diversified Bond Pool Depth** | **Hybrid (Live + Seeded)** | 2–3 live end-to-end testnet merchants combined with 25 realistic seeded Nairobi importer profiles to demonstrate full 20–50 business pool diversification |

---

## 7. Tech Stack, Suggested Teammate Split & 12-Day Plan (Dec 6 – Dec 18)

### Core Tech Stack
- **Onchain Scripts:** Rust (`no_std` RISC-V) via `ckb-script-templates` + `ckb-std` + `ckb-testtool` (CKB Public Testnet `https://testnet.ckbapp.dev/`)
- **Payment Channels:** 3-node **`fnn v0.10.1`** cluster running **Testnet RUSD** (`@ckb-ccc/fiber`)
- **Backend Orchestrator:** Node.js 24 + TypeScript (ESM) + Express + `@ckb-ccc/shell` + Qadi Sandbox API + AI Invoice service
- **Frontend Web App:** Next.js App Router + React + Tailwind + `@ckb-ccc/connector-react` (JoyID / MetaMask / wallet connection)

### Suggested 2-Person Role Split *(Adjust to our strengths!)*
- **Track A — Protocol, Fiber & Backend Settlement:**
  - 3-node `fnn v0.10.1` Testnet RUSD cluster & Hold Invoice / micro-repayment orchestrator
  - Rust CKB Type Scripts (`triple-entry-receipt-type`, `merchant-bond-type`) + `ckb-testtool` security exploit tests + Testnet Type ID deployment
  - Express API (`Qadi`, `AI Invoice`, `ChinaPayoutAdapter`, CKB receipt/bond minting, Credit Engine & Atomic Basket Allocator)
- **Track B — Frontend UX, Market Validation, Pitch & Demo:**
  - Consumer-grade Next.js frontend (3 tabs + **Live Protocol X-Ray** SSE drawer + charts for 25-merchant pool risk/yield & live Fiber coupon feed)
  - Hosting & deployment polish (Vercel frontend + live backend/Fiber demo setup)
  - **Customer Validation & Submission Package:** Interview 3–5 real Nairobi electronics/iPhone importers (real FX/wire numbers + waitlist/pilot interest!), TAM/SAM/SOM & GTM deck, crisp 3–5 minute video demo, and all 8 CKBoost submission deliverables (remember: **\$1,000 Best Team** prize!).

### 12-Day Execution Roadmap (Dec 6 – Dec 18, 2026)

| Dates | Milestone | Key Deliverable |
|---|---|---|
| **Dec 6 – Dec 7** | **Core Chain & Fiber Live** | 3-node `fnn v0.10.1` Testnet RUSD channels + `1 RUSD` Hold Invoice live; both Rust CKB Type Scripts built, exploit-tested, and deployed on Testnet via Type ID. |
| **Dec 8 – Dec 9** | **Full Backend E2E Working** | Qadi Sandbox -> AI Invoice -> Fiber Hold Invoice -> HK Bank Simulator -> CKB `TripleEntryReceiptCell` -> Credit Score -> `MerchantBondCell` -> 25-Merchant Basket -> Pay-As-You-Sell Fiber Micro-Coupon streaming all passing E2E! |
| **Dec 10 – Dec 11** | **Full-Stack UI Integrated** | All 3 Next.js tabs + Live Protocol X-Ray drawer wired to backend & CKB Testnet Explorer; clean UX with zero crypto jargon. |
| **Dec 12 – Dec 14** | **Hardening, Hosting & Real Merchant Validation** | Security audit (`BEFORE-MAINNET.md` checklist), edge-case testing (Hold Invoice refund on failed payout), deploy hosted UI + live backend, and conduct **3–5 real Nairobi importer interviews** for concrete validation proof. |
| **Dec 15 – Dec 16** | **Docs, Pitch & Video Demo** | Finalize README, Technical Breakdown, Working-vs-Simulated matrix, Market Research/GTM deck, and record a sharp **3–5 minute demo video** showing live Fiber RUSD Hold Invoices, CKB Explorer receipts, and micro-repayments. |
| **Dec 17 – Dec 18** | **Final QA & Early CKBoost Submission** | Grant judges private repo access, claim **\$20 AI tooling allowance**, and submit all 8 deliverables on CKBoost **before Friday, Dec 18 at 12:00 UTC** (12-hour safety buffer ahead of the **23:59 UTC** cutoff!). |
