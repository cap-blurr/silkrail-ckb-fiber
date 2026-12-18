/**
 * ARCHITECTURE:
 *   ROLE: In-memory + JSON-persisted protocol state store and SSE event bus for Live Protocol X-Ray.
 *   CALLED BY: All apps/api/src/services/* and apps/api/src/routes/*.
 *   CALLS: node:fs, node:crypto, @silkrail/shared types.
 *   ASSETS & STATE: Persists trades, merchant POS checkouts, bonds, single-bond fundings, basket allocations, coupons, EVM replay ledger, Protocol Treasury, and X-Ray events in apps/api/data/state.json.
 *   SECURITY INVARIANT: Never persists private keys, plaintext customer phones, or API secrets; sanitizes SSE streams with explicit LIVE/SIMULATED badges.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Response } from "express";
import type {
  BasketAllocationResult,
  FiberNodeRole,
  Hex32,
  InvestorWalletState,
  InvestorWalletTx,
  MerchantBondRecord,
  MerchantCheckoutEvent,
  MicroCouponStreamEvent,
  PoolInvestmentRecord,
  PortalAccountProfile,
  PortalRole,
  ProtocolTreasuryLedger,
  SingleBondFundingResult,
  TradeOrder,
  VerificationBadge,
  XRayEvent,
  XRayEventType,
} from "@silkrail/shared";

export interface StoredPortalAccount extends PortalAccountProfile {
  passwordHash: string;
  passwordSalt: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", "..", "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");

export interface PersistedState {
  trades: TradeOrder[];
  checkouts: MerchantCheckoutEvent[];
  liveBonds: MerchantBondRecord[];
  singleBondFundings: SingleBondFundingResult[];
  allocations: BasketAllocationResult[];
  poolInvestments: PoolInvestmentRecord[];
  investorWallet: InvestorWalletState;
  coupons: MicroCouponStreamEvent[];
  processedEvmTxHashes: string[];
  treasury: ProtocolTreasuryLedger;
  xrayEvents: XRayEvent[];
  accounts: StoredPortalAccount[];
}

function defaultInvestorWallet(): InvestorWalletState {
  return {
    availableSUsdCents: 2_500_000, // $25,000.00 testnet sUSD starting liquidity
    totalDepositedSUsdCents: 2_500_000,
    totalWithdrawnSUsdCents: 0,
    ckbAddress: "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqt435c3epyrupsscfh3q2864z77f9959qcpz942l",
    transactions: [
      {
        id: "wtx_init_seed",
        timestamp: new Date().toISOString(),
        type: "DEPOSIT",
        amountSUsdCents: 2_500_000,
        balanceAfterSUsdCents: 2_500_000,
        ckbAddress: "ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqt435c3epyrupsscfh3q2864z77f9959qcpz942l",
        note: "Initial CKB Testnet sUSD funding deposit",
      },
    ],
  };
}

function defaultTreasury(): ProtocolTreasuryLedger {
  return {
    fxSettlementMarginUsdCents: 0,
    bondOriginationFeesUsdCents: 0,
    couponInterestShareUsdCents: 0,
    poolManagementFeesUsdCents: 0,
    totalProtocolRevenueUsdCents: 0,
    totalInvestorPrincipalDistributedUsdCents: 0,
    totalInvestorInterestDistributedUsdCents: 0,
    totalMerchantNetDeliveredUsdCents: 0,
    updatedAt: new Date().toISOString(),
  };
}

function safeJsonStringify(value: unknown, space?: number): string {
  return JSON.stringify(
    value,
    (_k, v) => (typeof v === "bigint" ? v.toString() : v),
    space,
  );
}

class TraceLogStore {
  private state: PersistedState;
  private sseClients = new Set<Response>();

  constructor() {
    this.state = this.load();
  }

  private load(): PersistedState {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as Partial<PersistedState>;
        const t = raw.treasury;
        return {
          trades: raw.trades ?? [],
          checkouts: raw.checkouts ?? [],
          liveBonds: raw.liveBonds ?? [],
          singleBondFundings: raw.singleBondFundings ?? [],
          allocations: raw.allocations ?? [],
          poolInvestments: raw.poolInvestments ?? [],
          investorWallet: raw.investorWallet
            ? {
                ...defaultInvestorWallet(),
                ...raw.investorWallet,
                transactions: raw.investorWallet.transactions ?? defaultInvestorWallet().transactions,
              }
            : defaultInvestorWallet(),
          coupons: raw.coupons ?? [],
          processedEvmTxHashes: raw.processedEvmTxHashes ?? [],
          treasury: t
            ? {
                ...defaultTreasury(),
                ...t,
              }
            : defaultTreasury(),
          xrayEvents: raw.xrayEvents ?? [],
          accounts: raw.accounts ?? [],
        };
      }
    } catch (err) {
      // Preserve a forensic backup if the state file is corrupted instead of silently wiping it
      try {
        if (fs.existsSync(STATE_FILE)) {
          const corruptBackup = `${STATE_FILE}.corrupt.${Date.now()}`;
          fs.copyFileSync(STATE_FILE, corruptBackup);
          console.error(
            `[TraceLogStore] Corrupted state.json backed up to ${corruptBackup}:`,
            err instanceof Error ? err.message : String(err),
          );
        }
      } catch {
        // Best-effort backup
      }
    }
    return {
      trades: [],
      checkouts: [],
      liveBonds: [],
      singleBondFundings: [],
      allocations: [],
      poolInvestments: [],
      investorWallet: defaultInvestorWallet(),
      coupons: [],
      processedEvmTxHashes: [],
      treasury: defaultTreasury(),
      xrayEvents: [],
      accounts: [],
    };
  }

  private save(): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const serialized = `${safeJsonStringify(this.state, 2)}\n`;
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, serialized, "utf8");
    try {
      fs.renameSync(tmpFile, STATE_FILE);
    } catch {
      fs.writeFileSync(STATE_FILE, serialized, "utf8");
      try {
        fs.unlinkSync(tmpFile);
      } catch {
        // Ignore temp cleanup error
      }
    }
  }

  getTrades(): TradeOrder[] {
    return this.state.trades;
  }

  getTrade(id: string): TradeOrder | undefined {
    return this.state.trades.find((t) => t.id === id);
  }

  upsertTrade(trade: TradeOrder): TradeOrder {
    const idx = this.state.trades.findIndex((t) => t.id === trade.id);
    if (idx >= 0) {
      this.state.trades[idx] = trade;
    } else {
      this.state.trades.unshift(trade);
    }
    this.save();
    return trade;
  }

  getCheckouts(): MerchantCheckoutEvent[] {
    return this.state.checkouts;
  }

  addCheckout(checkout: MerchantCheckoutEvent): MerchantCheckoutEvent {
    this.state.checkouts.unshift(checkout);
    if (this.state.checkouts.length > 200) {
      this.state.checkouts = this.state.checkouts.slice(0, 200);
    }
    this.save();
    return checkout;
  }

  hasProcessedEvmTx(txHash: string): boolean {
    return this.state.processedEvmTxHashes.includes(txHash.toLowerCase());
  }

  markEvmTxProcessed(txHash: string): void {
    const normalized = txHash.toLowerCase();
    if (!this.state.processedEvmTxHashes.includes(normalized)) {
      this.state.processedEvmTxHashes.unshift(normalized);
      if (this.state.processedEvmTxHashes.length > 500) {
        this.state.processedEvmTxHashes = this.state.processedEvmTxHashes.slice(0, 500);
      }
      this.save();
    }
  }

  getLiveBonds(): MerchantBondRecord[] {
    return this.state.liveBonds;
  }

  getLiveBond(id: string): MerchantBondRecord | undefined {
    return this.state.liveBonds.find((b) => b.id === id);
  }

  getActiveLiveBond(): MerchantBondRecord | undefined {
    return this.state.liveBonds.find(
      (b) => b.status === 1 && b.repaidUsdCents < b.principalUsdCents,
    );
  }

  upsertLiveBond(bond: MerchantBondRecord): MerchantBondRecord {
    const idx = this.state.liveBonds.findIndex((b) => b.id === bond.id);
    if (idx >= 0) {
      this.state.liveBonds[idx] = bond;
    } else {
      this.state.liveBonds.unshift(bond);
    }
    this.save();
    return bond;
  }

  getSingleBondFundings(): SingleBondFundingResult[] {
    return this.state.singleBondFundings;
  }

  addSingleBondFunding(funding: SingleBondFundingResult): SingleBondFundingResult {
    this.state.singleBondFundings.unshift(funding);
    this.save();
    return funding;
  }

  getAllocations(): BasketAllocationResult[] {
    return this.state.allocations;
  }

  addAllocation(allocation: BasketAllocationResult): BasketAllocationResult {
    this.state.allocations.unshift(allocation);
    this.save();
    return allocation;
  }

  getPoolInvestments(): PoolInvestmentRecord[] {
    return this.state.poolInvestments;
  }

  addPoolInvestment(investment: PoolInvestmentRecord): PoolInvestmentRecord {
    this.state.poolInvestments.unshift(investment);
    this.save();
    return investment;
  }

  getInvestorWallet(): InvestorWalletState {
    return this.state.investorWallet;
  }

  mutateInvestorWallet(params: {
    type: InvestorWalletTx["type"];
    amountSUsdCents: number;
    ckbAddress?: string;
    txHash?: Hex32;
    explorerUrl?: string;
    note: string;
  }): InvestorWalletState {
    const w = this.state.investorWallet;
    const amt = Math.round(params.amountSUsdCents);
    if (amt <= 0) {
      throw new Error("Wallet transaction amount must be positive.");
    }
    if (params.type === "WITHDRAW" || params.type === "POOL_INVEST") {
      if (amt > w.availableSUsdCents) {
        throw new Error(
          `Insufficient sUSD balance ($${(w.availableSUsdCents / 100).toFixed(2)} available, need $${(amt / 100).toFixed(2)}). Deposit sUSD first.`,
        );
      }
      w.availableSUsdCents -= amt;
      if (params.type === "WITHDRAW") w.totalWithdrawnSUsdCents += amt;
    } else {
      w.availableSUsdCents += amt;
      if (params.type === "DEPOSIT") w.totalDepositedSUsdCents += amt;
    }
    const addr = params.ckbAddress?.trim() || w.ckbAddress;
    if (params.ckbAddress?.trim()) {
      w.ckbAddress = addr;
    }
    w.transactions.unshift({
      id: `wtx_${crypto.randomBytes(5).toString("hex")}`,
      timestamp: new Date().toISOString(),
      type: params.type,
      amountSUsdCents: amt,
      balanceAfterSUsdCents: w.availableSUsdCents,
      ckbAddress: addr,
      txHash: params.txHash,
      explorerUrl: params.explorerUrl,
      note: params.note,
    });
    if (w.transactions.length > 200) {
      w.transactions = w.transactions.slice(0, 200);
    }
    this.save();
    return w;
  }

  getCoupons(): MicroCouponStreamEvent[] {
    return this.state.coupons;
  }

  addCoupon(coupon: MicroCouponStreamEvent): MicroCouponStreamEvent {
    this.state.coupons.unshift(coupon);
    this.save();
    return coupon;
  }

  getTreasury(): ProtocolTreasuryLedger {
    return this.state.treasury;
  }

  recordTreasuryDelta(delta: {
    fxSettlementMarginUsdCents?: number;
    bondOriginationFeesUsdCents?: number;
    couponInterestShareUsdCents?: number;
    poolManagementFeesUsdCents?: number;
    investorPrincipalUsdCents?: number;
    investorInterestUsdCents?: number;
    merchantNetUsdCents?: number;
  }): ProtocolTreasuryLedger {
    const t = this.state.treasury;
    t.fxSettlementMarginUsdCents += delta.fxSettlementMarginUsdCents ?? 0;
    t.bondOriginationFeesUsdCents += delta.bondOriginationFeesUsdCents ?? 0;
    t.couponInterestShareUsdCents += delta.couponInterestShareUsdCents ?? 0;
    t.poolManagementFeesUsdCents += delta.poolManagementFeesUsdCents ?? 0;
    t.totalProtocolRevenueUsdCents =
      t.fxSettlementMarginUsdCents +
      t.bondOriginationFeesUsdCents +
      t.couponInterestShareUsdCents +
      t.poolManagementFeesUsdCents;
    t.totalInvestorPrincipalDistributedUsdCents += delta.investorPrincipalUsdCents ?? 0;
    t.totalInvestorInterestDistributedUsdCents += delta.investorInterestUsdCents ?? 0;
    t.totalMerchantNetDeliveredUsdCents += delta.merchantNetUsdCents ?? 0;
    t.updatedAt = new Date().toISOString();
    this.save();
    return t;
  }

  getXRayEvents(limit = 100): XRayEvent[] {
    return this.state.xrayEvents.slice(0, limit);
  }

  emitXRay(params: {
    type: XRayEventType;
    badge: VerificationBadge;
    title: string;
    summary: string;
    node?: FiberNodeRole;
    txHash?: Hex32;
    explorerUrl?: string;
    paymentHash?: Hex32;
    invoiceHash?: Hex32;
    payload: Record<string, unknown>;
  }): XRayEvent {
    const event: XRayEvent = {
      id: `xray_${crypto.randomBytes(6).toString("hex")}`,
      timestamp: new Date().toISOString(),
      ...params,
    };
    this.state.xrayEvents.unshift(event);
    if (this.state.xrayEvents.length > 250) {
      this.state.xrayEvents = this.state.xrayEvents.slice(0, 250);
    }
    this.save();

    const frame = `event: xray\ndata: ${safeJsonStringify(event)}\n\n`;
    for (const res of this.sseClients) {
      try {
        res.write(frame);
      } catch {
        this.sseClients.delete(res);
      }
    }
    return event;
  }

  subscribeSse(res: Response): void {
    this.sseClients.add(res);
    res.on("close", () => {
      this.sseClients.delete(res);
    });
  }

  getAccounts(role?: PortalRole): StoredPortalAccount[] {
    if (!role) return this.state.accounts;
    return this.state.accounts.filter((a) => a.role === role);
  }

  findAccountByEmail(email: string, role?: PortalRole): StoredPortalAccount | undefined {
    const norm = email.trim().toLowerCase();
    return this.state.accounts.find(
      (a) => a.email.toLowerCase() === norm && (!role || a.role === role),
    );
  }

  upsertAccount(account: StoredPortalAccount): StoredPortalAccount {
    const idx = this.state.accounts.findIndex((a) => a.id === account.id);
    if (idx >= 0) {
      this.state.accounts[idx] = account;
    } else {
      this.state.accounts.unshift(account);
    }
    this.save();
    return account;
  }
}

export const traceStore = new TraceLogStore();
