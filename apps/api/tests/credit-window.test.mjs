import assert from "node:assert/strict";
import test from "node:test";
import { ccc } from "@ckb-ccc/shell";
import { encodeTripleEntryReceipt } from "@silkrail/shared";
import { computeCreditScore } from "../src/services/credit-engine.ts";

test("only distinct settlements within the last 90 days back the merchant's bond", async (t) => {
  const now = Date.UTC(2026, 11, 7, 12);
  t.mock.method(Date, "now", () => now);
  const end = BigInt(now / 1000);
  const start = end - 90n * 86400n;
  const hash = (n) => "0x" + n.toString(16).padStart(64, "0");
  const merchant = hash(10);

  function cell(index, payment, settledAt, owner = merchant) {
    const outputData = encodeTripleEntryReceipt({
      version: 1, merchantLockHash: owner, supplierIdHash: hash(payment),
      invoiceHash: hash(15), paymentHash: hash(payment), usdCents: 10000n, settledAt,
    });
    return { outputData, outPoint: { txHash: hash(index), index: 0 } };
  }

  t.mock.method(ccc.ClientPublicTestnet.prototype, "findCellsByType", async function* () {
    yield cell(1, 1, start - 1n);
    yield cell(2, 1, start);
    yield cell(3, 2, end);
    yield cell(4, 2, end);
    yield cell(5, 3, end + 1n);
    yield cell(6, 4, end, hash(11));
  });

  const score = await computeCreditScore(merchant);
  assert.equal(score.verified90dVolumeCents, 20000);
  assert.equal(score.receiptCount, 2);
  assert.equal(score.uniqueSuppliers, 2);
  assert.deepEqual(score.receiptOutPoints, [
    { txHash: hash(2), index: 0 },
    { txHash: hash(3), index: 0 },
  ]);
});
