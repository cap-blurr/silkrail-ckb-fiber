/**
 * ARCHITECTURE:
 *   ROLE: Unit & regression tests for /api/accounts covering signup validation, reserved demo email collision, async scrypt password verification, and credential sanitization.
 *   CALLED BY: pnpm --dir apps/api run test (node --import tsx --test tests/*.test.mjs).
 *   CALLS: apps/api/src/routes/accounts.ts, apps/api/src/store/trace-log.ts (mocked in-memory).
 *   ASSETS & STATE: Isolated in-memory account map per test (never writes to apps/api/data/state.json).
 *   SECURITY INVARIANT: Verifies passwordHash/passwordSalt are never leaked and malformed/non-string JSON payloads return clean 400 responses instead of uncaught 500s.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { accountsRouter } from "../src/routes/accounts.ts";
import { traceStore } from "../src/store/trace-log.ts";

function getHandler(path, method = "post") {
  const layer = accountsRouter.stack.find(
    (l) => l.route?.path === path && l.route.methods?.[method],
  );
  assert.ok(layer, `Route ${method.toUpperCase()} ${path} should exist`);
  return layer.route.stack[0].handle;
}

function makeRes() {
  return {
    code: 200,
    body: undefined,
    status(c) {
      this.code = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
}

test("signup validates input types, enums, and blocks reserved demo emails cleanly", async (t) => {
  const mem = [];
  t.mock.method(traceStore, "findAccountByEmail", (email, role) =>
    mem.find((a) => a.email === email && (!role || a.role === role)),
  );
  t.mock.method(traceStore, "upsertAccount", (acc) => {
    mem.push(acc);
    return acc;
  });

  const signup = getHandler("/signup");

  // Non-string / malformed payloads must return 400 (not throw uncaught TypeError)
  const badTypes = makeRes();
  await signup({ body: { role: "merchant", email: 12345, displayName: ["x"], password: { length: 9 } } }, badTypes);
  assert.equal(badTypes.code, 400);

  // Invalid email format rejected
  const badEmail = makeRes();
  await signup({ body: { role: "merchant", email: "not-an-email@", displayName: "Jane", password: "password123" } }, badEmail);
  assert.equal(badEmail.code, 400);

  // Invalid bankRail enum rejected
  const badRail = makeRes();
  await signup({
    body: {
      role: "exporter",
      email: "factory@sz.cn",
      displayName: "Chen",
      password: "password123",
      bankRail: "UNTRUSTED_CRYPTO_CARD",
    },
  }, badRail);
  assert.equal(badRail.code, 400);

  // Reserved demo email cannot be shadowed via signup
  const reserved = makeRes();
  await signup({
    body: {
      role: "merchant",
      email: "merchant@silkrail.demo",
      displayName: "Imposter",
      password: "password123",
    },
  }, reserved);
  assert.equal(reserved.code, 409);
  assert.equal(mem.length, 0);
});

test("signup hashes password with scrypt, strips secrets, and signin verifies credentials", async (t) => {
  const mem = [];
  t.mock.method(traceStore, "findAccountByEmail", (email, role) =>
    mem.find((a) => a.email === email && (!role || a.role === role)),
  );
  t.mock.method(traceStore, "upsertAccount", (acc) => {
    mem.push(acc);
    return acc;
  });

  const signup = getHandler("/signup");
  const signin = getHandler("/signin");

  const created = makeRes();
  await signup(
    {
      body: {
        role: "merchant",
        email: "Jane@Luthuli.ke",
        displayName: "Jane Wanjiku",
        companyName: "Luthuli Phones Ltd",
        password: "strong-password-99",
        phone: "+254711223344",
      },
    },
    created,
  );
  assert.equal(created.code, 201);
  assert.equal(created.body.account.email, "jane@luthuli.ke");
  assert.equal("passwordHash" in created.body.account, false);
  assert.equal("passwordSalt" in created.body.account, false);

  // Duplicate signup rejected with 409
  const dup = makeRes();
  await signup(
    {
      body: {
        role: "merchant",
        email: "jane@luthuli.ke",
        displayName: "Jane",
        password: "strong-password-99",
      },
    },
    dup,
  );
  assert.equal(dup.code, 409);

  // Wrong password rejected with 401
  const wrongPw = makeRes();
  await signin(
    { body: { role: "merchant", email: "jane@luthuli.ke", password: "wrong-password" } },
    wrongPw,
  );
  assert.equal(wrongPw.code, 401);

  // Correct password succeeds without leaking hash/salt
  const ok = makeRes();
  await signin(
    { body: { role: "merchant", email: "JANE@luthuli.ke", password: "strong-password-99" } },
    ok,
  );
  assert.equal(ok.code, 200);
  assert.equal(ok.body.account.companyName, "Luthuli Phones Ltd");
  assert.equal("passwordHash" in ok.body.account, false);

  // Wrong role does not authenticate cross-portal
  const crossRole = makeRes();
  await signin(
    { body: { role: "exporter", email: "jane@luthuli.ke", password: "strong-password-99" } },
    crossRole,
  );
  assert.equal(crossRole.code, 401);
});
