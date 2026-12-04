# AGENTS.md — CKB & Fiber Hackathon Engineering Rules

These rules govern all code written in this workspace for the **Show Me the Use Case: Fiber Network Product Hackathon** (Deadline: **Friday, Dec 18, 2026 at 23:59 UTC**).

---

## 1. Authoritative AI Documentation Sources
Always consult these upstream specs rather than guessing CKB or CCC APIs:
- **Nervos CKB Docs (LLM index):** `https://docs.nervos.org/llms.txt`
- **CCC SDK Agent Skill:** `https://docs.ckbccc.com/skill.md`
- **CKB Script Templates Agent Guide:** `https://github.com/nervosnetwork/ckb-script-templates/blob/main/workspace/AGENTS.md`
- **CKB Script Pitfalls (24 Bug Classes):** `https://github.com/LusoCryptoLabs/ckb-script-pitfalls`
- **Fiber Network Docs:** `https://www.fiber.world/docs`

---

## 2. TypeScript / Off-Chain SDK Rules (`@ckb-ccc/*` & `@nervosnetwork/fiber`)
- **Packages:**
  - Frontend React / Next.js: `import { ccc } from "@ckb-ccc/connector-react"` (must wrap `<ccc.Provider>` inside a `"use client"` component).
  - Node.js Backend / Scripts: `import { ccc } from "@ckb-ccc/shell"` (ESM-only!).
  - Fiber RPC Client: `import { FiberSDK } from "@ckb-ccc/fiber"`.
- **Mandatory Config:**
  - `"type": "module"` in `package.json`.
  - `"moduleResolution": "bundler"` in `tsconfig.json` (`node` / `classic` breaks `ccc` exports).
- **Amounts & Constructors:**
  - `1 CKB = 10^8 Shannons`. Always pass string amounts to `ccc.fixedPointFrom("100.5")` (never floats).
  - Never use `new ccc.Transaction()`; always use `ccc.Transaction.from(...)`.
- **Strict Transaction Build Order:**
  1. `await tx.addCellDepsOfKnownScripts(client, ...)`
  2. `await tx.completeInputsByCapacity(signer)` *(MUST precede `completeFeeBy`)*
  3. `await tx.completeFeeBy(signer)` *(automatic rate, or explicit `>= 1000n`)*
  4. `const txHash = await signer.sendTransaction(tx)` -> `await signer.client.waitTransaction(txHash, 1)`

---

## 3. Verified CKB & Fiber Testnet Constants
- **CKB Testnet RPC:** `https://testnet.ckbapp.dev/` (`ckt...` addresses)
- **Testnet RUSD Type Script (`8` display decimals; `100000000` = `1 RUSD`, `2000000000` = `20 RUSD` public relay min):**
  ```json
  {
    "code_hash": "0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a",
    "hash_type": "type",
    "args": "0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b"
  }
  ```
- **Fiber Node Baseline:** Use **`fnn v0.10.1`** for core MVP (do NOT mix `v0.11.0-rc1` Hosted LSP invoices with `v0.10.1` nodes).
- **Fiber Testnet Currency:** Always pass `currency: "Fibt"` (`--currency Fibt`).
- **Fiber Channel Reserves (V2, per side):** `100 CKB` for native CKB channel; **`181 CKB`** for RUSD UDT channel.
- **Async Payments:** `send_payment` returns `Created`/`Inflight`; always poll `get_payment` until `Success` or `Failed`.
- **Biscuit Auth:** Never expose Fiber RPC on `0.0.0.0` without enabling Biscuit Bearer token authentication.

---

## 4. Rust CKB-VM Script Rules (`ckb-script-templates`)
- **Targets:** `contracts/*` compile to `no_std` RISC-V (`riscv64imac-unknown-none-elf`); `tests/*` compile to native `std` using `ckb-testtool`.
- **Memory & Atomics:** Use `ckb_std::default_alloc!(16384, 1258306, 64);` (4 MB VM limit). Keep `-C passes=lower-atomic` in `FULL_RUSTFLAGS` when using Molecule `bytes` (`>= 0.8.0`). Keep binary size well under `500 KB`.
- **UTXO Architecture Rule:** Never design a single global mutable shared-pool cell for 20–50 merchant bonds (causes UTXO contention). Use independent `TripleEntryReceiptCell`s, `MerchantBondCell`s, `BondShare` xUDTs, and atomic multi-merchant basket allocation.
- **Deploy with `Type ID` (`hash_type: "type"`)** so script upgrades preserve script identity.

---

## 5. Mandatory Top-10 CKB Security Guardrails (`LusoCryptoLabs/ckb-script-pitfalls`)
1. **Use `.raw_data()`, never `.as_slice()`** on Molecule `Bytes` fields (#03).
2. **Never identify cells by data shape alone** — always verify `load_cell_type_hash(...) == Some(EXPECTED_HASH)` (#22).
3. **Verify `output.type_().is_none()`** on plain CKB payment outputs (or exact expected UDT type script) (#02).
4. **Prevent payment sum double-counting** across multiple script instances/orders in one tx (#01).
5. **Always check `Ok(false)`** from boolean signature/proof verifiers (`if !verify(...)? { return Err(...); }`) (#18).
6. **Never trust unsigned witness fields** for payees, amounts, or terms (#19, #10).
7. **Bind signatures to spent `OutPoint` (or unique Type ID + nonce)** to prevent replay (#21).
8. **Pin `output_capacity >= input_capacity`** on permissionless state transitions (#07).
9. **Validate `since` metric/relative flags and reject `epoch` length `0` (`0/0`)**; read relative `since` from the *exact* `GroupInput` index (#09, #17, #20).
10. **Fail closed on `LengthNotEnough`** and write both **exploit tests (must fail with named error code)** and **honest control tests (must pass)** in `ckb-testtool` (#23, #13, #24).
