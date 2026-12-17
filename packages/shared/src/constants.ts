/**
 * ARCHITECTURE:
 *   ROLE: Shared CKB Testnet, RUSD UDT, Fiber v0.10.1, and cell-layout constants/helpers.
 *   CALLED BY: scripts/*, apps/api/*, and apps/web/*.
 *   CALLS: None (pure browser-safe TypeScript constants and integer-string formatters).
 *   ASSETS & STATE: Defines canonical Testnet RUSD type script, Fiber V2 reserves, and 145B/68B cell byte sizes.
 *   SECURITY INVARIANT: Uses BigInt fixed-point integer arithmetic only (no floating-point currency math).
 */

export const CKB_TESTNET_RPC = "https://testnet.ckb.dev/" as const;
export const CKB_TESTNET_RPC_FALLBACK = "https://testnet.ckbapp.dev/" as const;
export const CKB_TESTNET_EXPLORER = "https://explorer.nervos.org/aggron" as const;

export const FIBER_TESTNET_CURRENCY = "Fibt" as const;
export const FIBER_BASELINE_VERSION = "0.10.1" as const;

export const RUSD_DECIMALS = 8 as const;
export const RUSD_UNIT = 100_000_000n;
export const RUSD_PUBLIC_RELAY_MIN = 2_000_000_000n; // 20 RUSD

export interface SnakeCaseScript {
  readonly code_hash: `0x${string}`;
  readonly hash_type: "type" | "data" | "data1" | "data2";
  readonly args: `0x${string}`;
}

export interface CamelCaseScript {
  readonly codeHash: `0x${string}`;
  readonly hashType: "type" | "data" | "data1" | "data2";
  readonly args: `0x${string}`;
}

export const RUSD_TESTNET_TYPE_SCRIPT: SnakeCaseScript = {
  code_hash: "0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a",
  hash_type: "type",
  args: "0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b",
} as const;

export const RUSD_TESTNET_TYPE_SCRIPT_CCC: CamelCaseScript = {
  codeHash: RUSD_TESTNET_TYPE_SCRIPT.code_hash,
  hashType: RUSD_TESTNET_TYPE_SCRIPT.hash_type,
  args: RUSD_TESTNET_TYPE_SCRIPT.args,
} as const;

export const RUSD_CELL_DEP_TYPE_ID: SnakeCaseScript = {
  code_hash: "0x00000000000000000000000000000000000000000000000000545950455f4944",
  hash_type: "type",
  args: "0x97d30b723c0b2c66e9cb8d4d0df4ab5d7222cbb00d4a9a2055ce2e5d7f0d8b0f",
} as const;

export const XUDT_TESTNET_CODE_HASH =
  "0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb" as const;

export const XUDT_TESTNET_CELL_DEP_TYPE_ID: SnakeCaseScript = {
  code_hash: "0x00000000000000000000000000000000000000000000000000545950455f4944",
  hash_type: "type",
  args: "0x44ec8b96663e06cc94c8c468a4d46d7d9af69eaf418f6390c9f11bb763dda0ae",
} as const;

// Minimal module-scoped ambient typing so packages/shared compiles without @types/node
// while keeping literal `process.env.NEXT_PUBLIC_*` intact for Next.js static replacement.
declare const process: { env?: Record<string, string | undefined> } | undefined;

// SilkRail Testnet USD (sUSD) — official KnownScript.XUdt minted by hub lock_hash + 00000000 flags
// Used on Testnet because Stable++ RUSD Testnet entered Recovery Mode / Faucet Error #26.
export const SUSD_ISSUER_LOCK_HASH: `0x${string}` = (
  (typeof process !== "undefined" &&
    (process.env?.NEXT_PUBLIC_SUSD_ISSUER_LOCK_HASH || process.env?.SUSD_ISSUER_LOCK_HASH)) ||
  "0x7076eafab1d64e9296734a1f693bb2c6c24734befd663b105c86a3e07b6b9968"
) as `0x${string}`;

export const SUSD_TESTNET_TYPE_SCRIPT: SnakeCaseScript = {
  code_hash: XUDT_TESTNET_CODE_HASH,
  hash_type: "type",
  args: `${SUSD_ISSUER_LOCK_HASH}00000000`,
} as const;

export const SUSD_TESTNET_TYPE_SCRIPT_CCC: CamelCaseScript = {
  codeHash: SUSD_TESTNET_TYPE_SCRIPT.code_hash,
  hashType: SUSD_TESTNET_TYPE_SCRIPT.hash_type,
  args: SUSD_TESTNET_TYPE_SCRIPT.args,
} as const;

export const ACTIVE_FIBER_USD_SYMBOL = "sUSD" as const;
export const ACTIVE_FIBER_USD_SCRIPT: SnakeCaseScript = SUSD_TESTNET_TYPE_SCRIPT;
export const ACTIVE_FIBER_USD_SCRIPT_CCC: CamelCaseScript = SUSD_TESTNET_TYPE_SCRIPT_CCC;

export const FIBER_RESERVES = {
  CKB_NATIVE_SHANNONS: 10_000_000_000n,
  RUSD_UDT_SHANNONS: 18_100_000_000n,
  CKB_NATIVE_CKB: 100,
  RUSD_UDT_CKB: 181,
} as const;

export type FiberNodeRole = "merchant" | "hub" | "hk-desk";

export interface FiberNodeMeta {
  readonly role: FiberNodeRole;
  readonly rpcPort: number;
  readonly p2pPort: number;
  readonly announcedName: string;
  readonly minCkb: number;
  readonly minRusd: number;
}

export const FIBER_NODES: Readonly<Record<FiberNodeRole, FiberNodeMeta>> = {
  merchant: {
    role: "merchant",
    rpcPort: 8227,
    p2pPort: 8228,
    announcedName: "silkrail-merchant",
    minCkb: 500,
    minRusd: 50,
  },
  hub: {
    role: "hub",
    rpcPort: 8229,
    p2pPort: 8230,
    announcedName: "silkrail-hub",
    minCkb: 500,
    minRusd: 50,
  },
  "hk-desk": {
    role: "hk-desk",
    rpcPort: 8231,
    p2pPort: 8232,
    announcedName: "silkrail-hk-desk",
    minCkb: 500,
    minRusd: 20,
  },
} as const;

export const FIBER_TESTNET_BOOTNODES: readonly string[] = [
  "/ip4/54.179.226.154/tcp/8228/p2p/Qmes1EBD4yNo9Ywkfe6eRw9tG1nVNGLDmMud1xJMsoYFKy",
  "/ip4/16.163.7.105/tcp/8228/p2p/QmdyQWjPtbK4NWWsvy8s69NGJaQULwgeQDT5ZpNDrTNaeV",
];

export const TRIPLE_ENTRY_RECEIPT_BYTES = 145 as const;
export const MERCHANT_BOND_BYTES = 68 as const;

export const AI_MODEL_CONFIG = {
  PROVIDER: "Z.ai" as const,
  DEFAULT_BASE_URL: "https://api.z.ai/api/paas/v4" as const,
  DEFAULT_MODEL: "glm-5.3-flash" as const,
  FALLBACK_MODEL: "deterministic-hs-rules" as const,
} as const;

export const EVM_RELAYER_CONFIG = {
  NETWORK_NAME: "Base Sepolia" as const,
  CHAIN_ID: 84532 as const,
  DEFAULT_RPC_URL: "https://sepolia.base.org" as const,
  DEFAULT_USDC_CONTRACT: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" as const,
  DEFAULT_TREASURY_ADDRESS: "0x71C7656EC7ab88b098defB751B7401B5f6d8976F" as const,
  USDC_DECIMALS: 6 as const,
  REQUIRED_CONFIRMATIONS: 2 as const,
} as const;

export const WATERFALL_CONFIG = {
  DEFAULT_SWEEP_PCT: 10 as const,
  MIN_SWEEP_PCT: 5 as const,
  MAX_SWEEP_PCT: 20 as const,
  /** 82% of coupon interest income streams to BondShare investors (spec band: 80-85%). */
  INVESTOR_INTEREST_SHARE_BPS: 8200 as const,
  /** 18% of coupon interest income accrues to SilkRail Protocol Treasury (spec band: 15-20%). */
  PROTOCOL_INTEREST_SHARE_BPS: 1800 as const,
  /** 0.75% bond origination / facilitation fee (spec band: 0.5-1.0%). */
  BOND_ORIGINATION_FEE_BPS: 75 as const,
  /** 1.25% cross-border settlement FX margin (spec band: 1.0-1.5%). */
  SETTLEMENT_FX_MARGIN_BPS: 125 as const,
  /** 0.50% annualized diversified pool management fee. */
  POOL_MANAGEMENT_FEE_BPS: 50 as const,
} as const;

export const AIRWALLEX_SANDBOX_CONFIG = {
  DEFAULT_BASE_URL: "https://api-demo.airwallex.com" as const,
  RAIL_A_PAYMENT_METHOD: "LOCAL" as const,
  RAIL_B_PAYMENT_METHOD: "SWIFT" as const,
  RAIL_B_FEE_PAID_BY: "PAYER" as const, // OUR fee mode: zero correspondent shaving
} as const;

export const CORRIDOR_CONFIG = {
  KE_MPESA: {
    corridor: "KE_MPESA" as const,
    countryName: "Kenya",
    countryIso: "KE",
    currency: "KES" as const,
    provider: "FONBNK" as const,
    rail: "ke_safaricom_mpesa" as const,
    railLabel: "M-Pesa STK Push (Fonbnk · ke_safaricom)",
    taxIdLabel: "KRA PIN",
    defaultTaxId: "P051948271K",
    defaultFxRatePerUsd: 129.5,
  },
  NG_BANK: {
    corridor: "NG_BANK" as const,
    countryName: "Nigeria",
    countryIso: "NG",
    currency: "NGN" as const,
    provider: "QADI" as const,
    rail: "ng_bank_transfer" as const,
    railLabel: "NGN Bank Transfer (Qadi · ng-bank-rail-01)",
    taxIdLabel: "FIRS TIN",
    defaultTaxId: "10482910-0001",
    defaultFxRatePerUsd: 1580.0,
  },
} as const;

export function formatRusd(raw: bigint): string {
  const negative = raw < 0n;
  const abs = negative ? -raw : raw;
  const whole = abs / RUSD_UNIT;
  const frac = (abs % RUSD_UNIT).toString().padStart(RUSD_DECIMALS, "0").replace(/0+$/, "");
  const formatted = frac.length > 0 ? `${whole.toString()}.${frac}` : whole.toString();
  return negative ? `-${formatted}` : formatted;
}

export function parseRusd(amountStr: string): bigint {
  const trimmed = amountStr.trim();
  if (!/^\d+(\.\d{1,8})?$/.test(trimmed)) {
    throw new Error(`Invalid RUSD decimal string: "${amountStr}"`);
  }
  const [wholePart, fracPart = ""] = trimmed.split(".");
  const paddedFrac = fracPart.padEnd(RUSD_DECIMALS, "0");
  return BigInt(wholePart) * RUSD_UNIT + BigInt(paddedFrac);
}
