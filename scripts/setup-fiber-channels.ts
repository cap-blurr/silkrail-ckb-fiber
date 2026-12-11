/**
 * ARCHITECTURE:
 *   ROLE: Connects merchant<->hub<->hk-desk peers, opens public 100 sUSD channels, and runs a 1 sUSD Hold Invoice test.
 *   CALLED BY: pnpm --dir scripts run fiber:setup (Phase 1B verification gate).
 *   CALLS: ./fiber-rpc.ts (FiberNodeClient over JSON-RPC to 8227, 8229, 8231).
 *   ASSETS & STATE: Opens live Testnet sUSD channels (reserving 181 CKB/side) and settles a 1 sUSD Hold Invoice.
 *   SECURITY INVARIANT: Generates 32B crypto.randomBytes preimage + sha256 paymentHash; verifies Inflight before settleInvoice.
 */

import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import {
  ACTIVE_FIBER_USD_SYMBOL,
  FIBER_NODES,
  RUSD_UNIT,
  fiberRpcUrl,
  formatRusd,
  isPaymentAsset,
  parseRusd,
} from "@silkrail/shared";
import { FiberNodeClient } from "./fiber-rpc.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForChannelReady(
  client: FiberNodeClient,
  pubkey: string,
  label: string,
  minLocalBalance = 1n,
  timeoutMs = 240_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const channels = await client.listChannels(pubkey, false);
    const readyChannels = channels.filter(
      (c) =>
        isPaymentAsset(c.fundingUdtTypeScript) &&
        c.state.stateName.replace(/_/g, "").toUpperCase() === "CHANNELREADY" &&
        c.enabled,
    );
    const totalLocal = readyChannels.reduce((sum, c) => sum + BigInt(c.localBalance), 0n);
    if (readyChannels.length > 0 && totalLocal >= minLocalBalance) {
      const latest = readyChannels[readyChannels.length - 1];
      console.log(
        `[${label}] CHANNEL_READY (${readyChannels.length}ch) | totalLocal=${formatRusd(totalLocal)} ${ACTIVE_FIBER_USD_SYMBOL} | latest=${latest.channelId}`,
      );
      return latest.channelId;
    }
    const pending = channels.map((c) => c.state.stateName).join(", ") || "WAITING_FOR_FUNDING";
    console.log(`[${label}] Channel states: ${pending}...`);
    await sleep(5_000);
  }
  throw new Error(`Timed out waiting for CHANNEL_READY on ${label}`);
}

async function ensureChannel(
  sender: FiberNodeClient,
  receiverPubkey: string,
  fundingAmount: bigint,
  label: string,
): Promise<string> {
  const existing = await sender.listChannels(receiverPubkey, false);
  const activeChannels = existing.filter(
    (c) =>
      isPaymentAsset(c.fundingUdtTypeScript) &&
      !c.state.stateName.toUpperCase().includes("SHUTTING"),
  );
  const totalLocal = activeChannels.reduce((sum, c) => sum + BigInt(c.localBalance), 0n);
  const minThreshold = fundingAmount / 2n;

  if (activeChannels.length === 0 || totalLocal < minThreshold) {
    console.log(
      `[${label}] Outbound local=${formatRusd(totalLocal)} ${ACTIVE_FIBER_USD_SYMBOL} (< ${formatRusd(minThreshold)}); opening public ${formatRusd(fundingAmount)} ${ACTIVE_FIBER_USD_SYMBOL} channel...`,
    );
    const res = await sender.openUsdChannel(receiverPubkey, fundingAmount, true);
    console.log(`[${label}] temporary_channel_id=${res.temporaryChannelId}`);
  } else {
    console.log(
      `[${label}] Existing bidirectional capacity OK (${activeChannels.length}ch, local=${formatRusd(totalLocal)} ${ACTIVE_FIBER_USD_SYMBOL}).`,
    );
    return activeChannels[0].channelId;
  }
  return waitForChannelReady(sender, receiverPubkey, label, minThreshold);
}

async function main(): Promise<void> {
  dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
  const merchant = new FiberNodeClient(fiberRpcUrl("merchant", process.env));
  const hub = new FiberNodeClient(fiberRpcUrl("hub", process.env));
  const hkDesk = new FiberNodeClient(fiberRpcUrl("hk-desk", process.env));

  const [mInfo, hInfo, dInfo] = await Promise.all([
    merchant.getNodeInfo(),
    hub.getNodeInfo(),
    hkDesk.getNodeInfo(),
  ]);

  console.log("Connected Fiber v0.10.1 nodes:");
  console.log(`  merchant : ${mInfo.pubkey}`);
  console.log(`  hub      : ${hInfo.pubkey}`);
  console.log(`  hk-desk  : ${dInfo.pubkey}`);

  await merchant.connectPeer(
    process.env.FIBER_HUB_P2P || `/ip4/127.0.0.1/tcp/${FIBER_NODES.hub.p2pPort}`,
    false,
  );
  await hub.connectPeer(
    process.env.FIBER_HK_DESK_P2P || `/ip4/127.0.0.1/tcp/${FIBER_NODES["hk-desk"].p2pPort}`,
    false,
  );
  await sleep(1_500);
  console.log("Peers connected: merchant <-> hub <-> hk-desk");

  // Fund 100 sUSD per hop — INCLUDING bidirectional hub->merchant so Loop 1 POS Checkout Ingress
  // (hub -> merchant) and Loop 2 Supplier Hold Invoices (merchant -> hub -> hk-desk) BOTH have ~100 sUSD capacity!
  const channelAmount = parseRusd("100");
  await ensureChannel(merchant, hInfo.pubkey, channelAmount, "merchant->hub");
  await ensureChannel(hub, mInfo.pubkey, channelAmount, "hub->merchant");
  await ensureChannel(hub, dInfo.pubkey, channelAmount, "hub->hk-desk");

  // Wait briefly for channel announcements to propagate across the 2-hop graph
  await sleep(4_000);

  // 1 sUSD Multi-Hop Hold Invoice Smoke Test
  const preimageBytes = crypto.randomBytes(32);
  const preimage = `0x${preimageBytes.toString("hex")}` as const;
  const paymentHash = `0x${crypto.createHash("sha256").update(preimageBytes).digest("hex")}` as const;

  console.log(`\n=== Running 1 ${ACTIVE_FIBER_USD_SYMBOL} Multi-Hop Hold Invoice Smoke Test ===`);
  console.log(`paymentHash : ${paymentHash}`);

  const invoiceRes = await hkDesk.newHoldInvoice({
    amount: RUSD_UNIT,
    paymentHash,
    description: "silkrail-phase1-hold-smoke",
    expirySeconds: 3600,
  });
  console.log(`Hold Invoice: ${invoiceRes.invoiceAddress}`);

  // Send payment with brief retry in case gossip graph is still indexing the fresh channel
  let sent = false;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const res = await merchant.sendPayment(invoiceRes.invoiceAddress);
      console.log(`sendPayment initiated: status=${res.status}`);
      sent = true;
      break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`Attempt ${attempt}/6 waiting for route graph sync: ${msg}`);
      await sleep(3_000);
    }
  }
  if (!sent) {
    throw new Error("Could not route multi-hop payment after waiting for channel graph sync.");
  }

  let inflightSeen = false;
  for (let i = 0; i < 30; i++) {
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

  // Wait for the multi-hop TLC to arrive at hk-desk (invoice status: Open -> Received)
  let receivedAtDesk = false;
  for (let i = 0; i < 40; i++) {
    const inv = await hkDesk.getInvoice(paymentHash);
    if (inv.status === "Received") {
      receivedAtDesk = true;
      console.log(`HK Desk invoice status: ${inv.status} (Hold TLC held at destination!)`);
      break;
    }
    await sleep(300);
  }
  if (!receivedAtDesk) {
    throw new Error("Timed out waiting for hk-desk Hold Invoice status to reach Received.");
  }

  // Reveal preimage on hk-desk -> atomic settlement
  await hkDesk.settleInvoice(paymentHash, preimage);
  console.log("Preimage revealed via settle_invoice; polling for Success...");

  for (let i = 0; i < 30; i++) {
    const pay = await merchant.getPayment(paymentHash);
    if (pay.status === "Success") {
      console.log(`Payment status: ${pay.status} (fee=${pay.fee})`);
      const [mCh, hCh] = await Promise.all([
        merchant.listChannels(hInfo.pubkey, false),
        hub.listChannels(dInfo.pubkey, false),
      ]);
      console.log(
        `Updated merchant->hub local=${formatRusd(BigInt(mCh[0].localBalance))} ${ACTIVE_FIBER_USD_SYMBOL}, hub->hk-desk local=${formatRusd(BigInt(hCh[0].localBalance))} ${ACTIVE_FIBER_USD_SYMBOL}`,
      );
      return;
    }
    if (pay.status === "Failed") {
      throw new Error(`Payment failed after settle_invoice: ${pay.failedError ?? "unknown error"}`);
    }
    await sleep(500);
  }
  throw new Error("Timed out waiting for Success after settle_invoice.");
}

main().catch((err) => {
  console.error("Fiber channel setup / Hold Invoice smoke test failed:", err);
  process.exit(1);
});
