import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import test from "node:test";
import { clearCookie, getCookie, hashPassword, setCookie, sessionLifetimeSeconds, verifyPassword } from "../backend/auth.mjs";
import { applicantRouter } from "../backend/applicant.mjs";
import { createPool } from "../backend/database.mjs";
import { studentAuthRouter } from "../backend/student-auth.mjs";
import { csrfProtection } from "../backend/middleware/csrf.mjs";
import {
  libraryApiRateLimit,
  libraryReservationRateLimit,
  libraryUploadRateLimit,
  studentLoginRateLimit,
} from "../backend/middleware/rate-limits.mjs";
import { createCorsMiddleware, getCorsOrigins } from "../backend/middleware/cors.mjs";
import { securityHeaders } from "../backend/middleware/security.mjs";

test("passwords are stored as unique salted scrypt hashes and verified", async () => {
  const password = "StrongPassword1!";
  const firstHash = await hashPassword(password);
  const secondHash = await hashPassword(password);
  assert.notEqual(firstHash, password);
  assert.notEqual(firstHash, secondHash);
  assert.equal(await verifyPassword(password, firstHash), true);
  assert.equal(await verifyPassword("NotThePassword1!", firstHash), false);
});

test("applicant login bounds credentials and passes usernames as SQL parameters", async (context) => {
  const queries = [];
  const pool = {
    execute: async (sql, params) => {
      queries.push({ sql, params });
      return [[], []];
    },
  };
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use("/applicant", applicantRouter(pool));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  const url = `http://127.0.0.1:${server.address().port}/applicant/login`;
  const injectedUsername = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": "192.0.2.44" },
    body: JSON.stringify({ username: "' OR 1=1 --", password: "example" }),
  });
  assert.equal(injectedUsername.status, 401);
  assert.deepEqual(queries[0], {
    sql: "SELECT id, password_hash, disabled_at FROM applicants WHERE username = ?",
    params: ["' OR 1=1 --"],
  });

  const oversizedPassword = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": "192.0.2.44" },
    body: JSON.stringify({ username: "AP-1234", password: "x".repeat(129) }),
  });
  assert.equal(oversizedPassword.status, 400);
  assert.equal(queries.length, 1);
});

test("self-signed TLS is refused for remote hosts and production", () => {
  const previous = {
    host: process.env.DB_HOST,
    acceptSelfSigned: process.env.DB_SSL_ACCEPT_SELF_SIGNED,
    environment: process.env.NODE_ENV,
  };
  process.env.DB_HOST = "db.example.test";
  process.env.DB_SSL_ACCEPT_SELF_SIGNED = "true";
  process.env.NODE_ENV = "development";

  try {
    assert.throws(() => createPool(), /allowed only for a local development database/);
    process.env.DB_HOST = "127.0.0.1";
    process.env.NODE_ENV = "production";
    assert.throws(() => createPool(), /allowed only for a local development database/);
  } finally {
    if (previous.host === undefined) delete process.env.DB_HOST;
    else process.env.DB_HOST = previous.host;
    if (previous.acceptSelfSigned === undefined) delete process.env.DB_SSL_ACCEPT_SELF_SIGNED;
    else process.env.DB_SSL_ACCEPT_SELF_SIGNED = previous.acceptSelfSigned;
    if (previous.environment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.environment;
  }
});

test("production database requires dedicated credentials and TLS for remote hosts", () => {
  const names = [
    "NODE_ENV",
    "DB_HOST",
    "DB_USER",
    "DB_PASSWORD",
    "DB_NAME",
    "DB_SSL_CA",
    "DB_SSL_ACCEPT_SELF_SIGNED",
  ];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  try {
    process.env.NODE_ENV = "production";
    process.env.DB_HOST = "localhost";
    process.env.DB_USER = "root";
    process.env.DB_PASSWORD = "";
    process.env.DB_NAME = "chupi_uni";
    delete process.env.DB_SSL_CA;
    delete process.env.DB_SSL_ACCEPT_SELF_SIGNED;
    assert.throws(() => createPool(), /DB_PASSWORD explicitly/);

    process.env.DB_PASSWORD = "not-empty";
    assert.throws(() => createPool(), /dedicated application account/);

    process.env.DB_USER = "chupi_app";
    process.env.DB_HOST = "db.example.test";
    assert.throws(() => createPool(), /DB_SSL_CA is required/);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test("session cookies are protected and cleared with matching attributes", () => {
  const previousEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const headers = {};
  const response = { setHeader: (name, value) => { headers[name] = value; } };

  try {
    setCookie(response, "cu_session", "safe-token");
    assert.equal(
      headers["Set-Cookie"],
      `cu_session=safe-token; Path=/; HttpOnly; SameSite=Strict; Max-Age=${sessionLifetimeSeconds}; Secure`,
    );
    clearCookie(response, "cu_session");
    assert.equal(headers["Set-Cookie"], "cu_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Secure");
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});

test("library staff cookie is restricted to library staff endpoints", () => {
  const headers = {};
  const response = { setHeader: (name, value) => { headers[name] = value; } };
  setCookie(response, "cu_library_staff", "safe-token", { path: "/api/library/staff" });
  assert.match(headers["Set-Cookie"], /Path=\/api\/library\/staff; HttpOnly; SameSite=Strict/);
  clearCookie(response, "cu_library_staff", { path: "/api/library/staff" });
  assert.match(headers["Set-Cookie"], /Path=\/api\/library\/staff; HttpOnly; SameSite=Strict; Max-Age=0/);
});

test("malformed cookie encoding is treated as an opaque token", () => {
  assert.equal(getCookie({ headers: { cookie: "cu_session=%" } }, "cu_session"), "%");
});

test("student login returns both session and CSRF cookies", async (context) => {
  const password = "Student123";
  const student = {
    id: 1,
    password_hash: await hashPassword(password),
    birthdate: "2004-01-15",
    disabled_at: null,
  };
  const pool = {
    execute: async (sql) => sql.startsWith("SELECT")
      ? [[student], []]
      : [[], []],
  };
  const app = express();
  app.use(express.json());
  app.use("/api/auth", studentAuthRouter(pool, (_request, _response, next) => next()));
  app.post("/api/protected", csrfProtection(), (_request, response) => response.sendStatus(204));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "CUT-26-1234", password, birthdate: student.birthdate }),
  });
  assert.equal(response.status, 200);
  const cookies = response.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.match(cookies[0], /^cu_session=.*; HttpOnly;/);
  assert.match(cookies[1], /^cu_csrf=.*; SameSite=Strict;/);
  const csrfToken = cookies[1].split(";")[0].slice("cu_csrf=".length);
  assert.match(csrfToken, /^[A-Za-z0-9_-]{22}$/);
  const protectedResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/protected`, {
    method: "POST",
    headers: {
      Cookie: `${cookies[0].split(";")[0]}; ${cookies[1].split(";")[0]}`,
      "X-CSRF-Token": csrfToken,
    },
  });
  assert.equal(protectedResponse.status, 204);
});

test("student login limiter returns 429 after ten requests in its window", async (context) => {
  const app = express();
  app.post("/login", studentLoginRateLimit, (_request, response) => response.sendStatus(204));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/login`;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await fetch(url, { method: "POST" });
    assert.equal(response.status, 204);
  }
  const limited = await fetch(url, { method: "POST" });
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: "Too many sign-in attempts. Try again in 15 minutes." });
});

test("CORS accepts only configured production HTTPS origins", () => {
  assert.deepEqual([...getCorsOrigins("https://portal.example.test", "production")], ["https://portal.example.test"]);
  assert.throws(() => getCorsOrigins("*", "production"), /invalid origin/);
  assert.throws(() => getCorsOrigins("http://portal.example.test", "production"), /only HTTPS origins/);
  assert.throws(() => getCorsOrigins("https://portal.example.test/path", "production"), /only HTTPS origins/);
});

test("Helmet headers and the CORS allowlist work together for API requests", async (context) => {
  const app = express();
  app.use(securityHeaders());
  app.use(createCorsMiddleware({
    origins: "https://portal.example.test",
    environment: "production",
  }));
  app.get("/api/health", (_request, response) => response.json({ status: "ok" }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  const url = `http://127.0.0.1:${server.address().port}/api/health`;
  const allowed = await fetch(url, { headers: { Origin: "https://portal.example.test" } });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://portal.example.test");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
  assert.match(allowed.headers.get("content-security-policy"), /style-src-attr 'unsafe-inline'/);
  assert.match(allowed.headers.get("content-security-policy"), /img-src 'self' data: https:\/\/covers\.openlibrary\.org/);
  assert.equal(allowed.headers.get("x-content-type-options"), "nosniff");

  const denied = await fetch(url, { headers: { Origin: "https://untrusted.example.test" } });
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
});

test("library API, reservation, and upload endpoints have independent rate limits", async (context) => {
  const app = express();
  app.get("/library", libraryApiRateLimit, (_request, response) => response.sendStatus(204));
  app.post("/reserve", libraryReservationRateLimit, (_request, response) => response.sendStatus(204));
  app.post("/upload", libraryUploadRateLimit, (_request, response) => response.sendStatus(204));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  for (let attempt = 0; attempt < 60; attempt += 1) {
    assert.equal((await fetch(`${base}/library`)).status, 204);
  }
  assert.equal((await fetch(`${base}/library`)).status, 429);

  for (let attempt = 0; attempt < 12; attempt += 1) {
    assert.equal((await fetch(`${base}/reserve`, { method: "POST" })).status, 204);
  }
  assert.equal((await fetch(`${base}/reserve`, { method: "POST" })).status, 429);

  for (let attempt = 0; attempt < 20; attempt += 1) {
    assert.equal((await fetch(`${base}/upload`, { method: "POST" })).status, 204);
  }
  assert.equal((await fetch(`${base}/upload`, { method: "POST" })).status, 429);
});
