import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import test from "node:test";
import { hashPassword } from "../backend/auth.mjs";
import { MySqlRateLimitStore } from "../backend/mysql-rate-limit-store.mjs";
import { createRecoveryCodes, createTotpCode, decryptMfaSecret, encryptMfaSecret, hashRecoveryCode, newMfaSecret, verifyTotpCode } from "../backend/staff-mfa.mjs";
import { staffRouter } from "../backend/staff.mjs";

test("shared MySQL rate-limit stores count the same client across instances", async () => {
  const entries = new Map();
  const pool = {
    execute: async (sql, params) => {
      if (sql.startsWith("INSERT INTO request_rate_limits")) {
        const [key, resetAt, firstNow, secondNow, nextReset] = params;
        const current = entries.get(key);
        if (!current || current.resetAt <= firstNow) entries.set(key, { hits: 1, resetAt });
        else current.hits += 1;
        if (secondNow !== firstNow || nextReset !== resetAt) throw new Error("Rate-limit window parameters do not match.");
        return [{ affectedRows: 1 }, []];
      }
      if (sql.startsWith("SELECT hits")) {
        const current = entries.get(params[0]);
        return [[current ? { hits: current.hits, reset_at_ms: current.resetAt } : undefined].filter(Boolean), []];
      }
      return [{ affectedRows: 1 }, []];
    },
  };
  const first = new MySqlRateLimitStore(pool, "staff-login");
  const second = new MySqlRateLimitStore(pool, "staff-login");
  first.init({ windowMs: 60_000 });
  second.init({ windowMs: 60_000 });

  assert.equal((await first.increment("192.0.2.10")).totalHits, 1);
  assert.equal((await second.increment("192.0.2.10")).totalHits, 2);
  assert.equal(first.localKeys, false);
});

test("staff TOTP matches the RFC vector and encrypted secrets round-trip", () => {
  const previousKey = process.env.STAFF_MFA_ENCRYPTION_KEY;
  process.env.STAFF_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  try {
    const rfcSecret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    assert.equal(createTotpCode(rfcSecret, 59_000), "287082");
    assert.equal(verifyTotpCode(rfcSecret, "287082", 59_000), 1);
    assert.equal(verifyTotpCode(rfcSecret, "000000", 59_000), null);

    const secret = newMfaSecret();
    const encrypted = encryptMfaSecret(secret);
    assert.notEqual(encrypted, secret);
    assert.equal(decryptMfaSecret(encrypted), secret);
    const codes = createRecoveryCodes();
    assert.equal(codes.length, 10);
    assert.equal(new Set(codes).size, 10);
    assert.equal(hashRecoveryCode(codes[0]), hashRecoveryCode(codes[0].toLowerCase()));
    assert.notEqual(hashRecoveryCode(codes[0]), null);
  } finally {
    if (previousKey === undefined) delete process.env.STAFF_MFA_ENCRYPTION_KEY;
    else process.env.STAFF_MFA_ENCRYPTION_KEY = previousKey;
  }
});

test("staff password login issues an MFA challenge without creating a session", async (context) => {
  const previousKey = process.env.STAFF_MFA_ENCRYPTION_KEY;
  process.env.STAFF_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  const password = "StrongPassword1!";
  const state = {
    mfa_secret_encrypted: null,
    mfa_enabled_at: null,
  };
  const statements = [];
  let challengeHash = null;
  const recoveryHashes = [];
  const sessions = [];
  const pool = {
    execute: async (sql, params) => {
      statements.push(sql);
      if (sql.startsWith("SELECT id, username, password_hash")) {
        return [[{
          id: 8,
          username: "UITC-TEST",
          password_hash: await hashPassword(password),
          disabled_at: null,
          ...state,
        }], []];
      }
      if (sql.startsWith("UPDATE staff SET mfa_secret_encrypted")) {
        state.mfa_secret_encrypted = params[0];
        return [{ affectedRows: 1 }, []];
      }
      if (sql.startsWith("SELECT mfa_secret_encrypted")) return [[state], []];
      if (sql.startsWith("INSERT INTO staff_mfa_challenges")) {
        challengeHash = params[0];
        return [{ affectedRows: 1 }, []];
      }
      return [{ affectedRows: 1 }, []];
    },
    getConnection: async () => ({
      beginTransaction: async () => {},
      commit: async () => {},
      rollback: async () => {},
      release: () => {},
      execute: async (sql, params) => {
        if (sql.includes("FROM staff_mfa_challenges c JOIN staff s")) {
          return [[challengeHash === params[0] ? {
            token_hash: challengeHash,
            id: 8,
            username: "UITC-TEST",
            disabled_at: null,
            mfa_secret_encrypted: state.mfa_secret_encrypted,
            mfa_enabled_at: state.mfa_enabled_at,
            mfa_last_used_step: null,
            password_change_required: 1,
          } : undefined].filter(Boolean), []];
        }
        if (sql.startsWith("UPDATE staff SET mfa_enabled_at")) {
          state.mfa_enabled_at = "2026-12-29 06:00:00";
          return [{ affectedRows: 1 }, []];
        }
        if (sql.startsWith("INSERT INTO staff_mfa_recovery_codes")) {
          recoveryHashes.push(params[1]);
          return [{ affectedRows: 1 }, []];
        }
        if (sql.startsWith("DELETE FROM staff_mfa_challenges")) {
          challengeHash = null;
          return [{ affectedRows: 1 }, []];
        }
        if (sql.startsWith("INSERT INTO staff_sessions")) {
          sessions.push(params[1]);
          return [{ affectedRows: 1 }, []];
        }
        return [{ affectedRows: 1 }, []];
      },
    }),
  };
  const passThrough = (_request, _response, next) => next();
  const app = express();
  app.use(express.json());
  app.use("/api/staff", staffRouter(pool, { loginRateLimit: passThrough, mfaRateLimit: passThrough }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    if (previousKey === undefined) delete process.env.STAFF_MFA_ENCRYPTION_KEY;
    else process.env.STAFF_MFA_ENCRYPTION_KEY = previousKey;
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/staff/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "uitc-test", password }),
  });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.mfaRequired, true);
  assert.equal(result.setupRequired, true);
  assert.match(result.secret, /^[A-Z2-7]{32}$/);
  assert.equal(response.headers.get("set-cookie"), null);
  assert.ok(statements.some((sql) => sql.includes("INSERT INTO staff_mfa_challenges")));
  assert.ok(!statements.some((sql) => sql.includes("INSERT INTO staff_sessions")));

  const verified = await fetch(`http://127.0.0.1:${server.address().port}/api/staff/mfa/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challenge: result.challenge, code: createTotpCode(result.secret) }),
  });
  const verifiedResult = await verified.json();
  assert.equal(verified.status, 200);
  assert.equal(verifiedResult.authenticated, true);
  assert.equal(verifiedResult.passwordChangeRequired, true);
  assert.equal(verifiedResult.recoveryCodes.length, 10);
  assert.equal(recoveryHashes.length, 10);
  assert.ok(recoveryHashes.every((hash, index) => hash === hashRecoveryCode(verifiedResult.recoveryCodes[index])));
  assert.equal(sessions.length, 1);
  assert.match(verified.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
});

test("temporary-password staff sessions cannot access portal routes", async (context) => {
  const pool = {
    execute: async () => [[{
      id: 8,
      username: "UITC-TEST",
      name: "UITC Test",
      role: "uitc",
      college_code: null,
      password_change_required: 1,
      mfa_enabled_at: "2026-01-01 00:00:00",
    }], []],
  };
  const passThrough = (_request, _response, next) => next();
  const app = express();
  app.use("/api/staff", staffRouter(pool, { loginRateLimit: passThrough, mfaRateLimit: passThrough }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/staff/uitc/tickets`, {
    headers: { Cookie: "cu_staff=test-session" },
  });
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /temporary password/);
});
