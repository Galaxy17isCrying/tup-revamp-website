import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const MFA_PERIOD_SECONDS = 30;

function encryptionKey() {
  const encoded = process.env.STAFF_MFA_ENCRYPTION_KEY?.trim();
  const key = encoded ? Buffer.from(encoded, "base64") : Buffer.alloc(0);
  if (key.length !== 32 || key.toString("base64") !== encoded) {
    throw new Error("STAFF_MFA_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }
  return key;
}

export function assertMfaEncryptionKey() {
  encryptionKey();
}

function encodeBase32(bytes) {
  let bits = 0;
  let value = 0;
  let encoded = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      encoded += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) encoded += BASE32[(value << (5 - bits)) & 31];
  return encoded;
}

function decodeBase32(value) {
  let bits = 0;
  let buffer = 0;
  const bytes = [];
  for (const character of value.toUpperCase()) {
    const digit = BASE32.indexOf(character);
    if (digit < 0) throw new Error("The stored staff MFA secret is invalid.");
    buffer = (buffer << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
      buffer &= (1 << bits) - 1;
    }
  }
  return Buffer.from(bytes);
}

function codeAtStep(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", decodeBase32(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24)
    | ((digest[offset + 1] & 255) << 16)
    | ((digest[offset + 2] & 255) << 8)
    | (digest[offset + 3] & 255);
  return String(binary % 1_000_000).padStart(6, "0");
}

export function newMfaSecret() {
  return encodeBase32(randomBytes(20));
}

export function createTotpCode(secret, timeMs = Date.now()) {
  return codeAtStep(secret, Math.floor(timeMs / (MFA_PERIOD_SECONDS * 1000)));
}

export function verifyTotpCode(secret, code, timeMs = Date.now()) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  const currentStep = Math.floor(timeMs / (MFA_PERIOD_SECONDS * 1000));
  for (const step of [currentStep - 1, currentStep, currentStep + 1]) {
    if (step < 0) continue;
    const expected = Buffer.from(codeAtStep(secret, step));
    if (timingSafeEqual(expected, Buffer.from(code))) return step;
  }
  return null;
}

export function encryptMfaSecret(secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `v1$${iv.toString("base64url")}$${cipher.getAuthTag().toString("base64url")}$${ciphertext.toString("base64url")}`;
}

export function decryptMfaSecret(encoded) {
  const [version, ivText, tagText, ciphertextText, ...extra] = String(encoded || "").split("$");
  if (version !== "v1" || !ivText || !tagText || !ciphertextText || extra.length) {
    throw new Error("The stored staff MFA secret has an invalid format.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function createRecoveryCodes() {
  return Array.from({ length: 10 }, () => randomBytes(10).toString("hex").toUpperCase().match(/.{4}/g).join("-"));
}

export function hashRecoveryCode(code) {
  if (typeof code !== "string") return null;
  const normalized = code.replaceAll("-", "").toUpperCase();
  if (!/^[0-9A-F]{20}$/.test(normalized)) return null;
  return createHash("sha256").update(normalized).digest("hex");
}

