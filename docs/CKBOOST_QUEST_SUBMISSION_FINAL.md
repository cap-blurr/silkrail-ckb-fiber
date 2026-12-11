# SilkRail: CKBoost Quest Submission (Updated End-to-End Closed-Loop Edition — Zero Backticks)

---

## 1. Team update (social)
**Team members:** Wambugu and Cecilia Mulandi

- **Wambugu (Product Architecture, Business Development, Go-To-Market & Full-Stack TypeScript):** Leads overall system architecture, merchant discovery interviews (Nairobi Luthuli/Moi Ave and Mombasa importers), go-to-market strategy, corridor partner scoping (Fonbnk, Qadi, and Hong Kong–Mainland settlement rails), and TypeScript client/orchestration engineering. Drawing on a background in Solidity smart-contract engineering and TypeScript full-stack development, he owns the Next.js merchant/investor interface, GLM-5.3-Flash invoice pipeline, credit-scoring and revenue-waterfall logic, and end-to-end UX abstraction so non-crypto merchants never face blockchain complexity.
- **Cecilia Mulandi (CKB & Fiber Network Lead Engineer):** Serves as our Nervos CKB and Fiber Network technical specialist. She brings deep fluency in the CKB Cell model, Rust CKB-VM script design, CCC SDK integration, and Fiber payment-channel architecture — owning the on-chain TripleEntryReceiptCell and MerchantBondCell Type Scripts, UTXO contention-free BondShare basket design, CKB security hardening against LusoCryptoLabs script pitfalls, and the 3-node Fiber Network v0.10.1 Hold Invoice escrow and sub-second micro-coupon streaming setup.

**How our skills complement one another:**
Building a winning real-world trade-finance product on CKB requires bridging two gaps that usually trip up single-discipline teams: translating real merchant pain into a commercial product, and avoiding EVM-style mental-model mistakes on CKB's UTXO Cell architecture. Wambugu anchors the commercial reality — user validation, unit economics, GTM distribution, and clean TypeScript product delivery — while Cecilia anchors deep CKB-native and Fiber-native execution on-chain and across payment channels. Together, we move fast across both business execution and protocol-level rigor without leaving either side underbuilt.

---

## 2. Team name (social)
SilkRail

---

## 3. Project overview (social)
SilkRail is a closed-loop cross-border trade-settlement and working-capital network for African electronics importers, their Chinese suppliers, and global yield investors, built on Fiber Network and Nervos CKB. Everything begins at the merchant's on-ramp checkout: when a customer buys electronics locally, the merchant triggers an instant M-Pesa STK Push prompt in Kenya (via Fonbnk) or local NGN bank transfer in Nigeria (via Qadi) that flows through a 4-step bridge into a USD-pegged CKB stablecoin inside the merchant's Fiber Network channel. When restocking from China, the merchant uploads their supplier's bilingual proforma to our GLM-5.3-Flash AI customs engine and settles the supplier in compliant USD routed through Hong Kong directly into the supplier's Hong Kong virtual corporate USD account (XTransfer / LianLian) or Mainland Chinese corporate USD foreign-exchange account.

SilkRail serves three connected participants: (1) Kenyan and Nigerian electronics importers, who protect daily sales in Fiber USD, clear Chinese supplier invoices in same-day USD, and build an automated on-chain credit profile scoring how fast they turn bought stock into cash; (2) Shenzhen and Guangzhou exporters, who receive clean, invoice-matched USD with zero Mainland account-freeze risk; and (3) retail and institutional investors, who fund short-term working-capital bonds (individually or in diversified 20–50 merchant pools) and receive real-time principal and yield automatically deducted on Fiber every time the merchant makes a customer checkout sale.

---

## 4. Problem or pain point (content)
African electronics importers (e.g., Nairobi's Luthuli and Moi Avenue, Mombasa wholesale hubs, and Lagos Computer Village) importing \$25k–\$250k/month on tight 10–15% gross margins face four compounding operational bottlenecks:

1. **Local currency bleed and slow, expensive supplier wires:** Cash collected via M-Pesa tills or NGN bank accounts loses value to KES/NGN FX volatility while accumulating for the next shipment, and traditional SWIFT wires take 2–5 business days while costing 3–7% in FX spreads and correspondent bank deductions.
2. **Frozen Chinese supplier bank accounts:** Importers who bypass banks using informal WhatsApp USDT or third-party Alipay/RMB brokers routinely trigger Mainland China anti-fraud bank freezes (冻卡) because funds bypass SAFE trade verification, stalling shipments for weeks.
3. **Unbankable cash-flow and invisible inventory velocity:** Even when a shop turns \$30,000 of iPhones into cash in 12 days, that proof is fragmented across M-Pesa statements, paper receipts, and WhatsApp chats. Commercial banks reject them for lack of collateral, forcing profitable merchants into 25–40%+ APR informal shylock loans.
4. **Manual bilingual invoice and SAFE three-way-match errors:** Shenzhen proformas arrive as messy Chinese/English WhatsApp images or PDFs; manual HS-code errors or \$20 correspondent short-payments break Mainland China's three-way trade matching (wire + commercial invoice + customs declaration), delaying customs clearance and USD release.

---

## 5. Value proposition
Merchants convert local M-Pesa and bank checkouts straight into Fiber Network USD stablecoins, pay Mainland Chinese suppliers in compliant USD via Hong Kong in minutes instead of days (saving 2–4% per cycle with zero card-freeze risk), and automatically turn verified stock-to-cash velocity into affordable short-term working-capital bonds. Investors earn real-time, cash-flow-backed USD yield deducted automatically at checkout as financed inventory sells, while SilkRail earns recurring settlement spreads, facilitation fees, and a share of bond interest income.

---

## 6. Target audience
- **Primary (beachhead):** Independent wholesale and retail smartphone, laptop, and solar-electronics importers in Nairobi and Mombasa (expanding to Lagos Computer Village and wider East/West Africa) importing \$25k–\$250k/month on 10–15% margins who need daily FX protection, fast China settlement, and inventory restocking capital.
- **Counterparties:** Shenzhen (Huaqiangbei) and Guangzhou manufacturers and export agents who receive USD via Hong Kong virtual corporate accounts (XTransfer, LianLian Global, PingPong) or Mainland corporate USD foreign-exchange accounts under SAFE 1039 Market Procurement and 0110 General Trade rules.
- **Capital providers:** Retail and diaspora investors (\$50–\$5,000) seeking transparent, real-time USD yield, and private-credit or fintech treasury desks (\$10k–\$250k+) seeking short-duration (30–60 day), diversified SME trade-finance baskets.
- **Not our user:** Consumer P2P remittance users, multinationals with tier-1 bank letters of credit, speculative token farmers, and anyone attempting raw crypto off-ramps into Mainland China personal bank cards (which SilkRail strictly blocks).

---

## 7. Market research and size
- **Research:** 5 structured discovery interviews with active electronics and iPhone importers in Nairobi (Luthuli Ave, Moi Ave, Kilimani/Lavington) and Mombasa, documenting real M-Pesa-to-supplier workflows, FX losses, supplier freeze incidents, stock-to-cash turnaround cycles, and informal borrowing rates; paired with regulatory and desk research on Hong Kong–Mainland SAFE settlement and Africa–China trade finance.
- **TAM:** ~\$170B/yr China-to-Africa merchandise trade payment flow + ~\$80B–\$120B/yr African SME trade-finance gap (AfDB estimate), bounding the combined cross-border settlement and working-capital market.
- **SAM:** ~\$4B–\$7B/yr. China-sourced smartphones, laptops, and consumer electronics imported across our target corridors (Kenya, Nigeria, Uganda, Tanzania), representing ~10–15% of their ~\$40B–\$50B/yr Chinese imports plus associated 30–60 day inventory financing cycles.
- **SOM:** ~\$1.08B/yr checkout-to-supplier settlement volume and ~\$18M–\$27M/yr annual protocol revenue within 2–3 years from our initial dense trading hubs (Nairobi CBD, Mombasa, Lagos Computer Village):
  - Active high-frequency electronics wholesalers in beachhead hubs: ~3,000–5,000
  - Onboarded in 2–3 years (~30–40% cluster penetration): ~1,500 merchants
  - Conservative average monthly supplier volume per merchant: ~\$60k/mo → ~\$1.08B/yr settlement volume
  - Blended take-rate (~1.0–1.5% checkout/settlement FX spread + ~0.5–1.0% bond facilitation fee + 15–20% share of coupon interest on financed turnover): ~1.7–2.5% effective yield on ecosystem volume → ~\$18M–\$27M/yr revenue.

---

## 8. Competition and differentiation
Importers currently stitch together four siloed categories of providers, none of which closes the checkout-to-supplier-to-credit loop:

1. **African B2B cross-border & stablecoin payment fintechs (VertoFX, AZA Finance, Conduit, Klasha, Yellow Card B2B / Busha Business):** Beat SWIFT on FX speed and spread, and several use stablecoins behind the scenes. However, they are pure outbound payment pipes: (a) they do not capture the merchant's daily customer M-Pesa/NGN checkouts onto sub-second payment channels, so they cannot measure stock-to-cash turnover velocity; (b) settlement is custodial while wires clear; (c) they do not automate bilingual HS-coded customs invoices; and (d) every payment is an exhaust event that builds zero verifiable credit capacity.
2. **Chinese exporter collection platforms (XTransfer, LianLian Global, PingPong, WorldFirst):** Solve SAFE trade verification and Hong Kong virtual USD collection for Chinese sellers — which is why SilkRail settles directly into their Hong Kong USD rails — but provide zero African buyer-side M-Pesa/NGN checkout collection and zero African importer working-capital credit.
3. **African SME working-capital lenders (Pezesha, Asante Financial, Credable, Moniepoint):** Underwrite local-currency loans from one-sided till turnover without visibility into verified supplier purchase costs or HS-coded inventory batches. Facing high loan-diversion risk, local FX depreciation, and lumpy repayments, they charge 24–40%+ annualized rates.
4. **Traditional banks (SWIFT) & informal OTC USDT / Alipay brokers:** SWIFT loses 3–7% and 2–5 business days; informal OTC brokers settle fast on WhatsApp but trigger Mainland card freezes (冻卡) and provide zero customs documentation.

**How SilkRail differentiates and wins:**
- **Two-sided closed-loop visibility (Stock-In + Cash-Out):** Because customer M-Pesa/NGN checkouts enter Fiber on one side and hashed supplier invoices settle to CKB L1 on the other, SilkRail deterministically measures true Stock-to-Cash Turnover Velocity (Days Inventory Outstanding and realized margin) — an underwriting edge neither VertoFX nor Pezesha possesses.
- **Automated checkout bond deduction & real-time Fiber yield streaming:** Working-capital bonds go straight to verified supplier restocking (zero diversion risk), and every customer checkout automatically deducts a 10–15% repayment slice on Fiber in under 250ms, streaming principal and real-time yield to investors while routing SilkRail's facilitation fee and interest share.
- **Non-custodial HK-to-Mainland Hold Invoice escrow & contention-free baskets:** Multi-hop Fiber Hold Invoices lock supplier funds non-custodially until the Hong Kong CHATS / SWIFT USD payout proof matches the CKB invoice hash, while independent MerchantBondCells allow 1-tx atomic diversification across 20–50 merchants (≤5% cap) with zero UTXO contention.

---

## 9. Product-market fit (content)
**Immediate unit-economics pull on Day 1:** Smartphone and electronics wholesalers operate on 10–15% gross margins where inventory velocity determines annual profit. Converting customer M-Pesa/NGN sales straight into Fiber USD shields daily revenue from local currency slides, while settling Shenzhen suppliers via Hong Kong in same-day USD saves 2–4% per shipment — expanding net take-home profit by 20–30% on order #1 without changing how local buyers pay (M-Pesa/NIP) or how Chinese factories receive funds (USD in HK/Mainland corporate accounts).

**Compounding retention & switching-cost moat:** Standalone FX gateways suffer constant churn whenever an OTC desk undercuts spreads by 20 bps. SilkRail compounds value with every sale and restock: each settled supplier invoice mints an immutable 145-byte TripleEntryReceiptCell on CKB L1, and each customer checkout on Fiber proves faster Stock-to-Cash Turnover Velocity. Together, these upgrade the merchant from Tier C to Tier A pricing (lowering working-capital bond coupons toward ~11.8–14.5% APR vs. 30–40% informal credit) and expand their on-chain bond cap (up to 35% of trailing 90-day verified volume), enabling two inventory turns per month instead of one. Churning means forfeiting verified on-chain credit capacity.

**Falsifiable signals of real habit formation:**
1. **Checkout-to-supplier loop adoption:** Merchants routing both daily retail/wholesale customer checkouts and ≥60% of monthly supplier spend through SilkRail within 60 days.
2. **Stock-to-cash velocity compression:** Measurable reduction in restocking cycle time (e.g., turning financed electronics batches into 100% recouped checkout USD in ≤18–25 days).
3. **Credit graduation & repeat bond rollover:** ≥70% of merchants who complete their first bond immediately issuing a second working-capital bond for their next shipment.
4. **Automated sweep health:** ≥95% of bond repayments cleared passively via automated checkout Fiber deductions with <3% 60-day delinquency.
5. **Bilateral hub referrals:** Organic onboarding across neighboring Luthuli Ave / Computer Village shops and Shenzhen exporters requesting SilkRail because USD wires clear SAFE three-way matching cleanly on the first attempt.

---

## 10. Validation and traction (content)
We anchor validation across three layers — **completed user discovery**, **live CKB Testnet + Fiber Network execution**, and **staged 30/60/90-day pilot gates**:

**1. Completed user discovery (Nairobi & Mombasa electronics importers):**
Structured interviews with 5 active smartphone and electronics importers across Nairobi (Luthuli Ave, Moi Ave, Kilimani/Lavington) and Mombasa validated every link of our design:
- Importers lose **3–7%** and **2–5 business days** on bank wires, while multiple shops reported supplier shipment freezes after using informal USDT/Alipay brokers (冻卡).
- Supplier proformas arrive almost universally as messy **bilingual Chinese/English WhatsApp/WeChat images or PDFs** that must be manually re-keyed for customs agents.
- Fast-moving shops turn stock into M-Pesa cash in **10–21 days** yet remain locked out of bank trade lines, paying **25–40%+ APR** to informal short-term lenders during peak restocking windows.

**2. Completed live protocol & technical validation (CKB Public Testnet + 3-node Fiber v0.10.1):**
- **Live 4-step Fiber sUSD cluster & Hold Invoice escrow:** Provisioned custom sUSD (KnownScript.XUdt) whitelisted across a live 3-node fnn v0.10.1 cluster (merchant :8227 ↔ hub :8229 ↔ hk-desk :8231), verifying multi-hop conditional Hold Invoice settlement (Inflight → Received → settle_invoice(preimage) → Success, tx 0x7fc4cdc5...) and **219–236ms** live automated checkout micro-coupon streaming (0xcbbcb9a7...).
- **Live CKB L1 Rust Type Scripts & exploit suite:** Deployed triple-entry-receipt-type (30.3 KB, Type ID 0x10a3bbcb...) and merchant-bond-type (24.9 KB, Type ID 0x3e854494...) on CKB Public Testnet, passing **12/12 ckb-testtool honest-control and LusoCryptoLabs named-error exploit tests**.
- **Contention-free 27-merchant atomic bond basket:** Executed 1-transaction atomic BondShare xUDT allocation across 27 Nairobi/Mombasa/Lagos merchant cohorts on CKB Testnet (tx 0x6b7a386c..., **HHI 370**, **3.71% max single-merchant weight**, zero shared-pool UTXO contention).

**3. Post-hackathon 30 / 60 / 90-day pilot KPIs & go/no-go gates:**
- **Day 30 (Nairobi → Hong Kong → Shenzhen Live Corridor Probe):** Onboard 5–10 interviewed Luthuli Ave shops running live Fonbnk M-Pesa customer checkouts onto Fiber and executing \$1k–\$5k supplier payouts via HK USD CHATS into XTransfer/LianLian USD accounts. Gates: <15 min end-to-end checkout-to-HK wire initiation; <2% GLM-5.3-Flash HS-code/three-way-match discrepancy rate; ≥60% repeat usage within 30 days.
- **Day 60 (Stock-to-Cash Underwriting & Lagos Qadi Entry):** Scale to 25 active merchants across Nairobi and Lagos Computer Village (\$250k–\$500k cumulative GMV), recording ≥3 complete Stock-In (TripleEntryReceiptCell) to Cash-Out (Fiber checkout) cycles per top-quartile merchant to establish verified Days Inventory Outstanding baselines.
- **Day 90 (First \$50k–\$100k Working-Capital Bond Basket):** Originate our initial diversified 20–25 merchant working-capital pool (≤5% single-merchant cap) with automated checkout bond deductions. Gates: ≥95% automated Fiber checkout sweep success; <3% net cycle default rate; ≥70% merchant bond re-issuance.

---

## 11. User experience, onboarding and go-to-market (content)
**Zero-jargon end-to-end UX (no seed phrases, shannons, or script hashes exposed to merchants):**
1. **Merchant On-Ramp Checkout & Supplier Pay Ledger:** The merchant triggers a 1-click M-Pesa STK Push prompt to their customer (Fonbnk in Kenya) or shares a virtual NGN account (Qadi in Nigeria). Customer payments traverse the 4-step pipeline into Fiber USD automatically (auto-deducting any active bond slice in <250ms). To restock, the merchant snaps or pastes their Shenzhen supplier's Chinese/English proforma, downloads a clean HS-coded commercial invoice, and clicks "Pay Supplier in USD" — tracking live status from Fiber Escrow Locked → HK CHATS / Mainland USD Cleared → CKB Receipt Minted.
2. **Stock-to-Cash Credit & Working-Capital Bond Studio:** Displays the merchant's live 0–100 Credit Profile (highlighting Stock-to-Cash Turnover Days, Verified 90-Day Volume, Margin Coverage, and Sweep Consistency) with 1-click working-capital bond issuance earmarked for supplier restocking.
3. **Investor Real-Time Yield & Pool Marketplace:** Investors fund individual merchant bonds or allocate in 1 click into a 20–50 merchant diversified basket (Senior, Balanced, or Junior tranches, ≤5% cap) and watch principal plus yield stream back in real time as shops ring up daily sales.

Wallet authentication uses JoyID Passkeys or MetaMask (@ckb-ccc/connector-react), while a toggleable **Live Protocol X-Ray** drawer exposes Fiber node RPC states, blake2b/SHA-256 hashes, CKB Testnet explorer links, and honest LIVE_TESTNET vs. SANDBOX_SIMULATED badges for judges.

**GTM:** Walk-in cluster onboarding along Nairobi's Luthuli/Moi Ave and Lagos Computer Village where neighboring wholesalers share freight forwarders and Shenzhen suppliers; zero buyer UX friction via native M-Pesa STK prompts and NGN bank transfers; and supplier-led pull via Shenzhen export agents whose XTransfer/LianLian HK USD accounts clear SilkRail's invoice-matched wires same-day.

---

## 12. Revenue model and sustainability (content)
SilkRail generates four recurring, cash-flow-backed revenue streams directly from real commerce and trade finance — with zero reliance on inflationary token emissions:

1. **Checkout & Cross-Border Supplier Settlement Spread (~1.0–1.5%):** Captured on fiat-to-Fiber ingress and HK-to-Mainland USD supplier payouts — saving importers 2–4% versus banks while remaining profitable from shipment #1.
2. **Working-Capital Bond Facilitation / Origination Fee (~0.5–1.0% per 30–60 day cycle):** Charged when merchants draw bond liquidity to pay suppliers and restock inventory.
3. **Protocol Share of Bond Interest Income (15–20% interest carry):** Automatically deducted by the Fiber Bond Servicing Hub on every real-time checkout repayment stream (e.g., on a 14.5% APR bond, ~82% of coupon interest streams directly to investors while ~18% accrues to SilkRail treasury).
4. **Diversified Pool Management Fee (~0.5% annualized):** Charged on multi-merchant Senior/Balanced/Junior basket tranches for automated rebalancing and covenant enforcement.

**Sustainability & CAC economics:** Dense physical hub referrals keep merchant CAC low, automated Fiber checkout deductions eliminate manual loan-collection overhead, and bidirectional stablecoin flows increasingly net internally as volume scales.

---

## 13. Fiber use and system design (technical)
Fiber Network (fnn v0.10.1) is structurally indispensable across three layers of SilkRail where neither an L1 blockchain nor a custodial SQL ledger can substitute:

1. **The 4-Step Fiat Checkout-to-Fiber Stablecoin Ingress Pipeline:**
   When a merchant prompts a customer via M-Pesa STK Push (Fonbnk KES → EVM Base USDC) or NGN bank transfer (Qadi NGN → Base USDC), funds enter Fiber via four deterministic steps:
   - **Step 1 (1:1 CKB sUSD xUDT Reserve):** Treasury issuer wallet mints/holds custom sUSD on CKB Testnet Pudge using audited KnownScript.XUdt (args = issuer_lock_hash + 00000000, 16-byte LE uint128 supply), bypassing sunset wrapped bridges and Stable++ Testnet Recovery Mode #26 while maintaining 1-line config parity with official RUSD.
   - **Step 2 (udt_cfg_infos Node Whitelisting):** All 3 fnn v0.10.1 nodes (merchant :8227, hub :8229, hk-desk :8231) whitelist the exact sUSD Type Script (code_hash, hash_type, args), auto_accept_amount, and KnownScript.XUdt cell_deps, peered via connect_peer.
   - **Step 3 (EVM USDC Listener & Checkout Binding):** Backend watcher confirms ERC-20 Transfer events on Base (2–5 blocks) alongside HMAC-signed Fonbnk/Qadi webhooks, binding the deposit and SKU metadata to the merchant's Fiber Peer ID / Fibt invoice.
   - **Step 4 (Fiber Channel Landing — JIT Channel vs. Sub-250ms Push):** First-time merchants receive a JIT funded UDT channel via open_channel (with 181 CKB reserve); active merchants generate new_invoice (currency: "Fibt") and receive 1:1 sUSD via send_payment in **~220ms** with zero L1 gas.

2. **Automated Checkout Bond Deduction & Real-Time Investor Yield Waterfall (Impossible on L1):**
   Whenever a customer pays an active bond-funded merchant at checkout, Step 4 automatically splits the incoming Fiber sUSD in **219–236ms**: 85–90% credits the merchant's Fiber channel, while the 10–15% repayment slice routes over Fiber to the Bond Servicing Hub, which immediately distributes principal + 80–85% of coupon interest to bond/pool investors and routes SilkRail's facilitation fee + 15–20% interest share to protocol treasury. Executing \$1–\$15 per-sale deductions on CKB L1 (142–181 CKB occupied capacity per cell + block latency) would break micro-repayment economics.

3. **Zero-Gas Non-Custodial HK → Mainland China Supplier Escrow via Multi-Hop Hold Invoices:**
   When paying a Chinese supplier, hk-desk creates a SHA-256 Fiber Hold Invoice (payment_hash = sha256(preimage)) bound to the CKB invoiceHash. Multi-hop sUSD locks Inflight (merchant → hub) and Received on hk-desk without revealing the preimage. Only after the Hong Kong → Mainland USD bank rail confirms exact invoice-matched clearing does hk-desk call settle_invoice(preimage); if compliance or bank routing fails, cancel_invoice triggers an instant, zero-gas atomic refund to the merchant.

---

## 14. Technical implementation and roadmap (technical)
**Stack:**
- **CKB L1 Contracts:** Rust no_std RISC-V Type Scripts (ckb-script-templates, ckb-std), tested with ckb-testtool against LusoCryptoLabs pitfalls and deployed via upgradeable Type ID on CKB Public Testnet (triple-entry-receipt-type 30.3 KB; merchant-bond-type 24.9 KB).
- **Fiber L2 Cluster:** 3-node fnn v0.10.1 cluster (merchant :8227, hub :8229, hk-desk :8231, currency: "Fibt") orchestrated via @ckb-ccc/fiber with live sUSD xUDT channels and pre-whitelisted Testnet RUSD.
- **AI Customs & Deterministic Hashing:** Z.ai **GLM-5.3-Flash** multimodal MoE model + deterministic TypeScript validation gate + recursive key-sorted canonical JSON → ccc.hashCkb (blake2b-256).
- **Fiat Ingress & HK-to-Mainland Payout Rails:** **Fonbnk API v2** (Kenya M-Pesa STK Push) + **Qadi API** (Nigeria NGN NIP bank rails) on ingress; **Hong Kong USD Settlement Adapter** (Airwallex Sandbox Payouts API + SandboxChinaBankSimulator fallback) on egress.
- **App Stack:** pnpm ESM monorepo ("type": "module", "moduleResolution": "bundler") — Express + @ckb-ccc/shell API and Next.js 15 + Tailwind + @ckb-ccc/connector-react frontend.

**1. Flawless GLM-5.3-Flash Bilingual Invoice Engine + 5-Factor Stock-to-Cash Credit Scoring:**
- **AI-to-Deterministic Boundary:** GLM-5.3-Flash ingests messy Chinese/English Shenzhen proforma images or text, extracts line items/quantities/FOB terms/beneficiary rails, classifies 8-digit EAC CET (Kenya) and NCS (Nigeria) HS tariff codes (e.g., 8517.13.00 smartphones), and passes strict integer-cent arithmetic (sum(qty × unitPrice) == totalUsdCents) before blake2b-256 hashing into invoiceHash (with clean DETERMINISTIC_FALLBACK if offline).
- **Stock-to-Cash Velocity Credit Engine (Score 0–100):** Combines verified Stock-In cells (145B TripleEntryReceiptCells + hashed invoice costs/timestamps) with verified Cash-Out streams (timestamped Fiber customer checkouts) across five weighted metrics: (1) **Stock-to-Cash Turnover Velocity / Days Inventory Outstanding (30%)** adjusted for realized margin and unique M-Pesa payer entropy, (2) **Verified 90-Day CKB Trade Volume (25%)**, (3) **Automated Checkout Sweep Consistency (20%)**, (4) **Restocking Cadence & Customs Hygiene (15%)**, and (5) **Verified Supplier Diversity (10%)**. Deployed Rust merchant-bond-type enforces principal ≤ 35% of verified 90-day volume on-chain via receipt cell_deps.

**2. Detailed Hong Kong → Mainland China USD Supplier Payout Architecture & Hackathon Setup:**
- **Production Legal Flow (5 Hops):** (a) Merchant locks sUSD in hk-desk Fiber Hold Invoice → (b) Licensed HK MSO + SFC-licensed VATP/institutional off-ramp (OSL / HashKey / BVNK / Circle Mint) converts stablecoin liquidity 1:1 into segregated corporate USD in Hong Kong → (c) **Rail A (80%+ of Shenzhen SMEs):** Local Hong Kong USD CHATS transfer (15–90 mins, zero intermediary fee shave) into the supplier's dedicated **XTransfer or LianLian Global Hong Kong virtual corporate USD account** (Citibank HK / DBS HK / Standard Chartered HK); supplier attaches SilkRail's HS-coded Commercial Invoice + Customs Code **1039 (Market Procurement Trade)** or **0110 (General Trade)** declaration, clearing SAFE three-way matching (三单合一) straight into their Mainland corporate USD foreign-exchange account (外汇结算账户) or settled RMB account with zero freeze risk; **Rail B (Large Factories):** Direct HK-to-Mainland outward SWIFT MT103 wire in **OUR** fee mode (ensuring 100.00% invoice amount match) to the factory's Mainland corporate USD account (Bank of China / CMB / ICBC) with invoice reference + HS code → (d) Bank settlement confirmation unlocks Fiber settle_invoice(preimage) → (e) CKB L1 mints the 145B TripleEntryReceiptCell.
- **Hackathon Implementation Setup:** Paired directly with **Airwallex's self-serve Sandbox Payouts API** (api-demo.airwallex.com — supporting HK USD LOCAL/CHATS and CN USD SWIFT goods_trade transfers plus state-transition webhooks to trigger live Fiber settle_invoice or cancel_invoice) alongside our deterministic SandboxChinaBankSimulator offline fallback, transparently badged in the Live Protocol X-Ray drawer.

**Live Today vs. Simulated:** Live 3-node Fiber v0.10.1 Hold Invoices & 219–236ms checkout sweeps, live CKB Testnet Type-ID Rust contracts (TripleEntryReceiptCell, MerchantBondCell, BondShare xUDT, 27-merchant atomic basket), GLM-5.3-Flash proforma parser, and Fonbnk/Qadi connectors with fallback badging; HK/Mainland bank settlement runs via sandbox payout API / simulator pending production HK MSO KYB, and 25 seeded cohorts augment live Testnet bonds to demonstrate 20–50 merchant diversification.

---

## 15. Security, regulation and key risks (content)
**On-chain & anti-gaming security:**
- **CKB-VM Guardrails:** Rust scripts pass 12/12 ckb-testtool honest and exploit tests covering LusoCryptoLabs bug classes — strict Type Script Hash verification (never data shape), .raw_data() over .as_slice(), capacity pinning, Ok(false) signature checks, OutPoint/Type-ID replay binding, valid since epoch fractions, and independent MerchantBondCells + atomic basket allocation to eliminate shared-pool UTXO contention. Fiber RPC stays localhost-bound or Biscuit-token gated.
- **Closed-loop credit covenants (anti-diversion & anti-bypass):** Working-capital bond proceeds disburse as earmarked supplier-settlement liquidity (payable only against verified supplier Hold Invoices, preventing cash diversion), while historical Stock-to-Cash velocity sets a minimum weekly Fiber sweep covenant + unique-payer entropy check to deter checkout bypass or self-wash sales.

**Regulatory compliance across jurisdictions:**
- **Hong Kong & Mainland China (HKMA / SFC / PBOC / SAFE):** Zero domestic Mainland crypto off-ramping and zero wires to Mainland personal bank cards. All conversions occur offshore in Hong Kong via licensed institutional off-ramps, settling into corporate HK virtual USD accounts (XTransfer/LianLian) via HK CHATS or Mainland corporate USD foreign-exchange accounts via OUR-mode SWIFT MT103 backed by penny-exact three-way SAFE trade documentation (1039 / 0110).
- **Kenya (CBK) & Nigeria (CBN) + Investor Structuring:** Local fiat ingress operates through compliance-screened partners (**Fonbnk** for Kenya M-Pesa and **Qadi** with Chainalysis/OFAC screening for Nigeria NGN bank rails). Prior to mainnet scale, we require specialist legal counsel on KE/NG payment-facilitator licensing, HK MSO partnership structuring, private-credit vs. retail securities classification of BondShare tranches, and an external CKB-VM & Fiber treasury audit.
