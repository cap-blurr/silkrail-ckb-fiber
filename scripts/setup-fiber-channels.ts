/**
 * ARCHITECTURE:
 *   ROLE: Connects merchant<->hub<->hk-desk peers, opens 30 RUSD channels, and runs a 1 RUSD Hold Invoice smoke test.
 *   CALLED BY: pnpm --dir scripts run fiber:setup (Phase 1 verification gate).
 *   CALLS: ./fiber-rpc.ts (FiberNodeClient over JSON-RPC to 8227, 8229, 8231).
 *   ASSETS & STATE: Opens 30 RUSD Fiber channels (reserving 181 CKB/side) and settles a 1 RUSD Hold Invoice.
 *   SECURITY INVARIANT: Uses crypto.randomBytes(32) preimage + sha256 payment_hash; verifies Inflight state before settleInvoice.
 */

import crypto from "node:crypto";
import { FIBER_NODES, RUSD_UNIT, formatRusd, parseRusd } from "@silkrail/shared";
import { FiberNodeClient } from "./fiber-rpc.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForChannelReady(
  client: FiberNodeClient,
  peerId: string,
  label: string,
  timeoutMs = 180_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const channels = await client.listChannels(peerId, false);
    const ready = channels.find(
      (c) => c.state.stateName.toUpperCase() === "CHANNEL_READY" && c.enabled,
    );
    if (ready) {
      console.log(`[${label}] ChannelReady: ${ready.channelId} (local=${formatRusd(BigInt(ready.localBalance))} RUSD)`);
      return ready.channelId;
    }
    const pending = channels[0]?.state?.stateName ?? "WAITING_FOR_FUNDING";
    console.log(`[${label}] Channel state: ${pending}...`);
    await sleep(5_000);
  }
  throw new Error(`Timed out waiting for CHANNEL_READY on ${label}`);
}

async function ensureChannel(
  sender: FiberNodeClient,
  receiverPeerId: string,
  fundingRusd: bigint,
  label: string,
): Promise<string> {
  const existing = await sender.listChannels(receiverPeerId, false);
  const active = existing.find((c) => !c.state.stateName.toUpperCase().includes("SHUTTING"));
  if (!active) {
    console.log(`[${label}] Opening ${formatRusd(fundingRusd)} RUSD channel...`);
    await sender.openRusdChannel(receiverPeerId, fundingRusd, false);
  } else {
    console.log(`[${label}] Existing channel found (${active.state.stateName}).`);
  }
  return waitForChannelReady(sender, receiverPeerId, label);
}

async function main(): Promise<void> {
  const merchant = new FiberNodeClient(`http://127.0.0.1:${FIBER_NODES.merchant.rpcPort}`);
  const hub = new FiberNodeClient(`http://127.0.0.1:${FIBER_NODES.hub.rpcPort}`);
  const hkDesk = new FiberNodeClient(`http://127.0.0.1:${FIBER_NODES["hk-desk"].rpcPort}`);

  const [mInfo, hInfo, dInfo] = await Promise.all([
    merchant.getNodeInfo(),
    hub.getNodeInfo(),
    hkDesk.getNodeInfo(),
  ]);

  console.log("Connected nodes:");
  console.log(`  merchant : ${mInfo.nodeId}`);
  console.log(`  hub      : ${hInfo.nodeId}`);
  console.log(`  hk-desk  : ${dInfo.nodeId}`);

  const hubAddr = hInfo.addresses[0] ?? `/ip4/127.0.0.1/tcp/${FIBER_NODES.hub.p2pPort}/p2p/${hInfo.nodeId}`;
  const deskAddr = dInfo.addresses[0] ?? `/ip4/127.0.0.1/tcp/${FIBER_NODES["hk-desk"].p2pPort}/p2p/${dInfo.nodeId}`;

  await merchant.connectPeer(hubAddr, true);
  await hub.connectPeer(deskAddr, true);
  console.log("Peers connected: merchant <-> hub <-> hk-desk");

  const channelAmount = parseRusd("30");
  await ensureChannel(merchant, hInfo.nodeId, channelAmount, "merchant->hub");
  await ensureChannel(hub, dInfo.nodeId, channelAmount, "hub->hk-desk");

  // Give gossip a moment to synchronize route graph across the 2 hops
  await sleep(3_000);

  // 1 RUSD Hold Invoice Smoke Test
  const preimageBytes = crypto.randomBytes(32);
  const preimage = `0x${preimageBytes.toString("hex")}` as const;
  const paymentHash = `0x${crypto.createHash("sha256").update(preimageBytes).digest("hex")}` as const;

  console.log("\n=== Running 1 RUSD Multi-Hop Hold Invoice Smoke Test ===");
  console.log(`paymentHash : ${paymentHash}`);

  const invoiceRes = await hkDesk.newHoldInvoice({
    amount: RUSD_UNIT,
    paymentHash,
    description: "silkrail-phase1-hold-smoke",
    expirySeconds: 3600,
  });
  console.log(`Hold Invoice: ${invoiceRes.invoiceAddress}`);

  await merchant.sendPayment(invoiceRes.invoiceAddress);

  // Verify TLC locks in Inflight status before revealing preimage
  let inflightSeen = false;
  for (let i = 0; i < 20; i++) {
    const pay = await merchant.getPayment(paymentHash);
    if (pay.status === "Inflight") {
      inflightSeen = true;
      console.log(`Payment status: ${pay.status} (TLC locked across merchant -> hub -> hk-desk!)`);
      break;
    }
    if (pay.status === "Failed") {
      throw new Error(`Hold payment failed before settle: ${pay.failedError ?? "unknown error"}`);
    }
    await sleep(500);
  }
  if (!inflightSeen) {
    throw new Error("Hold payment never reached Inflight state.");
  }

  // Reveal preimage on hk-desk -> atomic settlement
  await hkDesk.settleInvoice(paymentHash, preimage);
  console.log("Preimage revealed via settleInvoice; polling for Success...");

  for (let i = 0; i < 30; i++) {
    const pay = await merchant.getPayment(paymentHash);
    if (pay.status === "Success") {
      console.log(`Payment status: ${pay.status} (fee=${pay.fee})`);
      return;
    }
    if (pay.status === "Failed") {
      throw new Error(`Payment failed after settleInvoice: ${pay.failedError ?? "unknown error"}`);
    }
    await sleep(500);
  }
  throw new Error("Timed out waiting for Success after settleInvoice.");
}

main().catch((err) => {
  console.error("Fiber channel setup / Hold Invoice smoke test failed:", err);
  process.exit(1);
});
