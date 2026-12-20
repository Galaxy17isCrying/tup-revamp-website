import { readFileSync } from "node:fs";
import mysql from "mysql2/promise";

const libraryEnvironment = [
  "LIBRARY_DB_USER",
  "LIBRARY_DB_PASSWORD",
  "LIBRARY_DB_NAME",
];

export function createLibraryPool({ migration = false } = {}) {
  const migrationUser = process.env.LIBRARY_MIGRATION_DB_USER;
  const migrationPassword = process.env.LIBRARY_MIGRATION_DB_PASSWORD;
  const user = migration ? migrationUser : process.env.LIBRARY_DB_USER;
  const password = migration ? migrationPassword : process.env.LIBRARY_DB_PASSWORD;
  const database = process.env.LIBRARY_DB_NAME;

  if (!user && !password && !database && !migrationUser && !migrationPassword) return null;
  if (!user || !password || !database) {
    throw new Error(`Configure ${migration ? "LIBRARY_MIGRATION_DB_USER, LIBRARY_MIGRATION_DB_PASSWORD and LIBRARY_DB_NAME" : libraryEnvironment.join(", ")} before connecting to the library database.`);
  }
  const universityDatabase = process.env.DB_NAME || "chupi_uni";
  const universityUser = process.env.DB_USER || "root";
  if (database.toLowerCase() === universityDatabase.toLowerCase()) {
    throw new Error("LIBRARY_DB_NAME must be different from DB_NAME.");
  }
  if (user === universityUser) {
    throw new Error(`Use a dedicated ${migration ? "library migration" : "library runtime"} database user, not the university database user.`);
  }
  if (migration && user === process.env.LIBRARY_DB_USER) {
    throw new Error("Use different credentials for library migrations and library runtime access.");
  }
  if (!migration && user === migrationUser) {
    throw new Error("Use different credentials for library runtime access and migrations.");
  }

  const host = process.env.LIBRARY_DB_HOST || process.env.DB_HOST || "localhost";
  const caPath = process.env.LIBRARY_DB_SSL_CA?.trim();
  const acceptSelfSigned = process.env.LIBRARY_DB_SSL_ACCEPT_SELF_SIGNED === "true";
  const localHost = ["localhost", "127.0.0.1", "::1"].includes(host.toLowerCase());
  if (acceptSelfSigned && (!localHost || process.env.NODE_ENV === "production")) {
    throw new Error("LIBRARY_DB_SSL_ACCEPT_SELF_SIGNED is allowed only for a local development database.");
  }
  if (caPath && acceptSelfSigned) throw new Error("Choose LIBRARY_DB_SSL_CA or LIBRARY_DB_SSL_ACCEPT_SELF_SIGNED, not both.");

  const ssl = caPath
    ? { ca: readFileSync(caPath) }
    : acceptSelfSigned
      ? { rejectUnauthorized: false }
      : undefined;

  return mysql.createPool({
    host,
    port: Number(process.env.LIBRARY_DB_PORT || process.env.DB_PORT || 3306),
    user,
    password,
    database,
    dateStrings: true,
    connectionLimit: 5,
    ...(ssl ? { ssl } : {}),
  });
}
