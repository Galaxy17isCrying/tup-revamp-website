import express from "express";
import { clearCookie, getCookie, hashPassword, hashToken, newToken, setCookie, strongPassword, verifyPassword } from "./auth.mjs";
import { requireStudent } from "./middleware/require-student.mjs";
import { passwordChangeRateLimit, studentLoginRateLimit } from "./middleware/rate-limits.mjs";
import { setCsrfCookie, clearCsrfCookie, generateCsrfToken } from "./middleware/csrf.mjs";

const COOKIE = "cu_session";

export function studentAuthRouter(pool, loginRateLimit = studentLoginRateLimit) {
  const router = express.Router();

  router.post("/login", loginRateLimit, async (request, response) => {
    const { username, password, birthdate } = request.body || {};
    const normalizedUsername = typeof username === "string" ? username.trim().toUpperCase() : "";
    if (!/^CUT-\d{2}-\d{4}$/.test(normalizedUsername) || typeof password !== "string" || password.length < 1 || password.length > 128 || typeof birthdate !== "string") {
      return response.status(400).json({ error: "Enter a valid username, password, and birthdate." });
    }

    try {
      const [rows] = await pool.execute(
        "SELECT id, password_hash, birthdate, disabled_at FROM students WHERE username = ?",
        [normalizedUsername],
      );
      const student = rows[0];
      if (!student || student.birthdate !== birthdate || !(await verifyPassword(password, student.password_hash))) {
        return response.status(401).json({ error: "The username, password, or birthdate is incorrect." });
      }
      if (student.disabled_at) return response.status(403).json({ error: "This account is disabled. Contact UITC." });

      const token = newToken();
      await pool.execute("DELETE FROM student_sessions WHERE expires_at <= UTC_TIMESTAMP()");
      await pool.execute(
        "INSERT INTO student_sessions (student_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))",
        [student.id, hashToken(token)],
      );
      setCookie(response, COOKIE, token);
      setCsrfCookie(response, generateCsrfToken());
      response.json({ authenticated: true });
    } catch (error) {
      console.error("Student sign-in failed:", error);
      response.status(500).json({ error: "Unable to sign in right now." });
    }
  });

  router.post("/change-password", passwordChangeRateLimit, requireStudent(pool, "Sign in to change your password."), async (request, response) => {
    const { oldPassword, newPassword, confirmPassword } = request.body || {};
    if (typeof oldPassword !== "string" || oldPassword.length > 128 || typeof newPassword !== "string" || typeof confirmPassword !== "string") {
      return response.status(400).json({ error: "Complete all three password fields." });
    }
    if (newPassword.length > 128 || newPassword !== confirmPassword) {
      return response.status(400).json({ error: "New password and confirmation must match and be 128 characters or fewer." });
    }
    if (!strongPassword(newPassword)) {
      return response.status(400).json({ error: "Use at least 12 characters with uppercase, lowercase, a number, and a symbol." });
    }

    const [rows] = await pool.execute("SELECT password_hash FROM students WHERE id = ?", [request.student.id]);
    if (!rows[0] || !(await verifyPassword(oldPassword, rows[0].password_hash))) {
      return response.status(401).json({ error: "Your current password is incorrect." });
    }
    if (await verifyPassword(newPassword, rows[0].password_hash)) {
      return response.status(400).json({ error: "Choose a password different from your current one." });
    }

    const token = getCookie(request, COOKIE);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("UPDATE students SET password_hash = ? WHERE id = ?", [await hashPassword(newPassword), request.student.id]);
      await connection.execute(
        "DELETE FROM student_sessions WHERE student_id = ? AND token_hash <> ?",
        [request.student.id, hashToken(token)],
      );
      await connection.commit();
      response.json({ updated: true });
    } catch (error) {
      await connection.rollback();
      console.error("Student password update failed:", error);
      response.status(500).json({ error: "Unable to update your password right now." });
    } finally {
      connection.release();
    }
  });

  router.post("/logout", async (request, response) => {
    try {
      const token = getCookie(request, COOKIE);
      if (token) await pool.execute("DELETE FROM student_sessions WHERE token_hash = ?", [hashToken(token)]);
      clearCookie(response, COOKIE);
      clearCsrfCookie(response);
      response.json({ authenticated: false });
    } catch (error) {
      console.error("Student sign-out failed:", error);
      response.status(500).json({ error: "Unable to sign out right now." });
    }
  });

  return router;
}
