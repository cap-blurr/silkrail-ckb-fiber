/**
 * ARCHITECTURE:
 *   ROLE: Express router for role-scoped portal onboarding and sign-in across African Merchant, Chinese Exporter, and Bond Investor workspaces.
 *   CALLED BY: apps/api/src/index.ts (mounted at /api/accounts) and apps/web RoleAuthGate / SilkRailContext.
 *   CALLS: node:crypto (async scrypt + timingSafeEqual), traceStore (getAccounts, findAccountByEmail, upsertAccount).
 *   ASSETS & STATE: Persists salted-hash portal profiles in apps/api/data/state.json and serves public demo workspace profiles.
 *   SECURITY INVARIANT: Validates input types/lengths/enums, rejects reserved demo emails on signup, uses async scrypt, and never exposes passwordHash/passwordSalt.
 */

import crypto from "node:crypto";
import { promisify } from "node:util";
import { Router } from "express";
import type { BankRail, PortalAccountProfile, PortalRole } from "@silkrail/shared";
import { traceStore, type StoredPortalAccount } from "../store/trace-log.js";

const scryptAsync = promisify(crypto.scrypt);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_BANK_RAILS = new Set<BankRail>([
  "HK_CHATS",
  "XTRANSFER_USD",
  "LIANLIAN_EXPORT",
  "CN_SWIFT_OUR",
]);

export const accountsRouter = Router();

const DEMO_ACCOUNTS: Record<PortalRole, PortalAccountProfile> = {
  merchant: {
    id: "demo_merchant_luthuli",
    role: "merchant",
    displayName: "Brian Kamau",
    companyName: "Luthuli Tech Hub Ltd",
    email: "merchant@silkrail.demo",
    country: "Kenya",
    phone: "+254712345678",
    taxId: "P051948271K",
    isDemo: true,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  exporter: {
    id: "demo_exporter_hqb",
    role: "exporter",
    displayName: "Chen Wei (陈伟)",
    companyName: "Huaqiangbei Mobile HK Ltd",
    email: "exporter@silkrail.demo",
    country: "Hong Kong / Shenzhen",
    bankRail: "HK_CHATS",
    beneficiaryAccount: "XT-USD-880291402",
    beneficiarySwift: "DHBKHKHHXXX",
    isDemo: true,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  investor: {
    id: "demo_investor_capital",
    role: "investor",
    displayName: "Amina Osei",
    companyName: "SilkRail Capital Desk",
    email: "investor@silkrail.demo",
    country: "Global",
    isDemo: true,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
};

function sanitizeAccount(acc: StoredPortalAccount): PortalAccountProfile {
  const { passwordHash: _h, passwordSalt: _s, ...pub } = acc;
  return pub;
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const derived = (await scryptAsync(password, salt, 32)) as Buffer;
  return derived.toString("hex");
}

function isValidRole(value: unknown): value is PortalRole {
  return value === "merchant" || value === "exporter" || value === "investor";
}

function asTrimmedString(value: unknown, maxLen = 160): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

accountsRouter.get("/demo", (_req, res) => {
  res.json({ demoAccounts: DEMO_ACCOUNTS });
});

accountsRouter.post("/signup", async (req, res) => {
  try {
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<
      string,
      unknown
    >;

    if (!isValidRole(body.role)) {
      res.status(400).json({ error: "Valid role (merchant, exporter, or investor) is required." });
      return;
    }

    const email = asTrimmedString(body.email, 160).toLowerCase();
    const displayName = asTrimmedString(body.displayName, 120);
    const companyName = asTrimmedString(body.companyName, 140) || displayName;
    const password = typeof body.password === "string" ? body.password : "";

    if (!email || !EMAIL_REGEX.test(email)) {
      res.status(400).json({ error: "A valid email address is required." });
      return;
    }
    if (displayName.length < 2) {
      res.status(400).json({ error: "Please enter your name or business contact name." });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 6 and 128 characters." });
      return;
    }

    let bankRail: BankRail | undefined;
    if (body.bankRail !== undefined) {
      if (typeof body.bankRail !== "string" || !ALLOWED_BANK_RAILS.has(body.bankRail as BankRail)) {
        res.status(400).json({
          error:
            "Invalid bankRail. Allowed values: HK_CHATS, XTRANSFER_USD, LIANLIAN_EXPORT, CN_SWIFT_OUR.",
        });
        return;
      }
      bankRail = body.bankRail as BankRail;
    }

    if (email === DEMO_ACCOUNTS[body.role].email) {
      res.status(409).json({
        error: `${email} is reserved for the live demo workspace. Click "Enter Live Demo Workspace" or register with your own email.`,
      });
      return;
    }

    const existing = traceStore.findAccountByEmail(email, body.role);
    if (existing) {
      res.status(409).json({
        error: `An account with ${email} already exists for the ${body.role} portal. Sign in instead.`,
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = await hashPassword(password, salt);
    const stored: StoredPortalAccount = {
      id: `acc_${body.role}_${crypto.randomBytes(5).toString("hex")}`,
      role: body.role,
      displayName,
      companyName,
      email,
      country:
        asTrimmedString(body.country, 80) ||
        (body.role === "merchant" ? "Kenya" : body.role === "exporter" ? "China / Hong Kong" : "Global"),
      phone: asTrimmedString(body.phone, 40) || undefined,
      taxId: asTrimmedString(body.taxId, 40) || undefined,
      bankRail,
      beneficiaryAccount: asTrimmedString(body.beneficiaryAccount, 80) || undefined,
      beneficiarySwift: asTrimmedString(body.beneficiarySwift, 32) || undefined,
      ckbAddress: asTrimmedString(body.ckbAddress, 140) || undefined,
      isDemo: false,
      createdAt: new Date().toISOString(),
      passwordSalt: salt,
      passwordHash,
    };

    traceStore.upsertAccount(stored);
    res.status(201).json({
      account: sanitizeAccount(stored),
      sessionToken: `sr_${crypto.randomBytes(16).toString("hex")}`,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

accountsRouter.post("/signin", async (req, res) => {
  try {
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<
      string,
      unknown
    >;

    if (!isValidRole(body.role)) {
      res.status(400).json({ error: "Valid role (merchant, exporter, or investor) is required." });
      return;
    }

    if (body.demo === true) {
      res.json({
        account: DEMO_ACCOUNTS[body.role],
        sessionToken: `sr_demo_${body.role}_${crypto.randomBytes(8).toString("hex")}`,
      });
      return;
    }

    const email = asTrimmedString(body.email, 160).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) {
      res.status(400).json({ error: "Email and password are required." });
      return;
    }
    if (password.length > 128) {
      res.status(400).json({ error: "Invalid password length." });
      return;
    }

    // Allow signing into the reserved demo email directly with any >= 6-char demo password
    if (email === DEMO_ACCOUNTS[body.role].email && password.length >= 6) {
      res.json({
        account: DEMO_ACCOUNTS[body.role],
        sessionToken: `sr_demo_${body.role}_${crypto.randomBytes(8).toString("hex")}`,
      });
      return;
    }

    const found = traceStore.findAccountByEmail(email, body.role);
    if (!found) {
      res.status(401).json({ error: "No account found for this portal. Create an account or use Live Demo." });
      return;
    }

    const expected = Buffer.from(found.passwordHash, "hex");
    const candidate = Buffer.from(await hashPassword(password, found.passwordSalt), "hex");
    if (expected.length !== candidate.length || !crypto.timingSafeEqual(expected, candidate)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    res.json({
      account: sanitizeAccount(found),
      sessionToken: `sr_${crypto.randomBytes(16).toString("hex")}`,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
