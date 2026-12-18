# SilkRail: Fiber Use and System Design

African merchants who import goods from China deal with two separate payment problems: collecting lots of small local retail sales every day, and wiring large USD orders to factories without getting burned before goods ship.

SilkRail splits that workload across two layers. **Fiber Network (`fnn v0.10.1`)** handles fast off-chain `sUSD` stablecoin payments and conditional factory escrow. **Nervos CKB (L1)** stores the permanent trade receipts and working-capital loan records that need to be publicly verifiable.

## How we use Fiber

We run three Fiber nodes on Testnet connected by bidirectional `sUSD` channels: a **Merchant** node, a **Hub** node, and an **HK Desk** node.

Fiber does two jobs in the app:

1. **Instant channel payments (`new_invoice`, `send_payment`):** When a shopper pays at checkout via M-Pesa, the Hub pays the Merchant in `sUSD` over their Fiber channel in under a second. If the merchant has an active working-capital loan, repayment slices flow back the other way (`Merchant -> Hub`) over the same channel.
2. **2-hop Hold Invoices for factory escrow (`new_invoice` with a `sha256` hash, `get_invoice`, `settle_invoice`, `cancel_invoice`):** When a merchant pays a Chinese supplier, the payment routes across two hops (`Merchant -> Hub -> HK Desk`) and stays locked in flight until shipping documents are verified. If everything matches, revealing the preimage settles both hops at once. If the order is cancelled or rejected, `cancel_invoice` unlocks the funds and refunds the merchant off-chain with zero L1 fees.

## Why Fiber fits this problem

Putting every `$10` retail sale or daily loan repayment slice directly on CKB L1 would mean waiting on block confirmations and paying transaction fees on every checkout. Fiber lets those high-frequency transfers settle in milliseconds inside an already-open `sUSD` channel.

Cross-border supplier orders also need conditional settlement. A merchant in Nairobi should not have to send an irreversible transfer before the factory proves shipment, and neither side wants funds stuck in a correspondent bank for days if a trade falls through. Fiber Hold Invoices give us native HTLC escrow and instant zero-gas refunds, while keeping CKB L1 focused on what actually belongs on-chain: permanent trade proof and loan terms.

## Main user flow

![SilkRail Architecture](./architecture.jpg)

1. **Retail sales (`/merchant`):** Customers pay via M-Pesa at the merchant's store. The Hub node sends the net `sUSD` proceeds to the Merchant node over Fiber, building up the merchant's balance and sales history.
2. **Paying a factory (`/merchant/pay-supplier`):** The merchant uploads a factory proforma invoice (PDF, image, or text). SilkRail generates a compliance commercial invoice PDF and locks the order amount in a 2-hop Fiber Hold Invoice from `Merchant` through `Hub` to `HK Desk`.
3. **Exporter verification and payout (`/exporter`):** The exporter reviews the order and shipping match, then releases the payout. SilkRail reveals the sealed preimage to settle the Fiber Hold Invoice and mints a permanent 145-byte `TripleEntryReceiptCell` on CKB Testnet. If cancelled instead, `cancel_invoice` refunds the merchant off-chain.
4. **Credit score, loans, and repayment (`/merchant/loans`, `/investor`):** SilkRail reads the merchant's live CKB L1 trade receipts to compute a credit score and loan limit. The merchant mints a 68-byte `MerchantBondCell` and `BondShare` xUDT tokens. Investors can fund a single merchant or split capital across a 30-merchant pool (capped at 5% per merchant). As new M-Pesa sales come in, a repayment slice is deducted automatically over Fiber and synced to the on-chain bond cell via `verify_update()`.

## How the system works together

![SilkRail 2-Hop Fiber Hold Invoice & CKB L1 Settlement Flow](./fiber-hold-invoice-flow.jpg)

When a merchant locks a supplier order in the Next.js app (`apps/web`), the Express API (`apps/api`) generates a random preimage, saves it in a local preimage vault, and calls `new_invoice` on the `HK Desk` node with only the `sha256` hash. Next, the API calls `send_payment` on the `Merchant` node, which routes the HTLC through `Hub`. Because Fiber payments are asynchronous, the API polls `get_payment` and `get_invoice` until the `sUSD` is held in flight, streaming each RPC update to the browser over SSE so you can watch it live in the Protocol X-Ray drawer.

Once the exporter approves release in `/exporter`, the API pulls the preimage from the vault and calls `settle_invoice` on `HK Desk`, completing both Fiber hops atomically. Right after settlement, the API uses `@ckb-ccc/shell` to build and broadcast a CKB Testnet transaction that mints the 145-byte `TripleEntryReceiptCell` (if the order is cancelled, it calls `cancel_invoice` instead and skips L1 completely). Later, the credit engine queries those live L1 receipt cells to underwrite 68-byte `MerchantBondCell` loans, and repayments flow back over `Merchant -> Hub` Fiber channels before syncing `repaid_cents` on-chain.

| Part | Where it lives | What it does |
|---|---|---|
| Frontend portals | `apps/web` | Next.js 15 UI for Merchants, Exporters, and Investors, plus the live Protocol X-Ray event drawer. |
| API orchestrator | `apps/api` | Express service talking to Fiber via `@ckb-ccc/fiber` and CKB L1 via `@ckb-ccc/shell`, plus invoice PDF parsing, credit scoring, and repayment splits. |
| Fiber nodes | `fiber-nodes/` | Three `fnn v0.10.1` nodes (`Merchant`, `Hub`, `HK Desk`) running live `sUSD` channels and Hold Invoices on Testnet. |
| CKB Rust contracts | `contracts/` | `triple-entry-receipt-type` and `merchant-bond-type` (`no_std` RISC-V Type ID scripts, 12/12 `ckb-testtool` tests passing). |

## Live Testnet proofs and scope

- **Deployed contracts:** [`triple-entry-receipt-type`](https://explorer.nervos.org/aggron/transaction/0x10a3bbcbe8b67fe78615dc9e4b85e7ccde6d164def66de56ebc31458ca669c19), [`merchant-bond-type`](https://explorer.nervos.org/aggron/transaction/0x3e854494e7f8f8a2789f5c0051e5685a37fcf07c5871ec0051120356d0c388db)
- **Sample Testnet transactions:** [145B Receipt](https://explorer.nervos.org/aggron/transaction/0xe99f43a8f4859a38b91ee0d72ed40ffce302c12710171b51890e517c42ce8336), [68B Bond + `BondShare`](https://explorer.nervos.org/aggron/transaction/0x5cb96205fb7d2c1c529bc36df3d600f837dd7bb73d93d14b805f1ff6921b0042), [L1 `verify_update()` Sync](https://explorer.nervos.org/aggron/transaction/0xb0f9fd9a3729a58cd9dfa6999be2e7f57b1955a04324772e7c532416e6d25fe0)
- **What is live vs. sandboxed:** All three Fiber nodes, `sUSD` payment channels, Hold Invoices, and CKB L1 scripts run live on Testnet. Local fiat M-Pesa and HK bank wire callbacks use badged sandbox adapters (full breakdown in [`WORKING_VS_SIMULATED.md`](./WORKING_VS_SIMULATED.md)).
