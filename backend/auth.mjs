import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
export const sessionLifetimeSeconds = 7 * 24 * 60 * 60;
export const strongPassword = (p) => p.length >= 12 && p.length <= 128 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);

export function getCookie(request, name) {
  const entry = (request.headers.cookie?.split(";") || []).find((c) => c.trim().startsWith(`${name}=`));
  return entry ? entry.trim().slice(name.length + 1) : null;
}
export const hashToken = (token) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export function appendSetCookie(response, cookie) {
  const current = response.getHeader?.("Set-Cookie");
  response.setHeader("Set-Cookie", current === undefined ? cookie : [...(Array.isArray(current) ? current : [current]), cookie]);
}

export function setCookie(response, name, token, { path = "/" } = {}) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  appendSetCookie(response, `${name}=${token}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${sessionLifetimeSeconds}${secure}`);
}
export function clearCookie(response, name, { path = "/" } = {}) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  appendSetCookie(response, `${name}=; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=0${secure}`);
}

export async function verifyPassword(password, encodedHash) {
  const [algorithm, salt, hash] = encodedHash.split("$");
  if (algorithm !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = await scrypt(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
// A random password that always passes strongPassword(). Shown once to the person resetting an account.
export const tempPassword = () => `${randomBytes(9).toString("base64url")}aA1!`;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${(await scrypt(password, salt, 64)).toString("hex")}`;
}
