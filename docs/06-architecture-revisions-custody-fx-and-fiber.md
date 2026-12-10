# 06 — Architecture Revisions: Custody, FX, Settlement & Where Fiber Is Load-Bearing

**Last Updated:** 2026-12-10
**Supersedes / corrects:** `docs/02-system-architecture-and-china-rails.md` and the "Closed-Loop End-to-End Architecture" blueprint
**Status:** Decisions from engineering review — framing + a few mechanism fixes. **No loop was deleted; the four loops stand.** What changed is how we *describe* custody and FX, and a handful of mechanisms that were technically wrong or oversold.

> TL;DR — The plumbing mostly holds. The *story* around it needed correcting. The biggest single fix: **drop "non-custodial."** This is custodial at the regulated fiat edges (unavoidable) and *can* be trust-minimized only in the crypto core — and only if we make two specific choices (merchant self-custody + on-chain bond waterfall). Everything else below is downstream of getting that honest.

---

## 1. Custody — the throughline fix

### What the old doc said
> "a single **non-custodial** operating system"

### What it should say
SilkRail is **custodial at the regulated fiat edges** (unavoidable — that is what the licenses are for) and **trust-minimized in the crypto core only if we choose to be.**

The moment KES or USD touches a bank account, a licensed party custodies it. Fonbnk custodies the shillings; the HK desk custodies the dollars. No fiat-in/fiat-out product is "non-custodial" end to end — anyone claiming otherwise is wrong.

### Where custody actually sits

| Segment | Today | Can it be trust-minimized? |
| :--- | :--- | :--- |
| KES → USDC (Fonbnk) | Custodial (Fonbnk) | **No** — regulated edge |
| USDC held on Base | Custodial (SilkRail relayer) | No, while we are the relayer |
| sUSD issuance | Custodial (**we are the issuer**) | **Yes — stop issuing. Use RUSD on mainnet** |
| Merchant's sUSD balance | Custodial (hub funds/controls the channel) | **Yes — merchant self-custodies their node key** |
| Merchant → supplier hold invoice | Trust-minimized (HTLC), modulo the oracle | Mostly, see §5 |
| Bond principal / BondShares | Custodial (hub does the split off-chain) | **Yes — settle the waterfall on-chain via the type script** |
| USD → China (HK desk) | Custodial (licensed desk) | **No** — regulated edge |

### The claim we are allowed to make
> "SilkRail never has unilateral control over merchant working capital or investor principal — those live in self-custodied Fiber channels and script-enforced CKB cells. SilkRail only operates the fiat ramps, which are custodied by licensed partners."

This is true **only if** (a) merchants hold their own node keys and (b) the bond waterfall is enforced by the Rust type script, not the hub ledger. Neither is true in the old doc. They are the roadmap items that *earn* the custody claim.

---

## 2. sUSD — a testnet stand-in, not a "backed stablecoin"

### What the old doc said
> "1:1 Backed CKB sUSD xUDT"

### What it should say
**On testnet, sUSD IS a stablecoin** — a USD-denominated xUDT, functionally identical to testnet RUSD (testnet stablecoins are never backed by real reserves; they are representations). Demo it as such: *"SilkRail's testnet USD stablecoin, 1:1 USD-denominated, custodially backed by incoming Base Sepolia USDC, swappable to RUSD on mainnet."*

The only claims to retire are **"non-custodial"** and any implication of a **trustless / audited / proof-of-reserve** backing. Saying it is **custodially backed 1:1** is accurate (there is a real 1:1 relationship to the USDC the relayer received); saying it is a *"1:1 backed non-custodial stablecoin"* is a production/regulatory claim that is false and makes us an unlicensed issuer on paper. On mainnet we whitelist RUSD and **issue nothing ourselves**, which removes SilkRail as the issuer entirely.

**Fix is framing, not code.** We already keep RUSD pre-configured for "1-line mainnet parity." Make that the headline: **on mainnet we whitelist RUSD and issue nothing ourselves** — which removes SilkRail as the issuer and kills the custodial-issuance problem for real.

### Decimals correction (real bug risk)
"1:1" is true only in **dollar value**, not base units. USDC is 6-decimal; sUSD display is 8-decimal:

```
$1 = 1_000_000 USDC base units  →  100_000_000 sUSD base units   (× 100 scalar)
```

Write the conversion as an **explicit scalar with a unit test**, never as "1:1". This is exactly where a silent 100× bug lands (see AGENTS.md Shannon/`fixedPointFrom` rules).

---

## 3. What the CKB/Fiber layer actually carries (the round-trip truth)

The **value-bearing asset is USDC on Base, the entire time.** sUSD on CKB is a *claim* against USDC we hold. On the payout leg the HK desk cannot redeem a random xUDT — so what actually happens is: **burn sUSD → release the USDC we were holding on Base → send that USDC to the HK partner → partner does USDC→USD.**

So CKB/Fiber carries: the **settlement coordination** (hold invoice), the **credit data** (receipt cells), and the **bond market**. It does **not** carry the dollars. That round-trip is a *forced* detour (Force Bridge is dead; no EVM→CKB bridge exists), so it is defensible — **but we must not imply dollars "move onto CKB." A claim does, reconciled against Base at the off-ramp.**

---

## 4. FX & the China end — corrected

### What the old framing implied
Two FX crossings, including "USD→CNY at the supplier's China bank," and an "off-ramp" at the China end.

### What is actually true
**SilkRail performs exactly ONE FX: KES→USD at Fonbnk.** Everything after is USD→USD. The stablecoin→USD step in HK is a **par redemption, not a conversion.**

```
KES ─[FX #1: Fonbnk]→ USD ─[stays USD, par]→ USD ─[USD wire via HK]→ USD
  Nairobi                Base→CKB→HK desk      HK bank   CHATS/SWIFT    supplier's
                        (USDC→USD redemption,                          Mainland USD
                         NOT an FX)                                    account 外汇账户
```

**There is only ONE off-ramp (crypto → fiat), and it is in Hong Kong. We never off-ramp crypto at the China end — by design.** What enters China is a **plain USD bank wire** (TradFi, CHATS/SWIFT) carrying trade documents. No token, no USDC, no stablecoin ever touches a Chinese bank — that is precisely what avoids the 冻卡 (account-freeze) problem.

- **USD → RMB (结汇) is optional, downstream, and the supplier's choice** — a normal fiat FX at *their* bank, outside our rails. Many electronics exporters keep USD. 
- **Rail B** (SWIFT to a USD 外汇账户) = pure USD delivery, no conversion at all.
- **Rail A**, *if* the supplier wants RMB delivered, does USD→RMB inside the XTransfer/LianLian rail — still TradFi FX, the supplier's economic choice, not a cost we eat.

### Hong Kong is mandatory, and why
Mainland China prohibits crypto→RMB. So crypto **must** become clean USD *before* the border (in HK), and only licensed bank money crosses into China. HK is the USD clearing hub (HKMA USD CHATS). This part of the old doc was correct — we just clarified that the crypto off-ramp is a single HK event, not a China-side one.

### Economics note
Because we cross FX only once, the margin story is cleaner than first assumed. Rail B has to beat **one** spread (Fonbnk KES→USD). Watch that the 1.0–1.5% settlement margin survives the real Fonbnk on-ramp spread + HK desk fees — that, not the architecture, is what would kill the product.

---

## 5. Settlement mechanism fixes

### 5.1 Hold invoice must not span a slow bank leg
A **multi-hop HTLC** (`merchant → hub → hk-desk`) held `Inflight` until a bank settlement confirms locks channel liquidity across *every* hop for the full duration and risks timeout-driven force-closes.

- **Rail A (CHATS, ~15–90 min):** a hold invoice *might* survive.
- **Rail B (SWIFT, hours–days):** a held HTLC is **not viable.**

**Fix:** decouple. Settle sUSD into `hk-desk` custody **immediately**, then run the bank payout **asynchronously** under our own refund/escrow logic. Do not keep a multi-hop HTLC pending across the bank leg.

### 5.2 "Cryptographic settlement proof" is overstated
`bankProofHash = sha256(transfer_id + ref + invoiceHash)` is a hash of **strings the desk types in.** It proves the desk *asserted* a payment, not that money moved. Atomicity reduces to *"hk-desk is an honest oracle,"* and hk-desk is us. Call it a **trusted oracle attestation**, not cryptographic proof. Operational risk: if hk-desk dies after pulling sUSD inflight but before `settle`/`cancel`, merchant funds are stuck until HTLC timeout.

### 5.3 Receipt-cell double-count / replay (security)
`V_90` summed from `TripleEntryReceiptCell` `cell_deps` is open to a merchant referencing the **same receipt cells across multiple `MerchantBondCell`s.** Off-chain "dedupe by paymentHash" does **not** bind the on-chain script. **Bind each receipt to an OutPoint/nonce so it can back at most one live bond** (AGENTS.md pitfalls #01, #21). This is the finding most likely to be exploited in review.

### 5.4 "Real-time investor yield" is an accrual, not a payment
Per-checkout on-chain payouts would be catastrophic UTXO churn, so the sweep split is an **off-chain hub ledger accrual, settled on-chain per cycle.** Reframe: "accrues in real time, settles on-chain each cycle" — not "streamed continuously" as on-chain payments.

---

## 6. Where Fiber is actually load-bearing

For **moving money**, Fiber is not strictly required — the value lives as USDC on Base and settles through banks. Be honest about this, because it is a *Fiber* hackathon and judges probe here.

- **Decorative (a DB would do):** buyer→merchant credit; and note the **credit/bond/receipt layer is CKB L1, not Fiber** (don't conflate the two).
- **Load-bearing (Fiber earns its place):**
  1. **The cross-border hold invoice** — conditional, timeout-refundable settlement a Postgres row can't give.
  2. *(If built)* an **inter-merchant sUSD economy** — value circulating off-chain between merchants/suppliers before touching fiat. This is what Fiber is *for*; building it makes our Fiber usage unquestionably real.

**Action:** make Fiber load-bearing somewhere honest (the hold invoice, ideally inter-merchant circulation). The failure mode is a judge seeing Fiber as a bolt-on.

---

## 7. Node topology — who runs what (the custody fork)

Running **all** nodes ourselves (current demo: `:8227/:8229/:8231` all ours) abstracts away merchant key-management and ops (great UX) — but it **collapses the two things that justified Fiber/CKB**: self-custody and trust-minimized settlement. You cannot be trustless with yourself; a hold invoice between two nodes we both control is theater.

| Model | UX | Custody | Is Fiber real? |
| :--- | :--- | :--- | :--- |
| All nodes ours | Best | Fully custodial (us) | Cosmetic |
| **Hybrid: we run hub + hk-desk, merchant self-custodies their node key** | Good | Merchant owns funds | **Yes** — merchant↔hub is a real boundary |
| Everyone self-hosts | Worst | Fully self-custodied | Yes, but unrealistic for shopkeepers |

**Target = Hybrid.** Hub and hk-desk are legitimately ours (infrastructure). The thing that matters is the **merchant node's key**: we can host the process as long as the *key* is the merchant's (or threshold-shared). That single boundary makes the hold invoice a genuine escrow and keeps "merchant funds self-custodied" true.

**Hackathon stance:** run all three on stage so the demo works, but architect the merchant node so key custody *can* move to the merchant, and say so on a roadmap slide. **Do not run everyone's node while claiming non-custodial/trustless.** Pick the model, name it (custodial wallet vs. self-custody — both legitimate, like Coinbase vs. a hardware wallet), and make the Fiber claims match what shipped.

---

## 8. Change log (one line each)

1. "Non-custodial" → **custodial at fiat edges, trust-minimized core (conditional on §1 choices)**.
2. sUSD **is** a testnet stablecoin (fine to demo as one) → retire only **"non-custodial"** / trustless-reserve claims; say **custodially backed 1:1**; issue nothing on mainnet (swap to RUSD).
3. Decimals: "1:1" → **explicit ×100 base-unit scalar + unit test**.
4. Clarified: **value lives on Base; CKB/Fiber carries a claim**, not dollars.
5. FX: "two crossings / China-side off-ramp" → **one FX (KES→USD); single crypto off-ramp in HK; China gets a plain USD wire**.
6. Hold invoice: **decouple from slow bank legs** (esp. SWIFT); settle into hk-desk custody, pay out async.
7. "Cryptographic settlement proof" → **trusted oracle attestation**.
8. Receipt cells: **bind OutPoint/nonce** against double-counting across bonds.
9. "Real-time streamed yield" → **real-time accrual, on-chain per-cycle settlement**.
10. Fiber: named **where it is load-bearing vs. decorative**; target a **hybrid node topology** with merchant self-custody.
