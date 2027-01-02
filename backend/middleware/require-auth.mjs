import { getCookie, hashToken } from "../auth.mjs";

/**
 * Generalized session authentication middleware.
 *
 * Reads a session token from a cookie, hashes it, validates it against a
 * sessions table joined to a users table, and attaches the row to
 * `request.user`. Optional role-based authorization.
 *
 * Options
 * -------
 * pool              MySQL pool (required)
 * cookieName        Session cookie name (default "cu_session")
 * sessionTable      Sessions table name (required)
 * userTable         Users table name (required)
 * userIdColumn      ID column shared by both tables (default "id")
 * userColumns       Columns to select from users table (default "*")
 * roles             Allowed roles; if set and user.role is not in it, 403
 * extraSql          Extra SQL fragment appended to the WHERE clause
 * extraParams       Params for extraSql
 * message           401 message
 * forbiddenMessage  403 message
 *
 * Example
 * -------
 *   const auth = (...roles) => requireAuth({
 *     pool, cookieName: "cu_staff",
 *     sessionTable: "staff_sessions", userTable: "staff",
 *     roles,
 *     message: "Sign in with your staff account.",
 *   });
 *
 * Stdlib only (uses the project's auth.mjs helpers).
 */

export function requireAuth({
  pool,
  cookieName = "cu_session",
  sessionTable,
  userTable,
  userIdColumn = "id",
  userColumns = "*",
  roles = [],
  extraSql = "",
  extraParams = [],
  message = "Sign in to continue.",
  forbiddenMessage = "Your role cannot do this.",
} = {}) {
  if (!pool || !sessionTable || !userTable) {
    throw new Error("requireAuth requires pool, sessionTable and userTable");
  }
  return async (request, response, next) => {
    try {
      const token = getCookie(request, cookieName);
      if (!token) {
        return response.status(401).json({ error: message });
      }
      const select = userColumns === "*" ? `${userTable}.*` : userColumns;
      const [rows] = await pool.execute(
        `SELECT ${select}
         FROM ${sessionTable}
         JOIN ${userTable} ON ${userTable}.${userIdColumn} = ${sessionTable}.${userIdColumn}
         WHERE ${sessionTable}.token_hash = ?
           AND ${sessionTable}.expires_at > UTC_TIMESTAMP()
           AND ${userTable}.disabled_at IS NULL
           ${extraSql}`,
        [hashToken(token), ...extraParams],
      );
      if (!rows[0]) {
        return response.status(401).json({ error: message });
      }
      const user = rows[0];
      if (roles.length && !roles.includes(user.role)) {
        return response.status(403).json({ error: forbiddenMessage });
      }
      request.user = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export default { requireAuth };
