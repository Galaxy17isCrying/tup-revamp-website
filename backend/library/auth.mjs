import { clearCookie, getCookie, hashToken } from "../auth.mjs";

export const LIBRARY_STAFF_COOKIE = "cu_library_staff";
const COOKIE_PATH = "/api/library/staff";

export const clearLibraryStaffCookie = (response) => clearCookie(response, LIBRARY_STAFF_COOKIE, { path: COOKIE_PATH });

export function requireLibraryStaff(pool, ...roles) {
  return async (request, response, next) => {
    try {
      const token = getCookie(request, LIBRARY_STAFF_COOKIE);
      if (!token) return response.status(401).json({ error: "Sign in with your library staff account." });
      const [rows] = await pool.execute(
        `SELECT s.id, s.username, s.name, s.role
         FROM library_staff_sessions x
         JOIN library_staff s ON s.id = x.staff_id
         WHERE x.token_hash = ? AND x.expires_at > UTC_TIMESTAMP() AND s.disabled_at IS NULL`,
        [hashToken(token)],
      );
      if (!rows[0]) {
        clearLibraryStaffCookie(response);
        return response.status(401).json({ error: "Sign in with your library staff account." });
      }
      if (roles.length && !roles.includes(rows[0].role)) {
        return response.status(403).json({ error: "Your library role cannot do this." });
      }
      request.libraryStaff = rows[0];
      request.libraryTokenHash = hashToken(token);
      next();
    } catch (error) {
      next(error);
    }
  };
}
