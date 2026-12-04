# Solidity-to-CKB Developer & Security Handbook

Written specifically for an experienced **Solidity / EVM hackathon winner** transitioning onto **Nervos CKB (Cell Model + RISC-V CKB-VM)** and **Fiber Network** in 48 hours.

---

## 1. The Solidity-to-CKB Rosetta Stone

| Concept | Ethereum / Solidity (Account Model) | Nervos CKB (Generalized UTXO / Cell Model) |
|---|---|---|
| **Mental Model** | Global mutable state machine (`msg.sender` calls contract functions that mutate storage). | **Off-chain transaction construction + On-chain pure verification.** CKB-VM never mutates state—it returns `0` (valid) or non-zero (rejected) for proposed input -> output Cell transitions. |
| **Where State Lives** | Inside contract storage slots (`mapping(address => uint256)`). | Inside individual **Cells**, each having 4 fields: `capacity` (CKB shannons), `data` (arbitrary bytes), `lock` (Lock Script), `type` (optional Type Script). |
| **Storage Cost / Rent** | One-time `SSTORE` gas fee. | **`1 CKB = 1 byte` of state capacity.** Minimum plain CKB cell = **61 CKB** (`8` capacity + `32` code_hash + `1` hash_type + `20` args). Minimum xUDT cell ≈ **142 CKB**. **Note:** CKB locked as capacity is *returned* when the cell is consumed/destroyed! |
| **Auth (`msg.sender`)** | Implicit `msg.sender` checked via `require(msg.sender == owner)`. | **Lock Script** guards *spending* inputs. **Reuse existing Lock Scripts** (Omnilock, JoyID, Secp256k1) instead of writing custom locks! |
| **Business Logic** | Contract methods (`mint()`, `issueBond()`). | **Type Script** runs on *both* inputs and outputs that bear that Type Script, enforcing valid state transitions. |
| **ERC-20 Token** | `IERC20` contract maintaining `balances` mapping. | **`xUDT`** (Extensible User-Defined Token). Users hold tokens in their own cells; `type.args` = issuer lock hash (`ccc.KnownScript.XUdt`). |
| **ERC-721 NFT** | `IERC721` contract maintaining `ownerOf`. | **Spore Protocol** (or custom Type ID cell). |
| **Upgrades / Proxies** | Transparent / UUPS Proxy (`delegatecall`). | **`Type ID`** (`hash_type: "type"`): deploys script code in a cell whose Type ID stays permanent even when the underlying RISC-V binary is upgraded. |
| **VM & Language** | EVM (Solidity / Yul). | **CKB-VM** (open **RISC-V** `riscv64imac-unknown-none-elf`, **`no_std` Rust** or C). **4 MB RAM limit**, ~500 KB max script binary size. |
| **Tests & Local Chain** | Foundry (`forge`) / Hardhat / Anvil. | `ckb-script-templates` + `ckb-testtool` (Rust unit tests) + `ckb-debugger` (cycle & trace profiler) + **`OffCKB`** (local devnet). |
| **Frontend / Backend SDK** | `viem` / `ethers.js` / `wagmi` / RainbowKit. | **`@ckb-ccc/connector-react`** (frontend) · **`@ckb-ccc/shell`** (Node.js) · **`@ckb-ccc/fiber`** (Fiber RPC). |
| **Events / Indexing** | `emit InvoiceSettled(...)` + The Graph. | Query live/historical Cells directly via **`client.findCellsByLock`** / **`client.findCellsByType`** (with optional `script` + `data` filters). |

---

## 2. Writing CKB Scripts in Rust (Key Mechanics)

### How Script Groups Execute
When a CKB transaction has 5 input cells and 3 output cells:
- CKB groups all inputs and outputs sharing the exact same **`(code_hash, hash_type, args)`** into **one Script Group** and executes that script **once per group**.
- Lock Scripts execute **only for inputs** (`Source::GroupInput`).
- Type Scripts execute for **both inputs and outputs** (`Source::GroupInput` and `Source::GroupOutput`, or `Source::Input` / `Source::Output` / `Source::CellDep` to inspect the entire transaction!).
- **Critical implication:** Your Type Script must handle **minting** (`GroupInput` empty, `GroupOutput` non-empty), **transfer/update** (both non-empty), and **burning** (`GroupInput` non-empty, `GroupOutput` empty)—or explicitly forbid burning/mutation!

### Essential Rules from `nervosnetwork/ckb-script-templates`
1. **Workspace Layout:** `contracts/*` compile to `no_std` RISC-V (`riscv64imac-unknown-none-elf`); `tests/*` compile to native `std` using `ckb-testtool`.
2. **Memory Allocator (4 MB Limit):** Every contract uses `ckb_std::default_alloc!(16384, 1258306, 64);` (static `.bss` heap; no custom linker script).
3. **`ckb-std` High-Level APIs:** Prefer `ckb_std::high_level::{load_script, load_cell_data, load_cell_lock_hash, load_cell_type_hash, load_cell_capacity, load_witness_args, QueryIter}` over raw syscalls.
4. **CRITICAL Molecule Build Flag:** For `molecule >= 0.8.0` / `ckb-gen-types >= 0.117.0`, `bytes` can emit unsupported RISC-V `A`-extension atomics unless `FULL_RUSTFLAGS` includes `-C passes=lower-atomic` (already handled by `ckb-script-templates`'s `Makefile`: `-C target-feature=+zba,+zbb,+zbc,+zbs -C passes=lower-atomic`).
5. **Binary Size Budget:** Keep scripts lean (< 100 KB ideal; warn > 400 KB; ~500 KB protocol limit). Put `ckb-hash` (`features = ["ckb-contract"]`, `default-features = false`) and `ckb-types` (`package = "ckb-gen-types"`, `default-features = false`).

### Annotated Example: `triple-entry-receipt-type` (Conceptual Pattern)
```rust
#![no_std]
#![cfg_attr(not(test), no_main)]

use ckb_std::{
    ckb_constants::Source,
    ckb_types::{bytes::Bytes, prelude::*},
    default_alloc, entry,
    high_level::{load_cell_data, load_cell_type_hash, QueryIter},
};

default_alloc!(16384, 1258306, 64);
entry!(program_entry);

#[repr(i8)]
enum Error {
    IndexOutOfBound = 1,
    ItemMissing,
    LengthNotEnough,
    Encoding,
    // Custom business error codes (always use distinct named codes, never generic panics!)
    ImmutableReceiptCannotBeUpdatedOrBurned = 10,
    InvalidReceiptLength = 11,
    ZeroAmountNotAllowed = 12,
    MissingAttestationWitness = 13,
}

pub fn program_entry() -> i8 {
    match main() {
        Ok(()) => 0,
        Err(e) => e as i8,
    }
}

fn main() -> Result<(), Error> {
    // 1. Append-only rule: forbid spending/updating/burning existing receipts of this type group
    let input_count = QueryIter::new(load_cell_type_hash, Source::GroupInput).count();
    if input_count > 0 {
        return Err(Error::ImmutableReceiptCannotBeUpdatedOrBurned);
    }

    // 2. Validate every newly minted receipt in GroupOutput
    for data in QueryIter::new(load_cell_data, Source::GroupOutput) {
        if data.len() != 137 {
            return Err(Error::InvalidReceiptLength);
        }
        // Parse usd_cents (bytes 121..129) and ensure > 0
        let usd_cents = u64::from_le_bytes(data[121..129].try_into().unwrap());
        if usd_cents == 0 {
            return Err(Error::ZeroAmountNotAllowed);
        }
    }

    // 3. Verify orchestrator / HK desk attestation signature over ALL GroupOutput hashes
    //    (Using WitnessArgs.output_type().to_opt(), .raw_data() — NEVER .as_slice()!)
    Ok(())
}
```

---

## 3. CKB Security Mastery: All 24 Bug Classes (`LusoCryptoLabs/ckb-script-pitfalls`)

Source: `https://github.com/LusoCryptoLabs/ckb-script-pitfalls` & `https://talk.nervos.org/t/before-mainnet-20-questions-and-24-ckb-script-bug-classes/11397`.

> **Core Review Rule:** Every security fix MUST have 3 tests: (1) Exploit tx accepted on vulnerable code -> (2) Exploit tx **rejected with a named error code** on fixed code -> (3) Honest control tx still accepted!

### Complete Catalog of All 24 CKB Script Bug Classes

| # | Bug Class Name | Mechanism / What Goes Wrong | Prevention / Fix |
|---|---|---|---|
| **01** | **A payment sum is safe only against itself** | Checking `"sum of outputs to lock L >= X"` lets one payment satisfy **two** input script instances (or two orders) in the same tx! | Bind payments 1-to-1 by index/order ID, or sum *all* required debts across all matching inputs (`Sum(required) <= Sum(paid)`). |
| **02** | **A typed output meets the capacity** | A payment output has the required CKB capacity, **but carries a hostile Type Script** that prevents the payee from ever spending it. | Always verify `output.type_().is_none()` on CKB payment outputs (or require the exact expected UDT Type Script). |
| **03** | **A truncated compare fails open** | Comparing 20-byte vs 32-byte slices, or Molecule `.as_slice()` (includes 4-byte length header) vs `.raw_data()` causes an inequality guard to never trigger (or equality check to fail). | Always use `.raw_data()` on Molecule `Bytes` and enforce exact byte lengths before comparing. |
| **04** | **A new cell's lock is not pinned** | Allowing anyone to create a registry/ID cell without pinning its `lock` lets an attacker lock it with an unspendable lock and freeze that ID range forever. | Pin the permitted `lock` (or `type_id` ownership rules) on newly created state cells. |
| **05** | **The sentinel is a cell too** | Treating `"id == 0"` as a special root sentinel allows recycling/minting another `"id == 0"` cell if uniqueness isn't enforced. | Enforce strict Type ID / unique ID generation and never rely on magic zero sentinels without uniqueness checks. |
| **06** | **A commitment is public the moment it lands** | Putting a reveal commitment on-chain allows a mempool attacker to copy the 32 bytes, mature their own cell on the same clock, and front-run the reveal. | Bind commitments to the committer's `lock_hash` or unique `out_point` / `type_id`. |
| **07** | **Capacity is unguarded on permissionless actions** | Pinning every byte of `data` on a permissionless state transition while leaving `capacity` unchecked allows strangers to drain excess CKB rent from the cell. | Require `output_capacity >= input_capacity` (or exact capacity preservation) on permissionless actions. |
| **08** | **A deposit paid back to the wrong side** | During settlement/swap, a buyer paid the seller using the seller's *own* listing deposit cell. | Explicitly separate escrow/deposit accounting from buyer payment inputs and enforce net balance change per party. |
| **09** | **`since` flags** | Top byte of `since` holds metric (`0x40` = timestamp, `0x00` = block, `0x20` = epoch) and relative bit (`0x80` -> `0xC0` relative time). Mixing incomparable `since` formats causes broken comparisons. | Mask and validate exact `since` flags (`metric` + `relative` bits) before comparing values. |
| **10** | **Witnesses by output index** | Reading an output's witness via `Source::Input` indexing breaks or opens exploits when input/output counts or ordering aren't pinned. | Pin exact witness/output pairing or read witnesses aligned to the same `Source::GroupInput` / `Source::GroupOutput` indices. |
| **11** | **`QueryIter` panics** | `QueryIter` unwraps/panics on malformed cells or `SysError`, failing closed with a generic panic code instead of the script's explicit error code. | Iterate explicitly with bounded indices and handle `SysError` cleanly with named error variants. |
| **12** | **Comments are the specification** | Code comments promise invariants (e.g., `"roughly equal"` or `"only owner"`) that the implementation never actually checks. | Audit every comment against actual assertions; enforce strict bounds. |
| **13** | **Examples are not properties** | Hand-picked unit test examples miss boundary combinations (e.g., 171 example tests missed a hole found by a 225-point grid!). | Write property/grid/mutation tests covering edge counts, zero amounts, max values, and guard inversions. |
| **14** | **A child cell buys its own future** | Permissionless renewal allowed a child sub-name cell to extend its expiry past its parent's transfer of ownership. | Tie child renewal authorization to the current parent cell via `cell_deps` + parent epoch/nonce. |
| **15** | **A lock anyone can open is an owner key** | A token/vault owned by a protocol's delegating lock can be spent/minted by *anyone* who invokes that protocol! | Never grant mint/admin authority to a shared delegating lock; verify explicit owner signatures or Type Script state transitions. |
| **16** | **An allowance anyone can claim** | Summing allowances across cells created freely by anyone allows an attacker to inject negative/canceling or fake allowance cells. | Authenticate allowance cells by their **verified Type Script hash** and issuer lock, never untrusted cells. |
| **17** | **An epoch `since` fraction compares unnormalized** | An epoch `since` value with length `0` (`epoch + 0/0`) compares equal to a real boundary (`epoch + i/l`) and unlocks funds early! | Reject `length == 0` in epoch rational `since` fields (or require `length > 0 && index < length`). |
| **18** | **A verifier's answer is not read** | A signature/proof verification helper returns `Result<bool, Err>`, and the caller uses `verify(...)?` without checking whether the `Ok(bool)` value is `true`! | Always check `if !verify(...)? { return Err(...); }`! |
| **19** | **A payee read from a witness nobody signs** | Reading payee address, amount, or terms from an *unsigned* field in `WitnessArgs` lets any transaction relayer swap the payee to themselves. | Sign the entire output/tx sighash, or store immutable terms in Cell `data` / `args` / signed `WitnessArgs` covered by the signature. |
| **20** | **A relative `since` read from another input** | Relative `since` proves the age of *its own* input; reading `since` from `Source::Input[0]` lets an attacker attach one old dummy cell at index 0 to unlock a brand-new cell! | Read `load_input_since(idx, Source::GroupInput)` for the *exact* input cell being guarded. |
| **21** | **A signed message that works twice** | A signature over `(recipient, amount)` without binding the specific spent `OutPoint` (tx_hash + index) can be replayed on the user's *next* cell! | Always include the input `OutPoint` (or unique cell `Type ID` + monotonic nonce) in the signed digest. |
| **22** | **A cell found by its shape** | Recognizing a receipt/oracle cell by its `data.len()` or byte prefix lets **anyone** create a fake cell with matching bytes! | **Always verify `load_cell_type_hash(...) == Some(EXPECTED_TYPE_HASH)`** (never trust data layout alone). |
| **23** | **A read cut short is used anyway** | Loading syscall data into a fixed buffer returns `SysError::LengthNotEnough(actual_len)` while still partially filling the buffer; ignoring the error reads truncated data! | Never swallow `LengthNotEnough`; use dynamic `ckb_std::high_level` loaders or fail closed on `LengthNotEnough`. |
| **24** | **The largest honest input** | Cloning/allocating large witnesses repeatedly inside loops exhausts the 4 MB CKB-VM heap (`-1` OOM) on valid large transactions. | Stream/borrow slices, bound input/output counts, and benchmark worst-case honest transactions in `ckb-debugger`. |

### Compact Pre-Mainnet 20-Question Checklist (`BEFORE-MAINNET.md`)
- **Money (Q1–Q5):** Who can move cells besides owner (#15)? Per-cell vs double-counted sums (#01)? Hostile output type scripts (#02)? Capacity theft (#07)? Permanently unspendable states?
- **Proofs, Signatures & Time (Q6–Q9):** Read `Ok(false)` (#18)? Signed vs relayer-mutable witness bytes (#19/#10)? Per-input `since` & non-zero epoch denominator (#09/#17/#20)? Signature replay across cells/chains (#21)?
- **Script Trust & Limits (Q10–Q13):** Type script identity vs data shape (#22)? Fail-open `.raw_data()` length checks (#03)? `LengthNotEnough` handling (#23)? Max honest tx heap/cycles in `ckb-debugger` (#24)?
- **Operations & Testing (Q14–Q20):** Type ID upgrade key governance? External script dependencies? User exit if backend stops? Mutation-test every guard (#13)? Multi-day testnet run + reproducible Docker builds? Independent review? Incident response contact?

---

## 4. `@ckb-ccc/*` & Fiber Network Developer Cheat Sheet

### Package Map & Mandatory Config (`@ckb-ccc/*`)
- **Frontend React / Next.js:** `import { ccc } from "@ckb-ccc/connector-react"`
  - Wrap app in `<ccc.Provider name="App" icon="/icon.png">` inside a **`"use client"`** component!
  - Hooks: `const { open, disconnect, wallet, signerInfo } = ccc.useCcc();` and `const signer = ccc.useSigner();` (always guard `if (!signer) return`).
- **Node.js Backend / Scripts:** `import { ccc } from "@ckb-ccc/shell"` (ESM-only!)
- **Fiber RPC SDK:** `import { FiberSDK } from "@ckb-ccc/fiber"` (`new FiberSDK({ endpoint: "http://127.0.0.1:8227" })`)
- **Mandatory TypeScript / Node Settings:**
  - `"type": "module"` in `package.json`
  - `"moduleResolution": "bundler"` in `tsconfig.json` (using `node`/`classic` breaks `ccc` exports!)
  - Never pass floats to `ccc.fixedPointFrom` — pass strings (`ccc.fixedPointFrom("100.5")`). `1 CKB = 10^8 Shannons`.
  - Never call `new ccc.Transaction()` — always use `ccc.Transaction.from(...)`.

### Canonical CKB Transaction Order (Strict!)
```ts
import { ccc } from "@ckb-ccc/shell";

const clientOwner = ccc.ClientPublicTestnet.open();
const client = clientOwner.value;
const signer = new ccc.SignerCkbPrivateKey(client, process.env.CKB_PRIVATE_KEY!); // 64 hex chars
await signer.connect();

const { script: recipientLock } = await ccc.Address.fromString("ckt1...", client);
const tx = ccc.Transaction.from({
  outputs: [{ capacity: ccc.fixedPointFrom("100"), lock: recipientLock }],
});

// 1. Add cell deps for any non-lock known scripts (e.g., XUdt) or custom scripts
await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
// 2. Complete capacity inputs BEFORE fee calculation!
await tx.completeInputsByCapacity(signer);
// 3. Calculate fee (omit fee rate for automatic network rate, or >= 1000n, 2000n recommended)
await tx.completeFeeBy(signer);
// 4. Sign & broadcast
const txHash = await signer.sendTransaction(tx);
await signer.client.waitTransaction(txHash, 1);
await clientOwner.dispose();
```

### Fiber Version Strategy: `v0.10.1` vs `v0.11.0-rc1`

| Dimension | `fnn v0.10.1` (**Recommended for 4-Day MVP**) | `fnn v0.11.0-rc1` (Pre-release, Nov 27, 2026) |
|---|---|---|
| **Stability & Public Nodes** | **Production testnet standard.** Compatible with `bottle` & `bracer` public nodes and `@ckb-ccc/fiber`. | **RC / Not for mainnet.** DB epoch `20261113000001` irreversible; RPCs may shift between RCs. |
| **Channel Protocol** | Supports V2 channels (default) and connects cleanly to testnet peers. | **V1 completely removed**; `CHANNEL_V2` required; `v0.10.1` cannot decode `v0.11.0-rc1` Hosted LSP invoices! |
| **Best Role in Hackathon** | Power your **core Merchant <-> Hub <-> HK Desk RUSD Hold Invoices & Micro-Repayments** cleanly on Days 1–4. | Optional **Days 6–8 bonus** on an isolated branch/instance to showcase non-custodial Mobile LSP (`fiber-lsp-sdk`). |

### Exact Verified CKB & Fiber Testnet Constants
- **CKB Testnet RPC:** `https://testnet.ckbapp.dev/` (`ckt...` addresses)
- **CKB Testnet Explorer:** `https://explorer.nervos.org/aggron`
- **Testnet RUSD Type Script (`8` display decimals; `100000000` = `1 RUSD`, `2000000000` = `20 RUSD` public relay min):**
  ```json
  {
    "code_hash": "0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a",
    "hash_type": "type",
    "args": "0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b"
  }
  ```
- **Fiber V2 Channel CKB Reserves (per participant!):**
  - Native CKB channel: **100 CKB** (`99 CKB` commitment cell + `1 CKB` shutdown fee)
  - RUSD UDT channel: **181 CKB** reserve per side (separate from RUSD funding!)
- **Testnet Faucets:**
  - CKB: `https://faucet.nervos.org`
  - RUSD: `https://testnet0815.stablepp.xyz/faucet`
  - cWBTC: `https://faucet-cwbtc.ckb.dev`
- **Public Testnet Fiber Nodes (min `500 CKB` or `20 RUSD`):**
  - `fiber-testnet-public-bottle`: `02b6d4e3ab86a2ca2fad6fae0ecb2e1e559e0b911939872a90abdda6d20302be71` · TCP `/dns4/bottle.fiber.channel/tcp/8119/p2p/QmXen3eUHhywmutEzydCsW4hXBoeVmdET2FJvMX69XJ1Eo` · WSS `/dns4/bottle.fiber.channel/tcp/443/wss/p2p/QmXen3eUHhywmutEzydCsW4hXBoeVmdET2FJvMX69XJ1Eo`
  - `fiber-testnet-public-bracer`: `0291a6576bd5a94bd74b27080a48340875338fff9f6d6361fe6b8db8d0d1912fcc` · TCP `/dns4/bracer.fiber.channel/tcp/8119/p2p/QmbKyzq9qUmymW2Gi8Zq7kKVpPiNA1XUJ6uMvsUC4F3p89` · WSS `/dns4/bracer.fiber.channel/tcp/443/wss/p2p/QmbKyzq9qUmymW2Gi8Zq7kKVpPiNA1XUJ6uMvsUC4F3p89`
- **Default Fiber Node Ports:** JSON-RPC `http://127.0.0.1:8227`, P2P `8228`. *(Note: Binding RPC to `0.0.0.0` or public IP enforces mandatory Biscuit Bearer Auth!)*
- **Critical Testnet Currency Flag:** Always pass `--currency Fibt` (or `"Fibt"`) on Testnet (`Fibb` is Mainnet). `send_payment` is **asynchronous** (`Created` / `Inflight`) — always poll `get_payment` until `Success` or `Failed` (or wait for Hold Invoice settlement).

### Fiber Hold Invoice Flow (`@ckb-ccc/fiber` + JSON-RPC)
```ts
import crypto from "node:crypto";
import { FiberSDK } from "@ckb-ccc/fiber";

const senderSdk = new FiberSDK({ endpoint: "http://127.0.0.1:8227" });
const deskSdk = new FiberSDK({ endpoint: "http://127.0.0.1:8229" });

// 1. HK Settlement Desk generates preimage & payment_hash (keep preimage secret until bank proof!)
const preimage = `0x${crypto.randomBytes(32).toString("hex")}`;
const paymentHash = `0x${crypto.createHash("sha256").update(Buffer.from(preimage.slice(2), "hex")).digest("hex")}`;

// 2. Desk creates a HOLD invoice (pass payment_hash instead of payment_preimage)
const { invoice_address } = await deskSdk.newInvoice({
  amount: "0x5f5e100", // 1.00000000 RUSD (100_000_000 in hex)
  currency: "Fibt",
  payment_hash: paymentHash,
  description: `invoice:${invoiceHash}`,
  expiry: "0xe10", // 3600s
  udt_type_script: RUSD_TESTNET_TYPE_SCRIPT,
});

// 3. Merchant / Hub sends conditional TLC payment (funds stay locked Inflight!)
await senderSdk.sendPayment({ invoice: invoice_address });

// 4. After HK/China bank payout confirms, Desk settles the Hold Invoice with preimage:
await deskSdk.settleInvoice({ payment_hash: paymentHash, payment_preimage: preimage });

// 5. Verify final settlement on sender node:
const status = await senderSdk.getPayment({ payment_hash: paymentHash }); // -> "Success"
```
