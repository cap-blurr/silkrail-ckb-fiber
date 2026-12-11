# SilkRail Closed-Loop End-to-End Architecture, Credit & Yield Waterfall, and Hong Kong → Mainland China USD Settlement Blueprint

**Last Updated:** 2026-12-10  
**Hackathon:** Show Me the Use Case — Fiber Network Product Hackathon (Deadline: Dec 18, 2026 23:59 UTC)  
**Team:** Wambugu & Cecilia Mulandi

---

## 1. Executive System Overview: The Closed-Loop Commerce-to-Credit Flywheel

SilkRail connects **four load-bearing financial loops** into a single non-custodial operating system for African electronics importers (Nairobi Luthuli/Moi Ave, Mombasa, Lagos Computer Village), their Shenzhen/Guangzhou suppliers, and global working-capital investors:

```mermaid
flowchart TD
    subgraph Loop1["1. Merchant On-Ramp Checkout & 4-Step Fiber Ingress"]
        C["Retail / Wholesale Buyer"] -->|"KES M-Pesa STK Push (Fonbnk) or NGN NIP Bank Transfer (Qadi)"| EVM["EVM USDC Deposit Address (Base / Base Sepolia)"]
        EVM -->|"Step 3: ERC-20 Transfer Watcher + HMAC Webhook (2-5 blocks)"| REL["SilkRail Relayer & Fiber Hub (:8229)"]
        REL -->|"Step 1 & 2: 1:1 Backed CKB sUSD xUDT (Whitelisted in udt_cfg_infos)"| SPLIT{"Active Working-Capital Bond?"}
        SPLIT -->|"No Active Bond (100% Net)"| MCHAN["Merchant Fiber Channel (:8227) in sUSD"]
        SPLIT -->|"Yes: Auto-Deduct 10-15% Sweep (<250ms)"| MCHAN88["85-90% Net sUSD -> Merchant Fiber Channel (:8227)"]
        SPLIT -->|"10-15% Bond Repayment Slice"| WATERFALL["Bond Servicing Hub Waterfall (<250ms)"]
    end

    subgraph Loop3["3. Working-Capital Bond Market & Realtime Yield Waterfall"]
        WATERFALL -->|"Principal + 80-85% of Coupon Interest"| INV["Bond & 20-50 Merchant Pool Investors (Realtime USD Yield)"]
        WATERFALL -->|"Origination/Facilitation Fee + 15-20% Interest Share"| TREAS["SilkRail Protocol Revenue Treasury"]
        INV -->|"Fund Single Bond or 1-Tx Atomic 25+ Merchant Basket (<=5% cap)"| BOND["68B MerchantBondCell + BondShare xUDT on CKB L1"]
        BOND -->|"Earmarked Supplier Restocking Capital (sUSD)"| MCHAN
    end

    subgraph Loop2["2. GLM-5.3-Flash Customs Engine & HK -> Mainland China USD Payout"]
        SUP_DOC["Shenzhen Bilingual CN/EN Proforma (Image / PDF / Text)"] -->|"Multimodal Extraction + 8-Digit HS Tariff Check"| GLM["Z.ai GLM-5.3-Flash + Deterministic Gate"]
        GLM -->|"Canonical JSON -> blake2b-256 invoiceHash"| HOLD["Multi-Hop Fiber Hold Invoice (merchant -> hub -> hk-desk :8231)"]
        MCHAN -->|"Lock sUSD TLC (Inflight -> Received, preimage held)"| HOLD
        MCHAN88 --> HOLD
        HOLD -->|"HK Institutional Off-Ramp -> HK USD CHATS / SWIFT (OUR)"| HK["HK Licensed Settlement Desk (Airwallex / OSL / BVNK)"]
        HK -->|"Rail A: HK CHATS -> XTransfer / LianLian HK Virtual USD Account"| CN_BANK["Mainland China Exporter Corporate USD / SAFE-Cleared Account"]
        HK -->|"Rail B: SWIFT MT103 (OUR) + 1039/0110 Three-Way Match"| CN_BANK
        CN_BANK -->|"Bank Confirmation Matches invoiceHash -> settle_invoice(preimage)"| L1["145B TripleEntryReceiptCell on CKB Public Testnet"]
    end

    subgraph Loop4["4. Stock-to-Cash Velocity Credit Scoring Engine"]
        L1 -->|"Stock Purchased: Cost, Qty, HS Code, Timestamp"| SCORE["Deterministic 5-Factor Credit Engine (Score 0-100, <=35% V90 Cap)"]
        REL -->|"Stock Sold -> Cash: Verified Fiber Checkout Velocity & Margin"| SCORE
        SCORE -->|"Unlocks Tier A-C Terms (11.8%-18.5% APR)"| BOND
    end
```

---

## 2. Stage 1: Merchant On-Ramp Checkout & The 4-Step Fiat-to-Fiber `sUSD` Pipeline

Everything begins at the **Merchant POS / Checkout**. When a customer buys phones, laptops, or solar inverters from a Nairobi or Lagos importer (or when the merchant tops up wholesale float), the merchant prompts the buyer directly:
- **Kenya (KES):** Merchant enters the customer's Safaricom number and KES amount; **Fonbnk Merchant API v2 (`ke_safaricom`)** triggers an M-Pesa STK Push prompt on the buyer's phone and converts KES directly into **EVM USDC (Base / Base Sepolia)**.
- **Nigeria (NGN):** **Qadi API (`ng-bank-rail-01`)** generates a KYB/Chainalysis-screened NGN virtual bank account and converts NIP transfers into **Base USDC**.

Because legacy EVM-to-CKB wrapped bridges are retired (Force Bridge was sunset in May 2025 and exploited in June 2025) and Stable++'s Testnet `RUSD` faucet entered Recovery Mode (Error #26), SilkRail routes incoming EVM USDC onto the Fiber Network via our **4-Step Custom `sUSD` xUDT Relayer Pipeline**:

1. **Step 1 — Custom `sUSD` xUDT Treasury Reserve on CKB Testnet (Pudge):**
   - A dedicated Treasury Issuer account (`ckt1...`) issues and holds `sUSD` using CKB's audited pre-deployed `ccc.KnownScript.XUdt` (`args = <issuer_lock_hash>00000000`, total supply encoded as 16-byte little-endian `uint128` via `ccc.numLeToBytes(amount, 16)`).
   - Each `sUSD` cell is provisioned with native CKB storage capacity (`~142–150 CKB`). We standardize `sUSD` display precision and map incoming 6-decimal EVM USDC base units 1:1 in dollar value (`1 USDC = 1.00 sUSD`) while keeping official Testnet `RUSD` pre-configured for 1-line mainnet parity.
2. **Step 2 — `udt_cfg_infos` Whitelisting Across All `fnn v0.10.1` Nodes:**
   - Because Fiber identifies UDTs strictly by their 3-field CKB Type Script `(code_hash, hash_type, args)` rather than ticker strings, `sUSD` (and `RUSD`) is whitelisted under `udt_cfg_infos` across `merchant (:8227)`, `hub (:8229)`, and `hk-desk (:8231)` with verified `KnownScript.XUdt` `cell_deps` and `auto_accept_amount`, and all nodes peer via `connect_peer`.
3. **Step 3 — EVM USDC Ingress Listener & Fiber Target Binding:**
   - Our Node.js/TypeScript backend watches the relayer's EVM deposit address for `Transfer(address indexed from, address indexed to, uint256 value)` events (waiting 2–5 EVM block confirmations) alongside Fonbnk/Qadi signed webhooks, mapping the EVM `txHash` and SKU checkout metadata directly to the merchant's **Fiber Peer ID / `Fibt` Fiber Invoice**.
4. **Step 4 — Landing `sUSD` onto the Merchant's Fiber Channel (+ Automated Bond Deduction):**
   - **Path 4A (First-Time Merchant — JIT Funded Channel):** Relayer `hub` calls `open_channel` (`peer_id`, `funding_amount`, `funding_udt_type_script`) with the `181 CKB` UDT channel reserve (`~10–20s` CKB L1 confirmation).
   - **Path 4B (Returning Merchant — Sub-250ms Off-Chain Delivery & Auto-Split):** Merchant's `fnn` generates a `new_invoice` (`currency: "Fibt"`, `amount`, `udt_type_script`) and Relayer calls `send_payment`, settling off-chain in **219–236ms** with **zero L1 gas**. If the merchant has an active Working-Capital Bond, Step 4 automatically executes the **Bond Repayment Split** before crediting net proceeds (Section 4).

---

## 3. Stage 2: Flawless `GLM-5.3-Flash` Invoice & Customs Engine + Stock-to-Cash Velocity Credit Engine

### 3.1 Strict Boundary Between Probabilistic AI and Deterministic Hashing
1. **Multimodal Bilingual Intake (`Z.ai GLM-5.3-Flash`):** Parses messy Chinese/English Shenzhen (Huaqiangbei) WhatsApp/WeChat proforma images, PDFs, or text into strict JSON (line-item specs, unit counts, unit prices, FOB Shenzhen incoterms, supplier USD bank details).
2. **8-Digit HS Classification & 4-Point Customs Gate:** Maps items to 8-digit EAC CET (Kenya) / NCS (Nigeria) HS tariff codes (`8517.13.00` smartphones, `8471.30.00` laptops, `8504.40.99` solar inverters) and deterministically verifies:
   - `hsCodeValid` (exact `XXXX.XX.XX` tariff format)
   - `arithmeticBalanced` (`sum(qty * unitPriceUsdCents) === totalUsdCents` in integer cents)
   - `taxIdPresent` (KRA PIN / FIRS TIN)
   - `incotermsAndRailValid` (FOB/CIF + beneficiary SWIFT/rail consistency)
   - Clean fallback to `DETERMINISTIC_FALLBACK` whenever offline.
3. **Canonical `blake2b-256` Binding (`ccc.hashCkb`):** Recursive key-sorted JSON produces the 32-byte `invoiceHash` and `imeiManifestHash` stored in the Fiber Hold Invoice, the HK bank wire proof, and bytes `65..97` of the CKB `TripleEntryReceiptCell`.

### 3.2 5-Factor Stock-to-Cash Velocity Credit Scoring Model (`Score 0–100`)
Because SilkRail observes **both** verified inventory purchases (`TripleEntryReceiptCell` + hashed AI invoice quantities/cost at `T_buy`) **and** verified customer checkouts landing on Fiber (`sUSD` inflows at `T_sale_1..n`), our credit engine scores true **inventory conversion efficiency**:

| Factor | Weight | How It Is Computed from On-Chain & Fiber Data | Why It Beats Legacy Lending |
| :--- | :---: | :--- | :--- |
| **1. Stock-to-Cash Turnover Velocity (`T_vel`)** | **30%** | Median days required for verified post-shipment Fiber checkout inflows (`sUSD`) to recoup 100% of a settled `TripleEntryReceiptCell` batch cost (`Days Inventory Outstanding`), adjusted by realized gross margin (`checkout_usd / invoice_usd`) and unique customer phone-hash entropy. | Directly measures how fast a shop turns bought stock into cash (`<=14d` = Tier A velocity) while blocking self-payment wash sales. |
| **2. Verified 90-Day Trade Volume (`V_90`)** | **25%** | Trailing 90-day USD sum of Type-ID-verified `145B TripleEntryReceiptCell` supplier settlements on CKB L1 (deduplicated by `paymentHash`). | Cryptographically unforgeable wholesale scale; anchors the hard `<=35%` Rust Type Script borrowing cap. |
| **3. Checkout Sweep Consistency (`R_stream`)** | **20%** | Completion rate, daily continuity, and zero-covenant-breach record of automated Fiber micro-coupon deductions across prior bond cycles. | Rewards continuous cash-flow amortization over risky 60-day lump-sum promises. |
| **4. Restocking Cadence & Customs Hygiene (`C_freq`)** | **15%** | Regularity of bi-weekly/monthly restocking shipments and zero HS-code / three-way-match bank rejections. | Distinguishes established hub wholesalers from erratic one-off traders. |
| **5. Supplier Counterparty Diversity (`D_supp`)** | **10%** | Distinct vetted HK/Shenzhen exporter identities (`supplierIdHash`) settled cleanly on-chain. | Reduces single-factory supply disruption risk. |

**Anti-Gaming Covenants (Second-Order Guards):**
- **Closed-Loop Supplier Disbursement:** Bond funding is disbursed as earmarked Fiber supplier-settlement liquidity (paid directly against `TripleEntryReceiptCell`-generating supplier Hold Invoices), eliminating loan diversion.
- **Checkout Bypass Guard:** Historical Stock-to-Cash velocity sets a minimum weekly Fiber sweep floor; diverting retail sales away from the checkout triggers reserve sweep + automatic Tier freeze on future bonds.

---

## 4. Stage 3: Working-Capital Bond Market, Automated Checkout Deduction & Revenue Waterfall

1. **Issuance on CKB L1:** Eligible Tier A–C merchants mint a `68-byte MerchantBondCell` (validated by deployed Rust `merchant-bond-type` `0x3e854494...`, proving `principal <= 35% * V_90` via receipt `cell_deps`) alongside fractional `BondShare` xUDTs (`$1.00` face value).
2. **Diversified Investor Allocation (Zero UTXO Contention):** Investors buy single bonds or allocate in **1 atomic CKB transaction** across a **20–50 merchant basket** (`<=5%` single-merchant concentration cap, `HHI ~370`, Senior / Balanced / Junior risk tranches) without any global mutable shared-pool cell.
3. **Automated Checkout Deduction & Real-Time Yield Waterfall:**
   Whenever a customer pays the merchant via M-Pesa (Fonbnk) or NGN bank transfer (Qadi), Step 4 of the Fiber ingress automatically deducts `sweepPct` (default `10%`, configurable `5–20%`) in `<250ms`:
   - **85–90% Net Checkout Proceeds** → straight to the Merchant's Fiber `sUSD` balance.
   - **10–15% Automated Bond Repayment Slice** → routed to the Bond Servicing Hub and split atomically across:
     1. **Investor Principal Amortization** (pro-rata across `BondShare` holders until `100%` principal recouped).
     2. **Investor Real-Time Interest Yield (`80–85%` of coupon interest)** streamed continuously as stock sells (~`10–15%` net annualized USD yield on 30–60 day cycles).
     3. **SilkRail Protocol Revenue (`15–20%` share of coupon interest income + `0.5–1.0%` origination/facilitation fee)**, stacked on top of SilkRail's **`1.0–1.5%` cross-border settlement FX margin** and **`0.5%` annualized pool management fee**.

---

## 5. Stage 4: Deep Research — Routing Fiber Stablecoins Through Hong Kong to USD in Mainland Chinese Bank Accounts

### 5.1 Why Direct Crypto-to-Mainland Fails & Why Hong Kong Is the Compliant Gateway
- Mainland China (`PBOC` / `SAFE`) strictly prohibits domestic crypto-to-RMB conversion and corporate wires into Mainland *personal* bank cards. Informal USDT-to-Alipay/RMB OTC brokers commingle illicit funds, triggering public-security bank freezes (`冻卡`).
- **Hong Kong** combines an **SFC/HKMA-regulated institutional digital-asset regime** (licensed VATPs like **OSL Group** and **HashKey Exchange**, institutional orchestrators like **BVNK**, **Circle Mint**, and **Kun.global**) with **HKMA USD CHATS (Clearing House Automated Transfer System)** — a local USD Real-Time Gross Settlement (RTGS) rail clearing USD across HSBC HK, Standard Chartered HK, Citibank HK, DBS HK, and BOCHK in **15–90 minutes**.
- For USD to land legally inside a **Mainland Chinese supplier's bank account**, SAFE requires **Three-Way Trade Authenticity Matching (`三单合一`)**:
  1. **Exact-Amount Bank Wire** (`OUR` fee mode so intermediary banks do not shave `$15–$30` off the invoice total),
  2. **Commercial Invoice & Contract** (`发票/合同` with 8-digit HS code, FOB incoterms, and matching corporate beneficiary name), and
  3. **Customs Export Declaration (`报关单`)** — under either **Customs Code `1039` (Market Procurement Trade `市场采购贸易`)**, designed specifically for Shenzhen/Guangzhou/Yiwu multi-SKU electronics wholesale clusters without upstream VAT friction, or **Customs Code `0110` (General Trade `一般贸易`)** for large OEM factories.

### 5.2 The Exact 5-Hop Production Settlement Flow
1. **Hop 1 — Multi-Hop Fiber Hold Invoice Lock (`merchant :8227 -> hub :8229 -> hk-desk :8231`):**
   - `hk-desk` issues a SHA-256 Fiber Hold Invoice (`payment_hash = sha256(preimage)`) bound to `invoiceHash`. Merchant locks `sUSD` (`Inflight` -> `Received` on `hk-desk`, preimage withheld).
2. **Hop 2 — Hong Kong Institutional Stablecoin-to-USD Off-Ramp (<15 mins):**
   - SilkRail's HK settlement partner (licensed HK Money Service Operator + SFC-licensed VATP/OTC desk such as **OSL Pay / HashKey OTC / BVNK / Circle Mint**) converts stablecoin liquidity 1:1 into segregated corporate USD in a Hong Kong commercial bank.
3. **Hop 3 — Hong Kong USD -> Mainland China Exporter Bank Account (Two Supported Production Rails):**
   - **Rail A (80%+ of Shenzhen Huaqiangbei SME Suppliers — Same-Day via XTransfer / LianLian Global HK Virtual Corporate USD Account):**
     - The Shenzhen exporter provides their dedicated **Hong Kong virtual corporate USD account** (Citibank HK / DBS HK / JPMorgan HK / Standard Chartered HK issued in the exporter's legal corporate name via **XTransfer** or **LianLian Global**).
     - SilkRail's HK desk executes a **local Hong Kong USD CHATS transfer** (`15–90 mins`, zero SWIFT correspondent deduction) carrying `Purpose: GOODS TRADE | INV-XXXX | HS 8517.13.00`.
     - Inside XTransfer/LianLian, the exporter attaches SilkRail's AI-generated bilingual Commercial Invoice + `1039`/`0110` customs declaration. XTransfer/LianLian clears SAFE reporting and **settles funds straight into the supplier's Mainland corporate Foreign Exchange USD account (`经常项目外汇结算账户`) or onshore RMB corporate account — zero `冻卡` risk!**
   - **Rail B (Large Mainland OEM Factories — Direct HK-to-Mainland SWIFT MT103 `OUR` Wire to Corporate USD `外汇账户`):**
     - SilkRail's HK bank sends an outward USD SWIFT MT103 (`OUR` charges paid by sender so `100.00%` of invoice USD arrives) directly to the factory's Mainland corporate USD Foreign Exchange Account (`外汇结算账户` / FTN / NRA account at Bank of China Shenzhen, China Merchants Bank, or ICBC).
     - Because `GLM-5.3-Flash` + deterministic checks already guaranteed penny-exact invoice parity and HS-code compliance, the factory submits the SilkRail Commercial Invoice on their bank's SAFE trade portal to release the USD in Mainland China cleanly.
4. **Hop 4 — Cryptographic Settlement Proof -> Atomic Fiber `settle_invoice(preimage)` (or `cancel_invoice` Refund):**
   - The HK payout rail returns the `CHATS reference / SWIFT MT103 UETR`, hashed with `invoiceHash` into `bankProofHash`. `hk-desk` verifies `bankProofHash` and calls `settle_invoice(preimage)` to finalize the Fiber transfer (or calls `cancel_invoice` for an instant zero-gas refund if bank compliance rejects).
5. **Hop 5 — On-Chain `145-Byte TripleEntryReceiptCell` Mint on CKB L1:**
   - Anchors the immutable receipt cell on CKB Public Testnet, immediately updating the merchant's Stock-to-Cash Credit Profile.

---

### 5.3 How to Set Up This Exact HK → Mainland Route for THIS Hackathon (Under 30 Minutes!)

Because production HK MSO + XTransfer institutional KYB takes 4–6 weeks, we can demonstrate the **real HTTP banking lifecycle** right now in our hackathon build by pairing our live 3-node Fiber `v0.10.1` Hold Invoice (`hk-desk`) with **Airwallex's Instant Developer Sandbox Payouts API** (with `SandboxChinaBankSimulator` kept as automatic offline fallback):

1. **Instant Self-Serve Sandbox Credentials (No KYB Wait):**
   - Register a free developer sandbox at `https://demo.airwallex.com` (Airwallex holds live HK MSO + Mainland China licenses, making it an authentic production-grade adapter) and copy `AIRWALLEX_CLIENT_ID` and `AIRWALLEX_API_KEY` from **Account → Developer → API Keys** (`https://api-demo.airwallex.com/api/v1`).
   - *(Optional secondary sandbox)* **Circle Mint Sandbox** (`https://api-sandbox.circle.com/v1/businessAccount/payouts`) for testing `USDC -> HK Wire` redemption leg.
2. **4 API Calls Wired Between Fiber `Hold Invoice Received` and `settle_invoice(preimage)` in `china-payout.ts`:**
   - **Call 1 — Authenticate:** `POST /api/v1/authentication/login` (`x-client-id`, `x-api-key`) → Bearer JWT.
   - **Call 2 — Validate HK / Mainland Beneficiary:** `POST /api/v1/beneficiaries/validate` supporting either:
     - *Rail A (XTransfer/Citibank HK Virtual USD):* `bank_country_code: "HK"`, `account_currency: "USD"`, `payment_method: "LOCAL"` (HK CHATS), or
     - *Rail B (Mainland Corporate USD Account):* `bank_country_code: "CN"`, `account_currency: "USD"`, `payment_method: "SWIFT"`, `fee_paid_by: "PAYER"` (`OUR` mode!).
   - **Call 3 — Create Invoice-Matched B2B Goods Payout:** `POST /api/v1/payouts/transfers/create` passing `source_currency: "USD"`, `transfer_currency: "USD"`, `reason: "goods_trade"`, and `reference: "INV-2026 | blake2b:<invoiceHash>"`.
   - **Call 4 — Trigger Sandbox State Transition & Release Fiber Preimage:** Call Airwallex's sandbox simulation endpoint (`POST /api/v1/simulation/payments/transfers/{id}/transition` → `SETTLED` or `FAILED`).
     - On `SETTLED`: compute `bankProofHash = sha256(transfer_id + chats_or_swift_ref + invoiceHash)` → call **`hk-desk.settle_invoice(payment_hash, preimage)`** on live Fiber `v0.10.1` → mint CKB `TripleEntryReceiptCell`!
     - On `FAILED`: call **`hk-desk.cancel_invoice(payment_hash)`** on live Fiber `v0.10.1` → show judges a live, zero-gas atomic refund back to the merchant's Fiber channel!
