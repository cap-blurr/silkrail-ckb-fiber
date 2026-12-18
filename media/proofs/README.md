# Live CKB Testnet & Fiber Network Proofs (Quest 2 — Questions 10 & 13)

On-chain CKB Public Testnet explorer proofs, Fiber Network `fnn v0.10.1` execution captures, and `ckb-testtool` security test evidence.

## Verified CKB Public Testnet Transactions

| Proof | Description | Explorer Link |
|---|---|---|
| **`triple-entry-receipt-type`** | `30,320 B` Rust `no_std` RISC-V Type-ID script (`0x8a01fc09...`) | [`0x10a3bbcb...`](https://explorer.nervos.org/aggron/transaction/0x10a3bbcbe8b67fe78615dc9e4b85e7ccde6d164def66de56ebc31458ca669c19) |
| **`merchant-bond-type`** | `24,864 B` Rust `no_std` RISC-V Type-ID script (`0xe87fafe2...`) | [`0x3e854494...`](https://explorer.nervos.org/aggron/transaction/0x3e854494e7f8f8a2789f5c0051e5685a37fcf07c5871ec0051120356d0c388db) |
| **145B `TripleEntryReceiptCell` Mint** | Loop 2 settled trade anchor on CKB Testnet | [`0xe99f43a8...`](https://explorer.nervos.org/aggron/transaction/0xe99f43a8f4859a38b91ee0d72ed40ffce302c12710171b51890e517c42ce8336) |
| **145B `TripleEntryReceiptCell` Mint (Prod Verify)** | Loop 2 live prod Hold Invoice settle & L1 anchor | [`0xd0e8aa48...`](https://explorer.nervos.org/aggron/transaction/0xd0e8aa485973033cf1c55dfeb165608bd8a7a77a2c13cd9da0dfa121bc90eec7) |
| **68B `MerchantBondCell` + `BondShare` xUDT** | Loop 3 working-capital bond issuance | [`0x5cb96205...`](https://explorer.nervos.org/aggron/transaction/0x5cb96205fb7d2c1c529bc36df3d600f837dd7bb73d93d14b805f1ff6921b0042) |
| **L1 `verify_update()` Sync** | Live on-chain bond repayment state update | [`0xb0f9fd9a...`](https://explorer.nervos.org/aggron/transaction/0xb0f9fd9a3729a58cd9dfa6999be2e7f57b1955a04324772e7c532416e6d25fe0) |

## Uploaded Verification Logs & Captures

![Live Protocol X-Ray Drawer: 3/3 Online Fiber v0.10.1 Nodes & Live Events](../screenshots/07-protocol-xray-drawer.jpg)

- **Live Production Cluster Health:** [`https://silkrail.duckdns.org/api/health`](https://silkrail.duckdns.org/api/health)
- **Live 3-Node Fiber `v0.10.1` Verification Log (All 5 Tests):** [`prod-fiber-v0.10.1-verification.md`](./prod-fiber-v0.10.1-verification.md)
- **Security Test Suite (`12/12` `ckb-testtool` Output):** [`ckb-testtool-12-of-12.txt`](./ckb-testtool-12-of-12.txt)
- **Live vs. Sandbox Disclosure:** [`docs/WORKING_VS_SIMULATED.md`](../../docs/WORKING_VS_SIMULATED.md)
