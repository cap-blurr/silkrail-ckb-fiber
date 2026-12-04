# End-to-End System Architecture, China USD Payout Rails & CKB Bond Design

This guide defines the complete technical architecture connecting **Kenya fiat collections (`Qadi`)**, **AI commercial invoicing**, **Fiber Network Hold Invoices & micro-repayments**, **Hong Kong/China USD supplier bank payouts**, **CKB L1 triple-entry accounting receipts**, and **UTXO-native merchant bonds & 20–50 business bond pools**.

---

## 1. End-to-End System Architecture

```mermaid
flowchart LR
    B["Retail Buyer / Importer (KES M-Pesa Till / Bank)"] -->|"1. KES via Qadi Quote"| Q["Qadi API (ke-mpesa-rail-04 / ke-bank-rail-01)"]
    Q -->|"2. USDC on Base + Signed Webhook"| O["Settlement Orchestrator (Treasury Liquidity Bridge)"]
    AI["AI Commercial Invoice Engine"] -->|"3. HS-Coded Invoice + blake2b Hash"| O
    O -->|"4. Fund Fiber RUSD Channel + Create Hold Invoice"| F1["Merchant Fiber Node (fnn v0.10.1)"]
    F1 -->|"5. Conditional TLC (payment_hash + invoice_hash)"| F2["HK / China Settlement Desk Fiber Node"]
    F2 -->|"6. Compliant USD Payout (HK CHATS / LianLian / XTransfer)"| CN["Chinese Supplier Bank (HK USD / SAFE Export Account)"]
    CN -->|"7. Bank Proof / MT103"| F2
    F2 -->|"8. Reveal Preimage -> Settle Hold Invoice"| F1
    O -->|"9. Anchor Immutable Proof"| CKB["CKB L1 TripleEntryReceipt Cell"]
    CKB -->|"10. Verified 90d Cashflow & Credit Score"| BOND["MerchantBond Cell + BondShare xUDT"]
    INV["Small & Large Investors"] -->|"11. Atomic Multi-Merchant Basket Tx"| POOL["Diversified 20-50 Bond Pool (No UTXO Contention)"]
    B -->|"12. Subsequent Retail M-Pesa Sales (10% Split)"| F1
    F1 -->|"13. Instant Fiber RUSD Micro-Coupons"| INV
```

---

## 2. Leg 1: Kenya Fiat On-Ramp & Collections via Qadi API

### Verified Qadi Infrastructure Facts
- **Base URLs:** Production `https://api.qadi.io` (Dashboard: `https://business.qadi.io`, KYB `< 24 hours`, mandatory 2FA) | Sandbox `https://sandboxapi.qadi.io` (Dashboard: `https://sandbox.qadi.io`, `sk_test_...` key in `< 10 minutes`).
- **Auth:** `x-api-key: sk_live_...` (or `sk_test_...`). All responses use `{ message, data, correlationId }`.
- **Supported Assets & Chains (10 Chains — USDC & USDT only):**
  - **EVM (7 chains, shared `evm` address):** Base, Ethereum, BSC (18 decimals), Arbitrum, Polygon, Avalanche, Arc (USDC only).
  - **Tron** (USDT only), **Solana** (USDC/USDT), **Stellar** (USDC only via Circle CCTP).
  - **Treasury Wallets** (for rail-02 settlement): **BSC, Base, Avalanche, Solana**. *(Recommendation: use **Base** USDC for lowest EVM fees & Earn compatibility; Base Sepolia in Sandbox.)*
- **Documented Live Kenya Corridors:**
  - `ke-mpesa-rail-02`: M-Pesa mobile phones (`institution: "mpesa"`), settled via treasury wallet.
  - `ke-mpesa-rail-04`: M-Pesa phones, **Lipa na M-Pesa Tills (Buy Goods)** (`institution: "mpesa-till"`, 5–7 digits), and **Paybills** (`institution: "mpesa-paybill"`, 5–7 digits + `accountReference` up to 20 chars). *(Ideal for electronics importers collecting retail shop sales!)*
  - `ke-bank-rail-01` / `ke-bank-rail-04`: Kenyan banks (e.g., **Equity Bank** `EQBLKENA`).
  - *(Bonus corridor: Somalia `so-evc-rail-02` EVC Plus USD 1:1 mobile money, \$1–\$1,000/order.)*
- **Built-in Compliance & Pricing:** Automatic OFAC sanctions & USDC/USDT issuer blacklist screening on every deposit/transfer/auto-settle. Default fees: **1%** onramp, **1%** offramp, **0.06%** swap, **0%** same-chain internal transfer & auto-settle; **gas is abstracted** in USDC/USDT (`gasFee + gasBuffer`).

### Solving the Qadi-to-Fiber Chain Gap (Treasury Liquidity Bridge)
Because **Qadi settles USDC on Base/Solana/EVM and does NOT natively support CKB/Fiber**, never pretend Qadi deposits RUSD straight into Fiber. Instead, run a **Dual-Sided Treasury Liquidity Orchestrator**:
1. **Collection Leg (Qadi):** Importer pays KES via `ke-mpesa-rail-04` or `ke-bank-rail-01` using Qadi's Quote (`~2 min` validity) -> Execute flow.
2. **Webhook Trigger:** Qadi sends signed `fiat_order.fulfilled` webhook confirming Base USDC has landed in your platform's Qadi Treasury Wallet.
3. **Fiber Credit Leg (`fnn v0.10.1`):** Your platform's **Fiber Hub Node** (pre-funded with **Testnet RUSD** liquidity) instantly pays/credits the merchant's Fiber RUSD channel balance 1:1 (`USD_amount - transparent_fee`).
4. **Treasury Rebalancing (Off-Band Batch):** Periodically rebalance Base USDC <-> CKB/RUSD liquidity in bulk (via exchange market-maker / future **CKBolt Perun** CKB<->ETH state-channel swaps).

---

## 3. Leg 2: AI Commercial Invoicing & CKB Triple-Entry Accounting

### Why This Solves Both Tax/Customs AND China Bank Freezes
In traditional double-entry accounting, the Kenyan importer keeps one ledger and the Chinese exporter keeps another—creating disputes, tampered PDFs, and **Chinese/HK bank compliance freezes** when incoming USD lacks verifiable commercial provenance.

**Triple-Entry Accounting on CKB** solves this permanently:
1. **AI Invoice Generation (Off-Chain):**
   - Importer uploads supplier proforma chat/WhatsApp quote or enters item specs (e.g., `25x iPhone 16 Pro Max 256GB, FOB Shenzhen`).
   - LLM extracts/validates mandatory trade-compliance fields into a strict JSON schema + printable PDF:
     - **HS Code** (e.g., `8517.13.00` for smartphones)
     - **Importer Entity / KRA PIN** & **Exporter Corporate Name / HK or Mainland Registry**
     - **Bank Beneficiary Details** (HK CHATS / XTransfer / LianLian USD account — never unverified personal accounts)
     - **Incoterms** (`FOB Shenzhen` / `CIF Mombasa`), unit quantities, IMEI/serial manifest hash, USD subtotal
   - Compute deterministic **`invoice_hash = blake2b_256(canonical_invoice_json)`** (stored off-chain / IPFS / S3, hashed on-chain).
2. **Fiber Hold Invoice Binding:**
   - The Fiber Hold Invoice embeds `invoice_hash` and `payment_hash` (`SHA-256(preimage)`).
3. **Immutable 3rd Ledger Entry on CKB L1:**
   - Once the bank payout proof arrives and the Hold Invoice settles, the orchestrator submits a CKB transaction minting a **`TripleEntryReceiptCell`** containing `{ merchant_lock_hash, supplier_id_hash, invoice_hash, payment_hash, usd_cents, settled_timestamp }`.
   - Neither party can alter the historical volume, pricing, or settlement proof. **This verified cell becomes the immutable credit oracle for Merchant Bonds!**

---

## 4. Leg 3: Solving the Chinese Supplier USD Bank Account Problem

### The Legal & Banking Reality
**Directly sending USDT/USDC to a Mainland Chinese corporate bank account is legally impossible and operationally fatal:**
- Mainland China (PBOC/SAFE) bans domestic crypto-to-fiat commercial settlement.
- Using informal underground OTC desks or personal Alipay/WeChat accounts frequently triggers Chinese police anti-fraud freezes (**冻卡 / frozen bank cards**) on both the supplier and the importer.

### The 4 Real-World Compliant Settlement Architectures

| Option | How Funds Reach the Supplier | Settlement Speed & FX | Compliance / Account Freeze Risk | Role in Project |
|---|---|---|---|---|
| **1. LianLian Global + BVNK (Hong Kong Bridge)** | Platform sends Base USDC -> **BVNK** auto-converts to USD -> **LianLian Global** (HK licensed) settles USD via **HK CHATS** or SAFE-matched export settlement to supplier's corporate USD/CNH account | Same-day HK CHATS; ~0.3%–0.8% all-in | **Very Low** — uses AI Commercial Invoice + CKB Receipt for strict invoice-matching | **Production Primary Rail** (implemented as `LianLianBvnkAdapter`) |
| **2. XTransfer / PingPong / Airwallex HK + Licensed Off-Ramp** | Most Shenzhen/Huaqiangbei electronics exporters *already* hold an **XTransfer** or **HK Virtual USD** account. Platform off-ramps USDC via licensed HK/SG partner (BVNK, Bridge.xyz) via **HK CHATS** into supplier's HK/XTransfer USD account | Same-day (CHATS cutoff) | **Low** — matches standard Shenzhen export B2B flow | **Production Alternate Rail** |
| **3. Twine-Style KYB Hong Kong Liquidity Desk on Fiber** | Licensed HK FX/trade desk runs an `fnn` node, accepts **Fiber RUSD Hold Invoice** directly, sends HK CHATS USD to supplier, uploads CHATS MT103 hash to reveal preimage & claim RUSD | Seconds on Fiber + same-day CHATS | **Low** (if desk is HK-licensed MSO + matches invoices) | **Fiber-Native Endgame** (directly inspired by `Twine` & `CKBolt`!) |
| **4. Hackathon Sandbox Simulator** | `SandboxChinaBankSimulator` receives the `ChinaPayoutRequest`, verifies `invoice_hash`, emits a signed mock HK CHATS/MT103 receipt, and releases the preimage to settle the live Fiber Hold Invoice | Instant for live video & judge testing | N/A (Testnet simulation, **clearly disclosed**) | **Hackathon 4-Day Demo Driver** |

### Clean Adapter Interface (TypeScript)
Implement a strict provider interface so swapping from Hackathon Sandbox to Production LianLian/BVNK or HK Fiber Desk requires changing **zero** UI, Fiber, or CKB code:

```ts
export interface ChinaPayoutRequest {
  tradeId: string;
  invoiceHash: `0x${string}`;
  beneficiaryName: string;
  bankRail: "HK_CHATS" | "XTRANSFER_USD" | "LIANLIAN_EXPORT";
  accountNumber: string;
  swiftOrBankCode: string;
  usdCents: bigint;
  fiberPaymentHash: `0x${string}`;
}

export interface ChinaPayoutAdapter {
  initiateUsdPayout(req: ChinaPayoutRequest): Promise<{ payoutRef: string; status: "PENDING" | "PROCESSING" }>;
  getPayoutStatus(payoutRef: string): Promise<{
    status: "PENDING" | "SETTLED" | "FAILED";
    chatsReference?: string;
    bankProofHash?: `0x${string}`;
  }>;
}
```

### Atomic Escrow Sequence via Fiber Hold Invoice
1. Supplier / HK Settlement Desk generates `preimage` (32 random bytes) -> `payment_hash = sha256(preimage)` and calls Fiber `new_invoice` with `payment_hash` (**Hold Invoice**).
2. Importer's Fiber node executes `send_payment` -> RUSD is locked in **TLC (`Inflight`)** across the channel. **Funds have NOT moved irrevocably yet.**
3. `ChinaPayoutAdapter.initiateUsdPayout(...)` executes the HK CHATS / LianLian USD transfer tagged with the AI `invoiceHash`.
4. **If USD payout succeeds:** Bank confirmation triggers preimage release -> `settle_invoice(payment_preimage)` -> HK Desk receives RUSD atomically -> Orchestrator mints CKB L1 `TripleEntryReceiptCell`.
5. **If USD payout fails or times out:** Desk/Orchestrator cancels hold invoice (`cancel_invoice`) or lets TLC expire -> **100% of RUSD automatically refunds to the Importer!**

---

## 5. Leg 4: CKB-Native Onchain Merchant Bonds & 20–50 Business Pools

### Avoiding the #1 UTXO Architecture Trap
As Retric emphasized in Video 2: **never store a 20–50 merchant bond pool inside a single mutable global CKB Cell**. If 50 investors try to buy into one shared pool cell in the same block, 49 transactions fail due to UTXO double-spend contention!

Instead, use **UTXO-Native Cell Composition**:

### CKB Cell Schemas

#### A. `TripleEntryReceiptCell` (Onchain Credit Foundation)
- **Capacity:** ~160–200 CKB (covers cell overhead + 137 bytes data)
- **Lock Script:** Merchant's standard lock (Omnilock / JoyID / Secp256k1) or read-only protocol lock
- **Type Script:** `triple-entry-receipt-type` (deployed via **Type ID**)
- **Data Layout (137 bytes fixed / Molecule):**
  - `version`: `u8` (1 byte)
  - `merchant_lock_hash`: `[u8; 32]`
  - `supplier_id_hash`: `[u8; 32]`
  - `invoice_hash`: `[u8; 32]` (`blake2b` of AI commercial invoice)
  - `payment_hash`: `[u8; 32]` (Fiber Hold Invoice `payment_hash`)
  - `usd_cents`: `u64` (8 bytes, little-endian)
  - `settled_at`: `u64` (8 bytes, Unix seconds)
- **Type Script Validation Rules:**
  - Cannot be forged or mutated after creation (`inputs` cannot contain a `TripleEntryReceiptCell` with the same `payment_hash` unless burning; updates disallowed -> append-only immutable audit trail!).
  - Requires valid orchestrator/attestation signature in `WitnessArgs.input_type` verifying the Fiber settlement + bank confirmation occurred.

#### B. `MerchantBondCell` + `BondShare xUDT`
- **MerchantBondCell Data:**
  - `version`: `u8`
  - `merchant_lock_hash`: `[u8; 32]`
  - `principal_usd_cents`: `u64`
  - `coupon_bps`: `u16` (e.g., `1450` = 14.50% APR)
  - `maturity_epoch`: `u64` (CKB epoch number for `since` enforcement)
  - `receipts_merkle_or_count`: `u32` (count of verified `TripleEntryReceiptCell`s referenced in `cell_deps` at issuance!)
  - `verified_90d_volume_cents`: `u64`
  - `repaid_usd_cents`: `u64`
  - `status`: `u8` (`0 = Fundraising`, `1 = Active`, `2 = Repaid`, `3 = Defaulted`)
- **Type Script Validation Rules:**
  - On issuance, the script reads `cell_deps` for `TripleEntryReceiptCell`s **actually bearing the authentic `triple-entry-receipt-type` Type Script Hash** (never trusting data shape alone — Pitfall #22!) and matching `merchant_lock_hash`, summing their verified `usd_cents` to enforce that `principal_usd_cents <= 30% * verified_90d_volume_cents`.
- **Fractional Ownership via `xUDT`:**
  - Each bond mints `BondShare` **xUDT** tokens (`1 BondShare = $1.00` face value, `8` decimals). Investors hold their own xUDT cells under their own wallet Lock Script—zero contention, natively compatible with JoyID/CCC wallets!

### Transparent Onchain Credit & Bond Pricing Formula

Compute the merchant's **Credit Score (0–100)** deterministically from indexed `TripleEntryReceiptCell`s + prior Fiber repayment history:

$$\text{Score} = 0.35 \cdot V_{90} + 0.25 \cdot R_{\text{repay}} + 0.20 \cdot C_{\text{freq}} + 0.20 \cdot D_{\text{supp}}$$

Where:
- $V_{90}$: Normalized 90-day verified import volume (0–100, e.g., \$150k/90d = 85)
- $R_{\text{repay}}$: Historical on-time Fiber coupon/bond repayment rate (0–100)
- $C_{\text{freq}}$: Shipment cadence consistency (number of settled invoices over trailing 12 weeks)
- $D_{\text{supp}}$: Verified unique HK/Shenzhen supplier relationships (reduces single-supplier concentration risk)

| Credit Tier | Score Range | Max Bond Cap (% of 90d Verified Volume) | Suggested APR (`coupon_bps`) | Pool Tranche Eligibility |
|---|---|---|---|---|
| **Tier A (Prime Importer)** | 80 – 100 | Up to **35%** | **10.5% – 13.0%** | Senior Tranche + Balanced Pool |
| **Tier B (Established)** | 60 – 79 | Up to **25%** | **13.5% – 17.5%** | Balanced Pool |
| **Tier C (Growth)** | 40 – 59 | Up to **15%** | **18.0% – 22.0%** | High-Yield / Junior Tranche |
| **Tier D (Unverified)** | < 40 | **0% (Ineligible)** | N/A | Excluded until >= 3 settled receipts |

### Bundling 20–50 Merchant Bonds into Risk-Adjusted Pools (Zero Contention)
1. **MVP Design (4-Day Build): Atomic Multi-Merchant Basket Allocator**
   - Investor selects a curated pool (e.g., *"Nairobi Prime Electronics Basket — 25 Importers, Target 13.8% Blended APR"*).
   - Off-chain optimizer calculates exact pro-rata weights across the N constituent bonds (capping any single merchant at **<= 5% weight** in a 20+ bond pool).
   - **Single CKB Transaction** (or batched RUSD Fiber micro-allocations) delivers **individual BondShare xUDT cells** directly to the investor's Lock Script — **no single shared pool state cell is contended!**
   - *Hackathon Disclosure:* Include **2–3 real end-to-end testnet merchants** + **25–30 realistic seeded Kenyan importer cohorts** in the Pool Explorer so judges can test portfolio risk metrics (HHI concentration, Senior/Junior tranche waterfall, historical default buffer) at realistic 25+ business scale.
2. **Production V2 Design: Epoch-Batched Pool xUDT Minting**
   - Investors lock funds into independent `PoolSubscriptionIntent` cells (`lock = investor`).
   - Once per CKB epoch (~4 hours), an aggregator batches all pending intents into a single Pool Basket `xUDT` mint/rebalance tx—giving investors 1 single ERC-4626-like LP token while keeping UTXO concurrency 100% conflict-free!

### Pay-As-You-Sell: Fiber's Second Killer Feature
When a bonded Kenyan merchant sells phones locally through their **M-Pesa Till (`ke-mpesa-rail-04`)**, a pre-authorized **10% revenue-sweep split** automatically streams **instant RUSD micro-coupons over Fiber Network channels** into the bond repayment accumulator—giving investors real-time, per-sale repayment visibility instead of waiting 30–90 days to discover a default!
