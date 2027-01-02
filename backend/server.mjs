import "dotenv/config";
import express from "express";
import path from "node:path";
import { createPool } from "./database.mjs";
import { apiRateLimit, visitRateLimit, createSharedLoginRateLimits } from "./middleware/rate-limits.mjs";
import { createCorsMiddleware } from "./middleware/cors.mjs";
import { securityHeaders } from "./middleware/security.mjs";
import { currentTerm, loadContent, projectRoot } from "./services/content-service.mjs";
import { staffRouter } from "./staff.mjs";
import { studentAuthRouter } from "./student-auth.mjs";
import { studentRouter } from "./student.mjs";
import { applicantRouter } from "./applicant.mjs";
import { createLibraryPool } from "./library/database.mjs";
import { libraryCatalogRouter, libraryStaffRouter } from "./library/routes.mjs";
import { visitRouter } from "./visits.mjs";
import { feedbackRouter } from "./feedback.mjs";
import { assertMfaEncryptionKey } from "./staff-mfa.mjs";
import { csrfProtection } from "./middleware/csrf.mjs";

// Endpoints that establish or tear down a session are exempt from the CSRF
// check because the client cannot possess a CSRF token before logging in.
// They set (or clear) the cu_csrf cookie instead.
const csrfExemptPaths = [
  "/api/auth/login",
  "/api/auth/logout",
  "/api/staff/login",
  "/api/staff/mfa/verify",
  "/api/staff/logout",
  "/api/applicant/register",
  "/api/applicant/login",
  "/api/applicant/logout",
];

const port = Number(process.env.PORT || 4567);
assertMfaEncryptionKey();
const app = express();
const pool = createPool();
const libraryPool = createLibraryPool();
const loginRateLimits = createSharedLoginRateLimits(pool);

const trustProxyHops = process.env.TRUST_PROXY_HOPS;
if (trustProxyHops !== undefined) {
  const hops = Number(trustProxyHops);
  if (!Number.isSafeInteger(hops) || hops < 0) throw new Error("TRUST_PROXY_HOPS must be a non-negative integer.");
  app.set("trust proxy", hops);
}

app.disable("x-powered-by");
app.use(securityHeaders());
app.use("/api", createCorsMiddleware());
app.use("/api/visit", visitRateLimit, express.json({ limit: "1kb" }), visitRouter(pool));
app.use("/api", apiRateLimit);
app.use("/api", (_request, response, next) => {
  response.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "32kb" }));

app.get("/api/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.get("/api/content", (_request, response) => {
  response.json(loadContent().data);
});

app.use("/api/feedback", feedbackRouter(pool));
app.use("/api/auth", studentAuthRouter(pool, loginRateLimits.student));
app.use("/api/student", csrfProtection({ exempt: csrfExemptPaths }), studentRouter(pool, libraryPool));
app.use("/api/staff", csrfProtection({ exempt: csrfExemptPaths }), staffRouter(pool, { loginRateLimit: loginRateLimits.staff, mfaRateLimit: loginRateLimits.staffMfa }));
app.use("/api/library", libraryCatalogRouter(libraryPool));
app.use("/api/library/staff", libraryStaffRouter(libraryPool, loginRateLimits.library));
app.use("/api/applicant", csrfProtection({ exempt: csrfExemptPaths }), applicantRouter(pool, loginRateLimits.student));

app.use((error, _request, response, next) => {
  if (response.headersSent) return next(error);
  if (error.type === "entity.parse.failed") return response.status(400).json({ error: "Invalid request." });
  if (error.type === "entity.too.large") return response.status(413).json({ error: "Request body is too large." });
  console.error("API request failed:", error);
  return response.status(500).json({ error: "Something went wrong. Please try again." });
});

const distDirectory = path.join(projectRoot, "dist");
// Pre-rendered Python backup fallback pages (server-rendered HTML, no JS needed).
app.use("/backup", express.static(path.join(projectRoot, "dist", "backup")));
app.use(express.static(distDirectory));
app.use((request, response, next) => {
  if (request.method !== "GET" || request.path.startsWith("/api/")) {
    next();
    return;
  }
  response.sendFile(path.join(distDirectory, "index.html"));
});

app.listen(port, () => {
  console.log(`API server: http://localhost:${port}`);
});
