import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";

export function createPool(options = {}) {
  const host = process.env.DB_HOST || "localhost";
  const caPath = process.env.DB_SSL_CA?.trim();
  const acceptSelfSigned = process.env.DB_SSL_ACCEPT_SELF_SIGNED === "true";
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(host.toLowerCase());
  if (acceptSelfSigned && (!localHost || process.env.NODE_ENV === "production")) {
    throw new Error("DB_SSL_ACCEPT_SELF_SIGNED is allowed only for a local development database.");
  }
  if (caPath && acceptSelfSigned) {
    throw new Error("Choose DB_SSL_CA or DB_SSL_ACCEPT_SELF_SIGNED, not both.");
  }
  if (process.env.NODE_ENV === "production") {
    const required = ["DB_USER", "DB_PASSWORD", "DB_NAME"];
    const missing = required.filter((name) => !process.env[name]?.trim());
    if (missing.length) {
      throw new Error(`Set ${missing.join(", ")} explicitly for the production database.`);
    }
    if (process.env.DB_USER.trim().toLowerCase() === "root") {
      throw new Error("DB_USER must be a dedicated application account in production.");
    }
    if (!localHost && !caPath) {
      throw new Error("DB_SSL_CA is required for a remote production database.");
    }
  }
  const ssl = caPath
    ? { ca: readFileSync(caPath) }
    : acceptSelfSigned
      ? { rejectUnauthorized: false }
      : undefined;
  return mysql.createPool({
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "chupi_uni",
    dateStrings: true,
    connectionLimit: 10,
    ...(ssl ? { ssl } : {}),
    ...options,
  });
}
