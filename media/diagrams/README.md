# Architecture & Fiber System Diagrams (Quest 2 — Question 13)

Visual system diagrams documenting SilkRail's 4-loop architecture:
1. **Merchant POS Checkout → 4-Step Fiat-to-Fiber `sUSD` Ingress** (Fonbnk KES M-Pesa / Qadi NGN Bank → EVM USDC → Custom `sUSD` xUDT on CKB → `fnn v0.10.1` channel)
2. **Multimodal `GLM-5.3-Flash` Customs Engine & Multi-Hop Fiber Hold Invoice Escrow** (`merchant :8227 → hub :8229 → hk-desk :8231` → Hong Kong CHATS / SWIFT `OUR` → Mainland China USD account → `145B TripleEntryReceiptCell`)
3. **5-Factor Stock-to-Cash Velocity Credit Engine & `68B MerchantBondCell` + `BondShare` xUDT**
4. **Automated Sub-250ms Checkout Bond Deduction & Real-Time Investor Yield Waterfall**

## Primary Closed-Loop Architecture Diagram

![SilkRail Closed-Loop Architecture](../../docs/architecture.jpg)

- Direct file link: [`docs/architecture.jpg`](../../docs/architecture.jpg)
- Full technical blueprint: [`docs/06_CLOSED_LOOP_ARCHITECTURE_AND_HK_PAYOUT_BLUEPRINT.md`](../../docs/06_CLOSED_LOOP_ARCHITECTURE_AND_HK_PAYOUT_BLUEPRINT.md)

## 2-Hop Fiber Hold Invoice & CKB L1 Sequence Diagram

![2-Hop Fiber Hold Invoice & CKB L1 Sequence Flow](../../docs/fiber-hold-invoice-flow.jpg)

- Direct file link: [`docs/fiber-hold-invoice-flow.jpg`](../../docs/fiber-hold-invoice-flow.jpg)
- Full Fiber Use & System Design write-up: [`docs/FIBER_USE_AND_SYSTEM_DESIGN.md`](../../docs/FIBER_USE_AND_SYSTEM_DESIGN.md)
