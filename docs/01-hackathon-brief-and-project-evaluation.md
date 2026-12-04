# Hackathon Brief, Video Insights & Honest Project Evaluation

> **Campaign:** *Show Me the Use Case: Fiber Network Product Hackathon*
> **Prize Pool:** \$20,000 USD (\$6,500 1st Place + \$1,000 Best Team + Post-Hackathon VC Advisory)
> **Submission Deadline:** **Friday, December 18, 2026 at 23:59 UTC** (No extensions)
> **Campaign Page:** [CKBoost Campaign](https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450)

---

## 1. Official Hackathon Fact Sheet

| Field | Exact Verified Detail |
|---|---|
| **Title** | Show Me the Use Case: Fiber Network Product Hackathon |
| **Organizer** | Nervos Community Catalyst (supported by Common Knowledge Base Association, CKB DevRel, CKB, and Fiber teams) |
| **Business Advisory Partner** | **BlockDev** (`https://x.com/blockdev_org`), featuring **Markus Liman Rahardja** (VC & CEO, BRI Ventures) and **Alvin Evander** (VP, MDI Ventures) |
| **Schedule (UTC)** | Registration opened **Nov 27, 2026**; Prep/advice **Nov 30 – Dec 4**; Hackathon **Dec 4 – Dec 18, 2026**; Hard deadline **Friday, Dec 18, 2026 at 23:59 UTC** |
| **Mission** | *"Build a user-facing product on Fiber Network that solves a real problem for a clearly defined audience."* |
| **Tracks** | **No formal tracks** — all submissions are judged together. Suggested inspiration areas: *Regional & cross-border payments*, *Merchant checkout & commerce*, *Gaming & digital goods*, *Social/community payments*, *Metered pay-as-you-go services* |
| **Prize Breakdown (\$20,000)** | **1st:** \$6,500 · **2nd:** \$4,000 · **3rd:** \$3,000 · **4th:** \$2,000 · **5th:** \$1,000 · **5x Commendation:** \$500 each (\$2,500) · **Best Team:** \$1,000 · **AI Tooling Allowance:** Up to **\$20** per successful submission · **VC Advisory:** BRI Ventures / MDI Ventures session for prizewinners |
| **Eligibility & Rules** | 1. Individuals or teams (teams required for post-hackathon support, though team size doesn't affect judging).<br>2. **New projects only** (pre-existing/repurposed projects are ineligible).<br>3. **Must be a viable user-facing product** — *infrastructure-only projects are INELIGIBLE*.<br>4. Code does **not** need to be open source, **but must be made privately available to judges**.<br>5. Plagiarism = disqualification.<br>6. Submit via **CKBoost** (register via Quest 1: Telegram handle + Email).<br>7. No deadline extensions. |
| **Critical Technical Note** | **No shared public LSP service** is provided for the hackathon. Teams must run the Fiber nodes/services their project needs locally or on their own public server. |
| **Honesty Requirement** | Written proposals alone do not qualify. **Functional demos are required**, and submissions **must explicitly explain what is fully working vs. mocked/simulated**. |

### All 9 Judging Criteria
1. **Functional completeness**
2. **User flow and experience**
3. **Relevance to Fiber Network and CKB**
4. **Technical soundness**
5. **User friendliness**
6. **Market viability**
7. **Documentation quality**
8. **Practical usefulness**
9. **Potential for further development**

### All 8 Mandatory Submission Deliverables
1. Project summary
2. Target audience, market research, product-market fit, and user acquisition strategy
3. Team name and members
4. **Hosted product interface** (live URL)
5. **Video demonstration** (showing product in action, including Fiber-connected functionality that may not be accessible directly in the hosted browser UI)
6. **Technical breakdown**, specifically explaining **how the project uses Fiber**
7. Future roadmap and go-to-market (GTM) strategy
8. AI tooling allowance claim (up to \$20, if applicable)

### Key Official Channels & Links
- Announcement Thread: `https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371`
- Build on CKB Telegram: `https://t.me/+FpFa74ubID4xNzg0`
- Contact Email: `neon@nervos.community`
- Testnet CKB Faucet (Pudge): `https://faucet.nervos.org/`
- Testnet RUSD Faucet: `https://testnet0815.stablepp.xyz/faucet`

---

## 2. Synthesis of the 3 Hackathon Videos & Ecosystem Research

### Video 1: *Building a Successful Blockchain Startup* — Markus Liman Rahardja (CEO, BRI Ventures)
Source: `https://www.youtube.com/watch?v=-06aWaIQ04c` (Nov 30, 2026)

Because **Markus Liman** is literally one of the post-hackathon VC advisors (alongside **Alvin Evander**, VP at MDI Ventures), his workshop tells us **exactly what investors and judges value**:
- **Problem-First, Not Tech-First:** Blockchain is a *tool*, not a product. Pick a problem that is **painful, frequent, costly, and underserved**, and clearly answer **"Why now?"**.
- **The 4 Blockchain-Fit Checks:** Blockchain fits when (1) multiple parties need **one shared record**, (2) parties **don't fully trust each other** / a middleman can be replaced onchain, (3) **value moves fast across borders or in tiny amounts**, and (4) **ownership or history must be easy to verify**. *(Your cross-border import + triple-entry receipt + bond credit history idea hits all four!)*
- **TAM / SAM / SOM Market Sizing:** Show macro market (TAM), serviceable corridor (SAM), and realistic 2–3 year capture (SOM). Never say *"everyone is my customer."*
- **Validation Ladder (Real Signals vs. False Signals):** Conversations -> Waitlist -> Prototype -> Real commitment (pre-orders, pilots, users staking/paying money). Polite praise ("cool idea") is a false signal; users asking *"when can I use this?"* is real demand.
- **The "Grandma Test" (1-Sentence Value Prop):** Explain who it's for, what pain it kills, the concrete outcome, and why it's different in **one plain sentence**. Sell *outcomes* ("pay your Shenzhen supplier in 5 minutes with verified customs receipts and unlock instant working-capital credit"), **not jargon** ("payment channels with off-chain TLC settlements").
- **PMF vs. Vanity Metrics:** Do not brag about wallets created, fake TVL, or incentivized users. Real PMF is retention without token rewards.
- **6 Startup Obstacles:** (1) UX (hide keys, seed phrases, and shannon/gas complexity), (2) Security (audits + Plan B), (3) Regulation (crucial for cross-border fintech & China/Kenya corridors), (4) Cold Start (bring both sides together via a tight initial niche), (5) Tokenomics (product first; token only as enabler), (6) Runway (spend every dollar as if it's your last).

### Video 2: *Introduction to CKB Development* — Retric (CKB DevRel)
Source: `https://www.youtube.com/watch?v=qteVuDGQbTc` (Dec 1, 2026)

- **Core Architecture:** CKB is **NOT** an EVM account clone. It is a **generalized UTXO model (Cell Model)** + **open RISC-V VM (CKB-VM)** + **NC-Max PoW**.
- **Design Philosophy:** **Client-side computation + on-chain verification.** Transactions are built off-chain in TypeScript (`@ckb-ccc/*`) and only *verified* on-chain by CKB-VM scripts.
- **State Capacity Rent:** `1 CKB = 1 byte` of on-chain storage. Every Cell has 4 fields: `Capacity`, `Data`, `Lock Script` (who owns/spends it — reuse existing wallet locks like Omnilock/JoyID!), and `Type Script` (your smart contract state-transition validator).
- **CRITICAL ARCHITECTURAL WARNING FROM RETRIC:** UTXO excels when **users hold their own state/rights in independent Cells** (zero shared permission mapping), **but is a poor fit when you design a centralized shared DeFi pool cell** (because concurrent spends contend on the same UTXO!). *We must design our 20–50 business bond pools using independent Merchant Bond Cells + xUDT shares + atomic/batched allocation, NOT one global mutable Solidity-style pool cell!*
- **Recommended Toolchain:** `ckb-script-templates` -> `ckb-std` -> `ckb-testtool` -> `ckb-debugger` -> `OffCKB` (local devnet) + **`Type ID`** (for upgrading script code cells without breaking cell references) + **`CCC`** (JS/TS SDK) + **Session challenge signing** (users sign a challenge once rather than spending access cells repeatedly).
- **Official AI-Friendly Docs:** `docs.nervos.org/llms.txt`, `docs.ckbccc.com/skill.md`, `ckb-script-templates/workspace/AGENTS.md`, `ckb-debugger/guide.md`.

### Video 3: *Introduction to Fiber Network and Hosted LSP*
Source: `https://www.youtube.com/watch?v=e_rr0K62XxY` (Dec 2, 2026)

- **Why Fiber Exists:** CKB L1 is for secure asset storage and final settlement; **Fiber Network** is the off-chain payment-channel layer for fast, near-zero-fee, high-frequency transactions (CKB + **UDTs/stablecoins**).
- **Payment Lifecycle (3 Steps):**
  1. Receiver generates an **invoice** containing a **payment hash**.
  2. Sender routes a **Time-Lock Contract (TLC)** across single or multi-hop channels (each hop requires directional liquidity in that channel!).
  3. Receiver reveals the **preimage** to claim funds; balances update backward atomically, or expire cleanly on failure.
- **Hosted LSP Architecture (`talk.nervos.org/t/11408` & `v0.11.0-rc1`):**
  - Solves the mobile/browser "always-online" problem by running isolated per-user **tenant nodes** inside a single `fnn` public trampoline process (`services: [fiber, ckb, rpc, lsp]`), while **private channel signing keys stay on the user's client** via `fiber-lsp-sdk`.
  - Incoming payments can be **buffered** by the LSP (default 24h, max 7 days) while a merchant is offline, and finalized when the client reconnects and signs before the TLC deadline.

### Key Intelligence from Ecosystem Threads & Releases
1. **Stablecoin Reality Check (`talk.nervos.org/t/10665`):** The **AI & Machine Payments Opportunity Map** (Aug 2026) reveals that **USDI's operator announced it will cease operations**, making **RUSD** (8 decimals on Testnet) the primary active stablecoin path on Fiber right now. Public mainnet UDT routing liquidity is still sparse, and Fiber's most proven 2026 patterns are **`RCS` (Routed CKB-asset Sessions with Hold Invoices)** and **`BSS` (Browser Self-Custody Sessions)**.
2. **Hold Invoices = Superpower (`Twine` & `CKBolt`):**
   - **Twine (`talk.nervos.org/t/11416`)** proves how to bridge off-chain fiat bank/mobile-money transfers with Fiber non-custodially using **Fiber Hold Invoices**: the stablecoin is locked inside a conditional HTLC/TLC hold invoice and is **only settled when the fiat confirmation arrives and reveals/unlocks the preimage**.
   - **CKBolt (`r/NervosNetwork` AMA)** proves the two-leg atomic Hold Invoice hub pattern (with 180s quote expiry and automatic refunds on failed legs).
3. **Fiber Version Warning (`v0.10.1` vs `v0.11.0-rc1`):**
   - `v0.11.0-rc1` (Nov 27, 2026) removes V1 channels completely, adds Hosted LSP, and explicitly states it is **NOT for mainnet** and **`v0.10.1` cannot decode `v0.11.0-rc1` hosted LSP invoices**.
   - Therefore, build your 4-day MVP on **`fnn v0.10.1`** (100% compatible with public testnet nodes `bottle`/`bracer`, RUSD faucet, and `@ckb-ccc/fiber`), and treat `v0.11.0-rc1` Hosted LSP as an optional Days 5–8 mobile-merchant bonus if time permits.
4. **CKB Script Security (`LusoCryptoLabs/ckb-script-pitfalls`):** Coming from Solidity, the #1 danger is assuming EVM semantics (e.g., forgetting Type Scripts run on *both* inputs and outputs, double-counting payment sums across multiple input cells, `.as_slice()` vs `.raw_data()` length-prefix bugs, ignoring `Ok(false)` verifier returns, or leaving capacity unpinned).

---

## 3. Brutally Honest Evaluation of Your Project Proposal

### What Already Makes This a Strong 1st-Place Contender
1. **Real, Hair-on-Fire Emerging-Market Pain:** Kenyan iPhone and electronics importers buying from Shenzhen/Huaqiangbei lose **3–7% on FX/intermediary spreads**, wait **2–5 days on SWIFT/correspondent banks**, face **account freezes** from informal OTC/Alipay brokers, and pay **25–40%+ APR** for short-term inventory financing. That satisfies all 4 of Markus's problem criteria (painful, frequent, costly, underserved).
2. **Investor Alignment:** **BRI Ventures (Indonesia/SE Asia fintech VC)** and **MDI Ventures** judge/advise after the hackathon. Real-world cross-border SME trade settlement + verifiable cash-flow credit underwriting is *orders of magnitude* more investable than a toy game or meme app.
3. **Natural CKB Fit:** Multiple distrusting parties (Kenyan importer, local buyer, HK/Chinese exporter, off-chain bank desk, bond investors) genuinely need **one shared immutable audit trail** (CKB triple-entry receipts) plus **conditional instant settlement** (Fiber Hold Invoices).

### 5 Fatal Risks in the Current Draft (and How We Fix Each One)

| # | Current Vulnerability | Why Judges Would Penalize It | Exact First-Place Upgrade |
|---|---|---|---|
| **1** | **"Why Fiber?" is weak for a single B2B lump sum.** A 1-off \$10k wire to China could just be an L1 tx; judges specifically grade **Relevance to Fiber Network**. | In Video 3 & the Opportunity Map, Fiber's killer edge is **Hold Invoices (conditional escrow)** + **high-frequency micropayments**. | **Use Fiber in TWO irreplaceable ways:**<br>(a) **Atomic Trade Escrow via Fiber Hold Invoices** — RUSD is hash-locked until the HK/China bank payout confirmation triggers preimage settlement (if payout fails, funds refund cleanly).<br>(b) **"Pay-As-You-Sell" Micro-Coupon Streaming** — when the Kenyan shop sells 1 iPhone via M-Pesa Till (`Qadi`), 10% of that sale streams **instantly over a Fiber RUSD channel** to bondholders/pool treasury! |
| **2** | **Trying to build 5 startups in 4 days.** (Fiat on-ramp + FX + China bank payout + AI invoicing + triple-entry ledger + credit scoring + individual bonds + 20–50 bond pools). | Judging criteria #1 & #4 prioritize **Functional completeness** and **Technical soundness** over bloated half-broken UIs. | **Unify into ONE razor-sharp narrative & vertical slice:** *"Instant China Supplier Settlement + Automated Cash-Flow Bonds for Electronics Importers."* Make the core payment -> AI invoice -> CKB receipt -> bond issue -> basket invest -> micro-repayment loop 100% real end-to-end on testnet. |
| **3** | **Direct USD settlement into Mainland Chinese bank accounts is legally blocked for raw crypto.** | Markus explicitly flags **Regulation** as a top startup killer; saying *"we deposit stablecoins into Chinese bank accounts"* loses credibility with fintech VCs. | **Route through Hong Kong CHATS / Licensed Trade Rails (LianLian + BVNK / XTransfer / HK KYB Desk)** into the supplier's HK corporate account or SAFE-matched export account — and make the **AI Commercial Invoice + CKB Triple-Entry Receipt** the **exact compliance package** that prevents bank freezes! |
| **4** | **Qadi supports 10 chains (Base, Solana, Tron, etc.), NOT CKB/Fiber.** | If you imply Qadi natively sends RUSD onto Fiber, technical judges will catch the mismatch immediately. | **Build an explicit Dual-Sided Treasury Liquidity Orchestrator:** Qadi collects KES via M-Pesa (`ke-mpesa-rail-04`) / Equity Bank (`ke-bank-rail-01`) into your Qadi Base USDC Treasury; upon Qadi's signed `fiat_order.fulfilled` webhook, your Fiber Hub immediately credits/routes **RUSD** on Fiber (batched off-band treasury rebalancing via CEX/future CKBolt Perun). Document this transparently! |
| **5** | **Solidity-style "Bond Pool" on UTXO causes state contention.** | Retric explicitly warned in Video 2: centralized shared DeFi pools are a **poor fit for UTXO** if implemented naively. | Implement **CKB-Native UTXO Bonds**: each merchant bond has its own `MerchantBondCell` + fractional `xUDT` Bond Share tokens; a **20–50 business Diversified Pool** is built via **Atomic Multi-Merchant Basket Allocation** (one tx subscribes across independent bond cells / basket xUDT without global pool contention!). |

---

## 4. Scorecard Against All 9 Judging Criteria

| Judging Criterion | Original Proposal Risk | Upgraded Architecture (Target: 1st Place) |
|---|---|---|
| **1. Functional completeness** | High risk of half-mocked modules in 4 days | Clean 4-day vertical slice: real Qadi Sandbox -> real `fnn v0.10.1` RUSD Hold Invoice -> real CKB Testnet `TripleEntryReceipt` & `MerchantBond` Rust scripts -> live Next.js UI. |
| **2. User flow & experience** | Crypto/UTXO jargon overwhelms SMEs | Phone/Shop-owner UX: "Pay Supplier in USD", "Auto-Generated Customs Invoice", "Instant Working Capital Score" — keys abstracted cleanly via CCC / Passkey (JoyID). |
| **3. Relevance to Fiber & CKB** | Unclear why Fiber is needed over L1 | **Dual Fiber Hook:** (1) Hold Invoices for non-custodial payout escrow + (2) High-frequency Pay-As-You-Sell micro-repayments over Fiber channels + (3) CKB Cell receipts & UTXO bonds. |
| **4. Technical soundness** | Solidity mental model bugs & UTXO contention | Rust scripts built with `ckb-script-templates`, protected against all 24 `ckb-script-pitfalls`, tested with `ckb-testtool` exploit tests, Type ID upgradeable. |
| **5. User friendliness** | Too many disconnected dashboards | 3 clean role tabs: **Importer Pay**, **Credit & Bonds**, **Investor Pools** (with one-click basket diversification). |
| **6. Market viability** | Hand-wavy "China bank deposit" | Grounded in **Kenya M-Pesa (`ke-mpesa-rail-04`) -> Qadi -> HK CHATS / LianLian / XTransfer** + real Nairobi electronics importer interviews (Days 8–10!). |
| **7. Documentation quality** | Last-minute README | Complete `docs/` suite, explicit Working vs. Simulated table, security audit notes, clean architecture diagrams. |
| **8. Practical usefulness** | Generic DeFi lending | Solves 3–5 day wire delays, FX bleed, invoice-matching freezes, and 35% inventory APR for real import merchants. |
| **9. Further development** | Hard to scale past hackathon | Clear path: Qadi Live KYB (<24h) + BVNK/LianLian HK API + `v0.11.0-rc1` Hosted LSP mobile merchant app + CKBolt Perun cross-chain rebalancing. |

---

## 5. Winning Value Proposition & Market Framing (Ready for Submission)

### The "Grandma Test" (1-Sentence Pitch)
> **"For African electronics importers paying Chinese suppliers, we turn local M-Pesa sales into instant Hong Kong/China USD supplier settlements with AI-verified commercial invoices—and transform that onchain payment history into fractional, cash-flow-backed working-capital bonds."**

### TAM / SAM / SOM Framing (For Your Submission & Video)
- **TAM (Total Addressable Market):** Africa–China bilateral B2B merchandise trade (approx. \$280B+/year) & emerging-market SME trade finance gap.
- **SAM (Serviceable Addressable Market):** East Africa (Kenya, Uganda, Tanzania, Somalia) SME electronics, smartphone, and consumer-goods importers sourcing from Guangdong/Shenzhen/Hong Kong.
- **SOM (Serviceable Obtainable Market — 2–3 Years):** Nairobi & Mombasa mobile/consumer electronics importers (e.g., Luthuli Ave / Moi Ave / Mombasa wholesale hubs) processing \$25k–\$250k/month each via M-Pesa Till collections (`ke-mpesa-rail-04`) and HK/Shenzhen supplier settlements.

### Honest "Working vs. Simulated" Disclosure Template (Mandatory for Judges)
Include this exact table in your final submission README so judges respect your engineering integrity:

| Component | Hackathon Submission Status | Technical Implementation |
|---|---|---|
| **Local Fiat On-Ramp (KES / M-Pesa / Equity)** | **Real Sandbox API** | Qadi Sandbox (`sandboxapi.qadi.io`) quotes, wallets, webhooks (`fiat_order.fulfilled`) + local KES checkout simulator trigger for live video demo |
| **Qadi USDC -> Fiber RUSD Liquidity Bridge** | **Live Testnet Treasury Orchestrator** | Backend hub settles Qadi webhook confirmation by crediting/routing real Testnet **RUSD** across local `fnn v0.10.1` channels |
| **AI Commercial Invoice & Hash Binding** | **Real Working Pipeline** | LLM generates structured HS-coded invoice JSON/PDF, computes `blake2b-256` hash, embeds hash into Fiber Hold Invoice & CKB Cell |
| **Fiber Hold Invoice Escrow & Micro-Repayments** | **Real Live Fiber Network (`fnn v0.10.1`)** | Real multi-node RUSD channels on CKB Testnet: `new_invoice` (hold), `send_payment`, `settle_invoice` (preimage reveal), and live repayment streaming |
| **Triple-Entry Receipt & Merchant Bond Contracts** | **Real Deployed CKB Testnet Rust Scripts** | Compiled RISC-V scripts via `ckb-script-templates`, deployed via **Type ID**, verified on CKB Testnet Explorer (`explorer.nervos.org/aggron`) |
| **China/HK USD Bank Payout** | **Adapter Interface + Sandbox Bank Simulator** | Production `LianLianBvnkAdapter` spec + `SandboxChinaBankSimulator` issuing signed CHATS/MT103 confirmation proof to release Fiber Hold preimage |
| **20–50 Merchant Diversified Bond Pool** | **Hybrid (Real Testnet + Seeded Cohort)** | 2–3 live end-to-end testnet merchants + 25–30 realistic seeded Kenyan importer cohorts demonstrating atomic basket diversification & risk pricing |
