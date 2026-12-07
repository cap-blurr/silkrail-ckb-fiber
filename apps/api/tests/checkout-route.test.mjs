import assert from "node:assert/strict";
import test from "node:test";
import {
  ACTIVE_FIBER_USD_SCRIPT_CCC, checkoutRouteIssue, fiberRpcUrl, isPaymentAsset,
} from "@silkrail/shared";

function channel(peer, availableRaw) {
  return { peer, availableRaw, outgoing: true, symbol: "sUSD", feeMillionths: "0x3e8" };
}
function route() {
  return [
    { role: "merchant", pubkey: "A", online: true, channels: [channel("B", "100100000")] },
    { role: "hub", pubkey: "B", online: true, channels: [channel("C", "100000000")] },
    { role: "hk-desk", pubkey: "C", online: true, channels: [] },
  ];
}
test("one sUSD can clear both hops including the hub fee", () => {
  const nodes = route();
  assert.equal(checkoutRouteIssue(nodes, "1"), null);
  nodes[0].channels[0].availableRaw = "100099999";
  assert.match(checkoutRouteIssue(nodes, "1"), /forwarding fee/);
});
test("checkout explains an offline desk, a disabled channel, or low outbound liquidity", () => {
  const nodes = route();
  nodes[2].online = false;
  assert.match(checkoutRouteIssue(nodes, "1"), /hk-desk.*offline/);
  nodes[2].online = true;
  nodes[1].channels[0].outgoing = false;
  assert.match(checkoutRouteIssue(nodes, "1"), /ready sUSD channel to the HK desk/);
  nodes[1].channels[0].outgoing = true;
  nodes[1].channels[0].availableRaw = "99999999";
  assert.match(checkoutRouteIssue(nodes, "1"), /hub needs 1 sUSD/);
});
test("a direct channel or a channel in another asset cannot qualify the hub route", () => {
  const nodes = route();
  nodes[0].channels = [channel("C", "999999999"), { ...channel("B", "999999999"), symbol: "CKB" }];
  assert.match(checkoutRouteIssue(nodes, "1"), /merchant needs a ready sUSD channel/);
  assert.equal(isPaymentAsset(null), false);
  assert.equal(isPaymentAsset({ ...ACTIVE_FIBER_USD_SCRIPT_CCC, args: "0x01" }), false);
  assert.equal(isPaymentAsset(ACTIVE_FIBER_USD_SCRIPT_CCC), true);
});
test("both tools can select the local HK desk RPC while preserving the default", () => {
  assert.equal(fiberRpcUrl("hk-desk", {}), "http://127.0.0.1:8231");
  assert.equal(fiberRpcUrl("hk-desk", { FIBER_HK_DESK_RPC: "http://127.0.0.1:8237" }), "http://127.0.0.1:8237");
});

test("an unfunded webhook leaves the quote available and creates no invoice", async (t) => {
  const { tradesRouter } = await import("../src/routes/trades.ts");
  const { fiberOrchestrator } = await import("../src/services/fiber-orchestrator.ts");
  const { traceStore } = await import("../src/store/trace-log.ts");
  const trade = { id: "route-check", stage: "QADI_QUOTED", fiberScaleSUsd: "1" };
  const nodes = route();
  nodes[1].channels = [];
  t.mock.method(traceStore, "getTrade", () => trade);
  const save = t.mock.method(traceStore, "upsertTrade", () => {});
  const create = t.mock.method(fiberOrchestrator, "createSupplierHoldInvoice", () => assert.fail());
  t.mock.method(fiberOrchestrator, "getClusterStatus", async () => ({ nodes }));
  const handler = tradesRouter.stack.find(layer => layer.route?.path === "/:id/qadi-webhook").route.stack[0].handle;
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await handler({ params: { id: trade.id }, body: {} }, res);
  assert.equal(res.code, 409);
  assert.match(res.body.error, /hub needs a ready sUSD channel/);
  assert.equal(trade.stage, "QADI_QUOTED");
  assert.equal(save.mock.callCount(), 0);
  assert.equal(create.mock.callCount(), 0);
});

test("a refund waits for terminal payer failure after desk cancellation", async (t) => {
  const { FiberOrchestrator } = await import("../src/services/fiber-orchestrator.ts");
  const { traceStore } = await import("../src/store/trace-log.ts");
  const service = new FiberOrchestrator();
  let cancelled = false;
  service.hkDesk.getInvoice = async () => ({ status: cancelled ? "Cancelled" : "Received" });
  service.hkDesk.cancelInvoice = async () => { cancelled = true; };
  let polls = 0;
  service.merchant.getPayment = async () => ({ status: ++polls > 1 ? "Failed" : "Inflight" });
  const emit = t.mock.method(traceStore, "emitXRay", () => {});
  await service.cancelHoldInvoice("0x01", "0x02");
  assert.equal(polls, 2);
  assert.equal(emit.mock.calls[0].arguments[0].type, "FIBER_HOLD_CANCELLED");
});
