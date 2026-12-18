# SilkRail Production Fiber Network (`fnn v0.10.1`) Testing Guide

Use this guide to test and verify the live 3-node **Fiber Network `v0.10.1`** cluster running in production at **`https://silkrail.duckdns.org`**.

---

## 1. Production Fiber Cluster Topology

All three `fnn v0.10.1` nodes run inside the `silkrail-fiber` container on Nervos CKB Public Testnet (`currency: "Fibt"`, whitelisted `sUSD` xUDT):

| Role | Loopback RPC (VPS only) | Node Pubkey | Live `ChannelReady` Channels (`sUSD`) |
| :--- | :--- | :--- | :--- |
| **`merchant`** | `127.0.0.1:8227` | `023ea98e322b8129be1cd84c3570f26197ee8376cb31d78585d0e95f99c8cb60a1` | `merchant <-> hub` (`0x9546312b...`, `0x3dbec707...`) |
| **`hub`** | `127.0.0.1:8229` | `03709e4979c174421e026203557f5a07f84c79ee6e943498cb1d271782194cb09c` | Bridges `merchant <-> hub <-> hk-desk` |
| **`hk-desk`** | `127.0.0.1:8231` | `03c5462e5fc7996f8e63ec089aa8d3e18cdc9f3f97d65b583b82da9d9da6c0bef0` | `hub <-> hk-desk` (`0xaf59583b...`) |

> **Security Note:** Raw Fiber JSON-RPC ports (`8227/8229/8231`) are intentionally bound to `127.0.0.1` on the VPS (never exposed publicly without Biscuit auth). Use **Part 1** from any browser/terminal over HTTPS, or **Part 2** if you have SSH access to the VPS.

---

## 2. Part 1 — Public HTTPS Verification (No SSH Required, ~6 min)

### Test 1: Inspect Live Nodes, Channels & `sUSD` Balances
Run in any terminal:
```bash
curl -s https://silkrail.duckdns.org/api/health | jq '{
  ok,
  deployedScriptsActive,
  nodes: [.cluster.nodes[] | {
    role,
    version,
    online,
    localBalance: .totalLocalBalance,
    remoteBalance: .totalRemoteBalance,
    channels: [.channels[] | { channelId, state, localBalance, remoteBalance }]
  }]
}'
```
**Expected:**
- `ok: true`, `deployedScriptsActive: true`
- All 3 nodes (`merchant`, `hub`, `hk-desk`) report `"version": "0.10.1"`, `"online": true`, and `"state": "ChannelReady"`.
- **In Browser:** Open `https://silkrail.duckdns.org`, click **On-Chain Proof (`3/3`)** in the top bar, and confirm all 3 nodes show green online dots with live `Out / In` `sUSD` balances.

> Record the current `totalLocalBalance` for `merchant`, `hub`, and `hk-desk` before running Tests 2–5 so you can observe real off-chain `sUSD` balance shifts after each payment.

---

### Test 2: Single-Hop Off-Chain Delivery (`hub -> merchant`, <250ms)
Exercises Loop 1 counter checkout delivery over the `hub <-> merchant` Fiber channel.

- **Via UI:**
  1. Open `https://silkrail.duckdns.org/merchant` → click **Enter Live Demo Workspace**.
  2. Click **New buyer #** (important: reusing the same phone 3× trips the anti-wash-sale covenant guard).
  3. Click **Send M-Pesa Prompt · KES 155,000**.
- **Or via `curl`:**
  ```bash
  curl -s -X POST https://silkrail.duckdns.org/api/checkouts \
    -H "Content-Type: application/json" \
    -H "Origin: https://silkrail.duckdns.org" \
    -d '{"corridor":"KE_MPESA","localAmount":155000,"skuDescription":"Fiber Prod Test","customerPhone":"+254799112233","sweepPct":10}' \
    | jq '.checkout | { id, fiber: .merchantFiberDelivery, bondAutoDeducted }'
  ```
- **Verify:**
  - `status: "Success"`, sub-second `latencyMs` (~150–300ms), and 32-byte `paymentHash`.
  - Re-run Test 1 `/api/health`: `merchant.totalLocalBalance` increased and `hub.totalLocalBalance` decreased by the exact `amountSUsd`.

---

### Test 3: Multi-Hop Hold Invoice Lock & Preimage Settle (`merchant -> hub -> hk-desk`)
Exercises the full 2-hop Fiber Hold Invoice escrow (`merchant -> hub -> hk-desk`) plus CKB L1 `145B TripleEntryReceiptCell` anchoring.

1. Open **Tab 1:** `https://silkrail.duckdns.org/merchant/pay-supplier` and **Tab 2:** `https://silkrail.duckdns.org/exporter` (click **Enter Live Demo Workspace** on both).
2. In **Tab 1 (`/merchant/pay-supplier`)**:
   - Click **HK CHATS Sample** (verifies live AI proforma extraction) → click **Create KES M-Pesa Quote & SAFE Invoice**.
   - Click **Lock Escrow Only (Hand off to Exporter Portal)**.
   - Confirm Stage 2 (`Fiber Hold Escrow Locked`) turns green (`stage: "FIBER_HOLD_LOCKED"` — TLC is now `Inflight -> Received` on `hk-desk`, preimage withheld).
3. In **Tab 2 (`/exporter`)**:
   - Watch the locked order appear automatically via SSE in **Action Required — Confirm Dispatch & Claim USD**.
   - Click **Confirm Dispatch & Release USD** (`确认发货并释放美元汇款`).
4. **Verify:**
   - Order moves to **Settled (CKB Anchored)** with a clickable **CKB Proof** Explorer link.
   - Re-run Test 1 `/api/health`: `hk-desk.totalLocalBalance` increased by the trade's scaled `sUSD` amount, and `merchant.totalLocalBalance` decreased by `amount + hub fee`.

---

### Test 4: 0-Gas Atomic Hold Invoice Cancel (`cancel_invoice` Refund)
Verifies that a rejected China bank payout cancels the Fiber Hold Invoice on `hk-desk` and atomically unlocks the merchant's TLC with **zero CKB L1 gas**.

1. In `https://silkrail.duckdns.org/merchant/pay-supplier`, create a fresh quote (**Create KES M-Pesa Quote & SAFE Invoice**).
2. Click **Test Bank Rejection → 0-Gas Atomic Refund**.
3. **Verify:**
   - Trade transitions to **`CANCELLED_REFUNDED`**.
   - Open **On-Chain Proof (`3/3`)** → confirm `FIBER_HOLD_LOCKED` → `CHINA_PAYOUT_FAILED` → `FIBER_HOLD_CANCELLED` events with **no CKB receipt tx**.
   - Re-run Test 1 `/api/health`: net `merchant` and `hk-desk` `sUSD` balances remain unchanged.

---

### Test 5: Pay-As-You-Sell Micro-Coupon (`merchant -> hub`) + Live SSE Stream
1. *(Optional)* In a separate terminal, watch real-time Fiber events stream over HTTPS:
   ```bash
   curl -N https://silkrail.duckdns.org/api/xray/stream
   ```
2. Open `https://silkrail.duckdns.org/merchant/loans` and click **Record 10% M-Pesa Sweep** on an active live bond.
3. **Verify:**
   - Sub-250ms Fiber `sUSD` payment fires from `merchant -> hub` (`COUPON_STREAMED` event appears immediately in the SSE stream and **On-Chain Proof** drawer).
   - `hub.totalLocalBalance` increases and `merchant.totalLocalBalance` decreases by the micro-coupon `sUSD` amount.

---

## 3. Part 2 — Direct `fnn v0.10.1` JSON-RPC Checks (VPS SSH Only, ~3 min)

If you have SSH access to the Contabo VPS (`ssh root@<VPS_IP>`), you can query the 3 Fiber nodes directly on loopback (`8227` = `merchant`, `8229` = `hub`, `8231` = `hk-desk`):

### 1. Check Container Health & Fiber Logs
```bash
docker ps --filter name=silkrail --format 'table {{.Names}}\t{{.Status}}'
docker logs --tail 40 silkrail-fiber
```

### 2. Query `node_info` Across All 3 Nodes
```bash
for port in 8227 8229 8231; do
  echo "=== PORT $port ==="
  curl -s -X POST http://127.0.0.1:$port \
    -H "Content-Type: application/json" \
    -d '{"jsonrpc":"2.0","id":1,"method":"node_info","params":[]}' | jq '.result | { version, node_id, node_name, channel_count, peers_count }'
done
```

### 3. Inspect `list_peers` and `list_channels` on `hub` (`:8229`)
```bash
curl -s -X POST http://127.0.0.1:8229 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"list_peers","params":[]}' | jq '.result.peers | length'

curl -s -X POST http://127.0.0.1:8229 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"list_channels","params":[{}]}' | jq '.result.channels[] | { channel_id, state: .state.state_name, local_balance, remote_balance, enabled }'
```

### 4. Inspect Any Live Payment by `paymentHash` on `merchant` (`:8227`)
Replace `<PAYMENT_HASH>` with any `0x...` `paymentHash` observed in Part 1:
```bash
curl -s -X POST http://127.0.0.1:8227 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"get_payment","params":[{"payment_hash":"<PAYMENT_HASH>"}]}' | jq '.result'
```

---

## 4. Operational Notes While Testing Prod

- **Avoid tripping the anti-wash-sale guard:** Always click **New buyer #** (or use a distinct `+2547...` number) when running multiple Loop 1 checkouts on `/merchant`.
- **Keep channel liquidity balanced:** Loop 2A supplier wires move `sUSD` `merchant -> hub -> hk-desk`; Loop 1 checkouts move `sUSD` `hub -> merchant`. Both sides currently have ~`95–99 sUSD` of headroom (hundreds of scaled `0.25–1.50 sUSD` demo runs).
- **Do not run `fiber:setup` again unless channels close:** The live channels are already funded and `ChannelReady`.
