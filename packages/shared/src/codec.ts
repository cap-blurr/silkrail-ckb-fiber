/**
 * ARCHITECTURE:
 *   ROLE: Byte-exact little-endian encoders/decoders for 145B TripleEntryReceiptData and 68B MerchantBondData.
 *   CALLED BY: apps/api/src/services/{ckb-receipt,credit-engine,bond-service}.ts and scripts/e2e-smoke.ts.
 *   CALLS: ./constants.js, ./types.js (pure Uint8Array / DataView browser-safe implementation).
 *   ASSETS & STATE: Serializes/deserializes onchain CKB Cell outputData matching Rust contracts/ byte-for-byte.
 *   SECURITY INVARIANT: Strict byte-length validation (145B / 68B) and exact 32-byte hash checks; zero float truncation.
 */

import { MERCHANT_BOND_BYTES, TRIPLE_ENTRY_RECEIPT_BYTES } from "./constants.js";
import type { BondStatus, Hex32, MerchantBondData, TripleEntryReceiptData } from "./types.js";

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error(`Invalid hex string: "${hex}"`);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): `0x${string}` {
  let out = "0x";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out as `0x${string}`;
}

function assertHex32(hex: Hex32, label: string): Uint8Array {
  const bytes = hexToBytes(hex);
  if (bytes.length !== 32) {
    throw new Error(`${label} must be exactly 32 bytes, got ${bytes.length}`);
  }
  return bytes;
}

export function encodeTripleEntryReceipt(receipt: TripleEntryReceiptData): Uint8Array {
  const buf = new Uint8Array(TRIPLE_ENTRY_RECEIPT_BYTES);
  const view = new DataView(buf.buffer);

  buf[0] = receipt.version & 0xff;
  buf.set(assertHex32(receipt.merchantLockHash, "merchantLockHash"), 1);
  buf.set(assertHex32(receipt.supplierIdHash, "supplierIdHash"), 33);
  buf.set(assertHex32(receipt.invoiceHash, "invoiceHash"), 65);
  buf.set(assertHex32(receipt.paymentHash, "paymentHash"), 97);
  view.setBigUint64(129, receipt.usdCents, true);
  view.setBigUint64(137, receipt.settledAt, true);
  return buf;
}

export function decodeTripleEntryReceipt(raw: Uint8Array | string): TripleEntryReceiptData {
  const buf = typeof raw === "string" ? hexToBytes(raw) : raw;
  if (buf.length !== TRIPLE_ENTRY_RECEIPT_BYTES) {
    throw new Error(
      `Invalid TripleEntryReceiptData length: expected ${TRIPLE_ENTRY_RECEIPT_BYTES}, got ${buf.length}`,
    );
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  return {
    version: buf[0],
    merchantLockHash: bytesToHex(buf.subarray(1, 33)),
    supplierIdHash: bytesToHex(buf.subarray(33, 65)),
    invoiceHash: bytesToHex(buf.subarray(65, 97)),
    paymentHash: bytesToHex(buf.subarray(97, 129)),
    usdCents: view.getBigUint64(129, true),
    settledAt: view.getBigUint64(137, true),
  };
}

export function encodeMerchantBond(bond: MerchantBondData): Uint8Array {
  const buf = new Uint8Array(MERCHANT_BOND_BYTES);
  const view = new DataView(buf.buffer);

  buf[0] = bond.version & 0xff;
  buf.set(assertHex32(bond.merchantLockHash, "merchantLockHash"), 1);
  view.setBigUint64(33, bond.principalUsdCents, true);
  view.setUint16(41, bond.couponBps, true);
  view.setBigUint64(43, bond.maturityEpoch, true);
  view.setBigUint64(51, bond.verified90dVolumeCents, true);
  view.setBigUint64(59, bond.repaidUsdCents, true);
  buf[67] = bond.status & 0xff;
  return buf;
}

export function decodeMerchantBond(raw: Uint8Array | string): MerchantBondData {
  const buf = typeof raw === "string" ? hexToBytes(raw) : raw;
  if (buf.length !== MERCHANT_BOND_BYTES) {
    throw new Error(
      `Invalid MerchantBondData length: expected ${MERCHANT_BOND_BYTES}, got ${buf.length}`,
    );
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const status = buf[67];
  if (status > 3) {
    throw new Error(`Invalid MerchantBondData status: ${status}`);
  }
  return {
    version: buf[0],
    merchantLockHash: bytesToHex(buf.subarray(1, 33)),
    principalUsdCents: view.getBigUint64(33, true),
    couponBps: view.getUint16(41, true),
    maturityEpoch: view.getBigUint64(43, true),
    verified90dVolumeCents: view.getBigUint64(51, true),
    repaidUsdCents: view.getBigUint64(59, true),
    status: status as BondStatus,
  };
}
