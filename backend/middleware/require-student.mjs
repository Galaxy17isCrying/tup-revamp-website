import { getCookie, hashToken } from "../auth.mjs";

const COOKIE = "cu_session";

export function requireStudent(pool, message = "Sign in to continue.") {
  return async (request, response, next) => {
    try {
      const token = getCookie(request, COOKIE);
      if (!token) return response.status(401).json({ error: message });
      const [rows] = await pool.execute(
        `SELECT students.id, students.name, students.student_id, students.program, students.year_level
         FROM student_sessions
         JOIN students ON students.id = student_sessions.student_id
         WHERE student_sessions.token_hash = ? AND student_sessions.expires_at > UTC_TIMESTAMP() AND students.disabled_at IS NULL`,
        [hashToken(token)],
      );
      if (!rows[0]) return response.status(401).json({ error: message });
      request.student = rows[0];
      next();
    } catch (error) {
      next(error);
    }
  };
}
