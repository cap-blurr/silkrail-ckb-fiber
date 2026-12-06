/**
 * ARCHITECTURE:
 *   ROLE: In-memory + JSON-persisted protocol state store and SSE event bus for Live Protocol X-Ray.
 *   CALLED BY: All apps/api/src/services/* and apps/api/src/routes/*.
 *   CALLS: node:fs, node:crypto, @silkrail/shared types.
 *   ASSETS & STATE: Persists trades, merchant bonds, basket allocations, micro-coupons, and X-Ray events in apps/api/data/state.json.
 *   SECURITY INVARIANT: Never persists private keys or API secrets; sanitizes SSE streams with explicit LIVE/SIMULATED badges.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Response } from "express";
import type {
  BasketAllocationResult,
  MerchantBondRecord,
  MicroCouponStreamEvent,
  TradeOrder,
  XRayEvent,
  XRayEventType,
  VerificationBadge,
  Hex32,
  FiberNodeRole,
} from "@silkrail/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "..", "..", "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");

export interface PersistedState {
  trades: TradeOrder[];
  liveBonds: MerchantBondRecord[];
  allocations: BasketAllocationResult[];
  coupons: MicroCouponStreamEvent[];
  xrayEvents: XRayEvent[];
}

const DEFAULT_STATE: PersistedState = {
  trades: [],
  liveBonds: [],
  allocations: [],
  coupons: [],
  xrayEvents: [],
};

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
        return {
          trades: raw.trades ?? [],
          liveBonds: raw.liveBonds ?? [],
          allocations: raw.allocations ?? [],
          coupons: raw.coupons ?? [],
          xrayEvents: raw.xrayEvents ?? [],
        };
      }
    } catch {
      // Fall back to clean state if state file is corrupted
    }
    return {
      trades: [],
      liveBonds: [],
      allocations: [],
      coupons: [],
      xrayEvents: [],
    };
  }

  private save(): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, `${JSON.stringify(this.state, null, 2)}\n`, "utf8");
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

  getLiveBonds(): MerchantBondRecord[] {
    return this.state.liveBonds;
  }

  getLiveBond(id: string): MerchantBondRecord | undefined {
    return this.state.liveBonds.find((b) => b.id === id);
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

  getAllocations(): BasketAllocationResult[] {
    return this.state.allocations;
  }

  addAllocation(allocation: BasketAllocationResult): BasketAllocationResult {
    this.state.allocations.unshift(allocation);
    this.save();
    return allocation;
  }

  getCoupons(): MicroCouponStreamEvent[] {
    return this.state.coupons;
  }

  addCoupon(coupon: MicroCouponStreamEvent): MicroCouponStreamEvent {
    this.state.coupons.unshift(coupon);
    this.save();
    return coupon;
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

    const frame = `event: xray\ndata: ${JSON.stringify(event)}\n\n`;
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
}

export const traceStore = new TraceLogStore();
