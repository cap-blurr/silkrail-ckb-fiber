# Testnet CKB & RUSD Funding Guide + Your Complete "Mind's-Eye" System Map

This guide ensures two things:
1. You know **step-by-step** how to claim Testnet **CKB** and Testnet **RUSD** for your 3 Fiber nodes (`merchant`, `hub`, `hk-desk`) with zero confusion.
2. You hold a crystal-clear **mental model** of every dollar, hash, Fiber Hold Invoice, and CKB Cell moving through the app so you can debug anything and dominate the judges' Q&A.

---

## 1. How to Get & Fund Testnet CKB and Testnet RUSD

### Why Your Nodes Need BOTH Testnet CKB and Testnet RUSD
On Nervos CKB + Fiber Network:
- **Testnet RUSD** (`8` decimals, `100000000` = `1 RUSD`) is the stablecoin asset moving across your Fiber payment channels.
- **Testnet CKB** is required to **anchor storage capacity** (`1 CKB = 1 byte`)! Specifically, every V2 **RUSD Fiber channel reserves `181 CKB` per participant** (for the on-chain commitment cell + shutdown fee), plus extra CKB for minting `TripleEntryReceiptCell`s (`~200 CKB` each) and `MerchantBondCell`s (`~150 CKB` each).

When Phase 1 of [GRAVITY_BUILD_BLUEPRINT.md](file:///c:/Users/wwamb/OneDrive/Desktop/ckb_project/GRAVITY_BUILD_BLUEPRINT.md) runs `scripts/generate-testnet-wallets.ts`, it will print 3 `ckt1...` addresses:
1. `merchant` (e.g., Luthuli Tech Hub)
2. `hub` (Platform Liquidity & Pool Hub)
3. `hk-desk` (Hong Kong / China Settlement Desk)

### Step A: Claim Testnet CKB (Takes 30 Seconds)
1. Open the official Pudge Testnet Faucet: **`https://faucet.nervos.org/`**
2. **No wallet connection needed** — simply paste a `ckt1...` address directly into the `Send CKB to` input box and click **Claim**.
3. Do this once for each of your 3 node addresses (`merchant`, `hub`, `hk-desk`).
   - Each claim sends **10,000 CKB** (limit: 300,000 CKB/month per address) — more than enough for dozens of channels and hundreds of CKB receipts/bonds!

### Step B: Claim Testnet RUSD (Takes 2 Minutes)
1. Open the Stable++ Testnet Faucet: **`https://testnet0815.stablepp.xyz/faucet`**
2. Unlike the CKB faucet, Stable++ **does not accept a raw `ckt1...` paste while disconnected**. Click **Connect Wallet** and pick one of the supported wallets:
   - **`JoyID Passkey`** (fastest — creates a passkey wallet right in your browser, no extension required!)
   - **`MetaMask`**, **`OKX Wallet`**, **`UniSat`**, or **`UTXO Global Wallet`**
3. Claim **RUSD** (and Testnet CKB if needed) inside `/faucet` to your connected wallet.
   - *Backup Path 1 (Swap):* If the `/faucet` daily pool is momentarily empty, swap Testnet CKB -> RUSD on **UTXOSwap Testnet**: `https://testnet.utxoswap.xyz/`
   - *Backup Path 2 (Mint):* Connect your wallet on `https://testnet0815.stablepp.xyz/stablecoin`, deposit Testnet CKB as collateral, and mint RUSD directly!
4. **Distribute RUSD to Your 3 Nodes:**
   - Recommended funding: **`>= 50 RUSD`** to `merchant`, **`>= 50 RUSD`** to `hub`, and **`>= 20 RUSD`** to `hk-desk`.
   - You can transfer from your browser wallet directly to the 3 `ckt1...` addresses (or send all claimed RUSD to `hub` and let a helper script split it).
   - Verify all balances live using `scripts/check-testnet-balances.ts`.

---

## 2. Your "Mind's-Eye" Walkthrough of One Complete Trade & Bond Cycle

Imagine **Luthuli Tech Hub** (a Nairobi iPhone importer) needs to pay **\$1,000** to **Huaqiangbei Mobile HK Ltd** (its Shenzhen supplier via a Hong Kong corporate account), and later raises a **\$3,000 working-capital bond** funded by a **25-merchant pool** investor.

```mermaid
sequenceDiagram
    autonumber
    actor Importer as Nairobi Importer (Luthuli Tech)
    participant Qadi as Qadi API (KES M-Pesa -> Base USDC)
    participant AI as AI Commercial Invoice
    participant MerchF as Merchant Fiber Node (:8227)
    participant HubF as Platform Hub Fiber (:8229)
    participant DeskF as HK Desk Fiber Node (:8231)
    participant Bank as ChinaPayoutAdapter (HK CHATS)
    participant CKB as CKB L1 (Testnet)
    actor Investor as Bond Pool Investor

    Importer->>AI: 1. Submit 25x iPhone order + HK beneficiary
    AI-->>Importer: 2. HS 8517.13.00 Invoice + invoiceHash (blake2b)
    Importer->>Qadi: 3. Pay KES via ke-mpesa-rail-04 (Till)
    Qadi-->>HubF: 4. Signed webhook: Base USDC received -> credit RUSD bridge
    DeskF-->>MerchF: 5. Create Fiber Hold Invoice (paymentHash + invoiceHash)
    MerchF->>HubF: 6. sendPayment -> TLC locked (Inflight)
    HubF->>DeskF: 7. Multi-hop TLC forwarded (still Inflight, NOT settled!)
    DeskF->>Bank: 8. Trigger HK CHATS USD wire tagged with invoiceHash
    Bank-->>DeskF: 9. Return MT103 / CHATS confirmation proof
    DeskF->>HubF: 10. settleInvoice(preimage) -> RUSD settles atomically!
    HubF-->>CKB: 11. Mint immutable 145B TripleEntryReceiptCell
    CKB-->>Importer: 12. Credit Score jumps -> Issue MerchantBondCell + BondShare xUDT
    Investor->>CKB: 13. 1 Atomic Basket Tx -> receives 25 independent BondShare cells
    Importer->>MerchF: 14. Retail customer buys 1 iPhone via M-Pesa Till -> 10% RUSD coupon streams on Fiber!
```

### Plain-English Mental Model of the 4 Moving Engines
1. **Engine 1 — Fiat & Liquidity Bridge (`qadi.ts` + `fiber-orchestrator.ts`):**
   - **Qadi** handles the messy Kenyan fiat world (M-Pesa Tills `ke-mpesa-rail-04` and Equity Bank `ke-bank-rail-01`), converting KES into **USDC on Base** in your Qadi Treasury.
   - Because Qadi does not speak CKB yet, your **Platform Hub** acts as the **Dual-Sided Liquidity Bridge**: the instant Qadi's webhook confirms Base USDC landed, your Hub clears/routes **Testnet RUSD** across your live Fiber channel.
2. **Engine 2 — Compliance & Atomic Escrow (`ai-invoice.ts` + `china-payout.ts` + Fiber Hold Invoice):**
   - **Why China bank accounts freeze:** Sending unverified crypto or unlabeled wires into Mainland China triggers anti-fraud/SAFE freezes.
   - **Our fix:** First, the **AI Commercial Invoice** generates a clean HS-coded invoice (`invoiceHash`) matching the supplier's **Hong Kong corporate / LianLian / XTransfer USD account**. Second, the HK Desk locks the importer's RUSD inside a **Fiber Hold Invoice** (`Inflight`). **Only after** the HK CHATS USD bank payout confirms does the Desk reveal the `preimage` to claim the RUSD. If the wire fails, the RUSD **automatically refunds** to the importer!
3. **Engine 3 — Immutable Credit History & Contention-Free Bonds (`ckb-receipt.ts` + `credit-engine.ts` + `bond-service.ts` + `pool-allocator.ts`):**
   - Every settled Fiber Hold Invoice anchors a **145-byte `TripleEntryReceiptCell`** on CKB L1 (`triple-entry-receipt-type`). Neither importer nor supplier can fake or edit past trade volume.
   - Our `merchant-bond-type` script verifies those authentic `TripleEntryReceiptCell`s inside `cell_deps` on-chain so a merchant **cannot** borrow more than 35% of verified 90-day volume.
   - Instead of one slow, contended global pool cell, each merchant bond issues **`BondShare` xUDT tokens**, and our **Atomic Multi-Merchant Basket Allocator** spreads an investor's \$500 across 25 merchants (`<= 5%` cap each) in **one atomic UTXO transaction**.
4. **Engine 4 — Pay-As-You-Sell Fiber Micro-Coupons (`repayment-streamer.ts`):**
   - Every time Luthuli Tech sells 1 phone in Nairobi via M-Pesa Till, 10% of that sale immediately fires a **sub-second Fiber RUSD micro-repayment** to bondholders—turning real daily shop cashflow into real-time onchain debt service.

---

## 3. Top 8 Judge Questions & Ready-Made Winning Answers

| Judge Question | Sharp, Accurate Answer |
|---|---|
| **1. "Why do you need Fiber instead of just CKB L1 or Base USDC?"** | **Two reasons:** (1) **Fiber Hold Invoices** give us non-custodial conditional escrow that only reveals the preimage after the HK bank wire clears (auto-refunding if it fails), and (2) **Pay-As-You-Sell micro-repayments** fire dozens of small daily M-Pesa Till splits without paying L1 fees or waiting for block confirmations. |
| **2. "Qadi doesn't support CKB—how do funds move from Qadi to Fiber?"** | Transparently via our **Dual-Sided Treasury Liquidity Bridge**. Qadi collects KES via `ke-mpesa-rail-04` into our Base USDC treasury wallet; its signed `fiat_order.fulfilled` webhook triggers instant RUSD liquidity release from our pre-funded Fiber Hub (`fnn v0.10.1`), with batched treasury rebalancing off-band (and future CKBolt Perun cross-chain swaps). |
| **3. "How can a Chinese supplier legally get USD into their bank account?"** | You can't send raw USDT into Mainland personal accounts without risking freezes. Instead, our `ChinaPayoutAdapter` routes through **Hong Kong CHATS / LianLian Global + BVNK / XTransfer Virtual USD accounts**, and pairs every payout with an **AI-generated HS-coded Commercial Invoice hashed onto CKB**, giving the HK/Chinese bank exact invoice-matching provenance. |
| **4. "Retric warned UTXO is bad for shared DeFi pools—how do your 20–50 bond pools work?"** | We never use a global mutable shared-pool cell. Each merchant has independent `MerchantBondCell`s and fractional `BondShare` **xUDT** cells. Our **Atomic Multi-Merchant Basket Allocator** delivers diversified slices across 25 bonds directly to the investor's Lock Script in one tx—zero UTXO contention. |
| **5. "Why Testnet RUSD and `fnn v0.10.1` instead of USDI or `v0.11.0-rc1`?"** | USDI's operator announced it is ceasing operations, so **RUSD** is the active Fiber stablecoin path. And `v0.11.0-rc1` hosted LSP invoices aren't compatible with `v0.10.1` public testnet nodes (`bottle`/`bracer`), so `v0.10.1` ensures reliable multi-hop routing today, with Hosted LSP as our mobile merchant upgrade path. |
| **6. "Coming from Solidity, how did you avoid CKB script vulnerabilities?"** | We built in Rust with `ckb-script-templates` and tested against `LusoCryptoLabs/ckb-script-pitfalls`—writing explicit exploit tests in `ckb-testtool` for `.raw_data()` vs `.as_slice()`, verifying `TripleEntryReceiptCell`s by **Type Script Hash** (never data shape), pinning output capacities, checking `Ok(false)` verifier returns, and validating `since` epoch denominators. |
| **7. "What is live vs. mocked/simulated in this demo?"** | We disclose this explicitly in `docs/WORKING_VS_SIMULATED.md` and UI badges: **Qadi Sandbox API**, **AI Invoice hashing**, **3-node `fnn v0.10.1` RUSD Hold Invoices & micro-coupons**, and **deployed Rust `Type ID` scripts on CKB Testnet** are all 100% live; the **HK CHATS bank clearing confirmation** (`SandboxChinaBankSimulator`) and **25-merchant cohort depth** (`SeededCohortService` alongside live testnet merchants) are simulated. |
| **8. "What is your go-to-market after the hackathon?"** | Start hyper-focused (**SOM**): 20 Nairobi CBD / Luthuli Ave smartphone importers already paying 3–6% FX spreads and waiting 3 days to pay Shenzhen suppliers. Onboard Qadi Live KYB (`< 24h`) + BVNK/LianLian HK API, upgrade mobile shopkeepers to `v0.11.0-rc1` Hosted LSP wallets, and expand across East Africa–Guangdong trade corridors. |
