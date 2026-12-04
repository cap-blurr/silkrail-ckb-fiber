# CKB Fiber Product Hackathon — War Room & Execution Playbook

> **Hackathon:** *Show Me the Use Case: Fiber Network Product Hackathon*
> **Prize Pool:** \$20,000 (\$6,500 1st Place + \$1,000 Best Team + BRI/MDI Ventures VC Advisory)
> **Build Window:** **Dec 4 – Dec 18, 2026** (Target MVP in **4 Days: Dec 4 – Dec 7**)
> **Hard Submission Deadline:** **Friday, December 18, 2026 at 23:59 UTC**

---

## Playbook Navigation

1. **[GRAVITY_BUILD_BLUEPRINT.md (Start Here in Antigravity IDE!)](file:///c:/Users/wwamb/OneDrive/Desktop/ckb_project/GRAVITY_BUILD_BLUEPRINT.md)**
   - Self-contained **Path A (Native Windows + `fnn v0.10.1`)** setup & end-to-end build contract with **mandatory phase-by-phase STOP gates**, `ARCHITECTURE:` file headers, living `docs/CODEBASE_XRAY.md`, and all 5 first-place upgrades baked in.
2. **[Testnet CKB & RUSD Funding + Mind's-Eye System Map](file:///c:/Users/wwamb/OneDrive/Desktop/ckb_project/docs/05-testnet-funding-and-minds-eye-map.md)**
   - Exact faucet walkthrough (`faucet.nervos.org` for CKB + `testnet0815.stablepp.xyz/faucet` wallet flow for RUSD), end-to-end sequence diagram, and Top 8 judge Q&A answers.
3. **[Hackathon Brief, Video Insights & Honest Evaluation](file:///c:/Users/wwamb/OneDrive/Desktop/ckb_project/docs/01-hackathon-brief-and-project-evaluation.md)**
   - Official CKBoost rules, all 9 judging criteria, all 8 mandatory deliverables, and prize breakdown.
   - Full synthesis of all 3 official hackathon videos (BRI Ventures PMF/VC framing, Retric's CKB/UTXO architecture & toolchain, Fiber & Hosted LSP) + Nervos Talk threads (`USDI` sunsetting -> `RUSD`, `Twine` Hold Invoices, `CKBolt` atomic swaps, `v0.11.0-rc1`).
   - Brutally honest 9-criteria evaluation of your importer-settlement + AI-invoicing + triple-entry + merchant-bond-pool proposal, fixing the 5 fatal risks.
4. **[System Architecture, China USD Rails & CKB Bond Design](file:///c:/Users/wwamb/OneDrive/Desktop/ckb_project/docs/02-system-architecture-and-china-rails.md)**
   - End-to-end architecture connecting **Qadi Kenya (`ke-mpesa-rail-04`, `ke-bank-rail-01`)**, **Dual-Sided Treasury Liquidity Bridge**, **AI Commercial Invoicing**, **Fiber RUSD Hold Invoices**, **HK CHATS / LianLian + BVNK / XTransfer China supplier payouts**, **CKB Triple-Entry Receipt Cells**, and **UTXO-native 20–50 Merchant Bond Pools** + **Pay-As-You-Sell Fiber micro-repayments**.
5. **[Solidity-to-CKB Developer & Security Handbook](file:///c:/Users/wwamb/OneDrive/Desktop/ckb_project/docs/03-solidity-to-ckb-developer-guide.md)**
   - Complete Solidity-to-CKB Rosetta Stone (Account Model vs. Cell Model, Script Groups, Capacity Rent, `Type ID`, `xUDT`).
   - Rust `ckb-script-templates` guide + **all 24 `LusoCryptoLabs/ckb-script-pitfalls` bug classes** + 20-question pre-mainnet checklist.
   - `@ckb-ccc/*` & `@ckb-ccc/fiber` cheat sheet with verified Testnet **RUSD Type Script**, channel reserves, public nodes, and Hold Invoice code.
6. **[Windows Dev Setup & 14-Day Execution Plan](file:///c:/Users/wwamb/OneDrive/Desktop/ckb_project/docs/04-windows-dev-setup-and-14day-execution-plan.md)**
   - Audit of your machine (`Git`, `Node v24.13.0`, `pnpm 10.28.0`, `Docker Desktop`, `Python 3.14` installed; `Rust/Clang/OffCKB/fnn` setup paths for Native Windows + Docker OR WSL2 Ubuntu).
   - Day 0 smoke test checklist, Day 1–4 MVP build sprint, and Days 5–14 security hardening, Nairobi importer validation, video demo, and CKBoost submission plan.
7. **[AGENTS.md](file:///c:/Users/wwamb/OneDrive/Desktop/ckb_project/AGENTS.md)**
   - Project coding & security rules for AI coding assistants working in this workspace.

---

## Immediate Day 0 Actions (Confirmed & Remaining)
- [x] **Registered on CKBoost Quest 1** (Telegram + Email)
- [x] **Qadi Sandbox API Key** (`sk_test_...`) acquired
- [x] **Path A Selected** (Native Windows + `fnn v0.10.1`)
- [ ] **Feed `GRAVITY_BUILD_BLUEPRINT.md` into Antigravity IDE** to execute **Phase 0** (install Rust/Clang/`@offckb/cli`/`fnn v0.10.1` + init monorepo)
- [ ] **Run Phase 1** to generate your 3 node `ckt1...` addresses, fund **Testnet CKB** (`https://faucet.nervos.org`) + **Testnet RUSD** (`https://testnet0815.stablepp.xyz/faucet`), and pass the `1 RUSD` Hold Invoice smoke test!
