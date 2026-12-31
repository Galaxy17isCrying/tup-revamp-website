import { getCookie } from "../auth.mjs";
import { timingSafeEqual } from "node:crypto";

const COOKIE = "cu_csrf";
const HEADER = "x-csrf-token";
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
const MAX_AGE = 7 * 24 * 60 * 60; // 7 days

/**
 * Generate a CSRF token.
 */
export function generateCsrfToken() {
  return require("node:crypto").randomBytes(16).toString("base64url");
}

/**
 * Set the CSRF token cookie.
 *
 * NOTE: deliberately NOT HttpOnly so the SPA can read it via document.cookie
 * and send it as the X-CSRF-Token header. SameSite=Strict keeps it from being
 * sent cross-site. The session cookie (cu_session / cu_staff / cu_applicant_session)
 * remains HttpOnly.
 */
export function setCsrfCookie(response, token, { secure = false, path = "/" } = {}) {
  response.setHeader(
    "Set-Cookie",
    `${COOKIE}=${token}; Path=${path}; SameSite=Strict; Max-Age=${MAX_AGE}${secure ? "; Secure" : ""}`,
  );
}

/**
 * Clear the CSRF token cookie (e.g. on logout).
 */
export function clearCsrfCookie(response, { secure = false, path = "/" } = {}) {
  response.setHeader(
    "Set-Cookie",
    `${COOKIE}=; Path=${path}; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}`,
  );
}

/**
 * CSRF double-submit cookie protection.
 *
 * Safe methods (GET/HEAD/OPTIONS) and exempt paths pass through. Everything
 * else requires an `X-CSRF-Token` header whose value timing-safely matches
 * the `cu_csrf` cookie. The token is issued on login (see the auth routers).
 */
export function csrfProtection({
  secure = false,
  exempt = [],
} = {}) {
  const exemptSet = new Set(exempt);
  return (request, response, next) => {
    if (SAFE.has(request.method)) {
      return next();
    }
    const url = request.url || "";
    if (exemptSet.has(url) || exempt.some((prefix) => url.startsWith(prefix))) {
      return next();
    }
    const cookieToken = getCookie(request, COOKIE);
    const headerToken = request.headers[HEADER];
    if (!cookieToken || typeof headerToken !== "string" || !headerToken) {
      return response.status(403).json({ error: "CSRF token required." });
    }
    const a = Buffer.from(cookieToken, "utf8");
    const b = Buffer.from(headerToken, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return response.status(403).json({ error: "Invalid CSRF token." });
    }
    next();
  };
}

export default { csrfProtection, setCsrfCookie, clearCsrfCookie, generateCsrfToken };
