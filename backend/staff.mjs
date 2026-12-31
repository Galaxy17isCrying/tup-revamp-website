import express from "express";
import { clearCookie, getCookie, hashPassword, hashToken, newToken, setCookie, strongPassword, verifyPassword } from "./auth.mjs";
import { passwordChangeRateLimit, staffLoginRateLimit } from "./middleware/rate-limits.mjs";
import { currentTerm, loadContent } from "./services/content-service.mjs";
import { staffMessagesRouter } from "./staff-messages.mjs";
import { audit } from "./audit.mjs";
import { GRADES } from "./records.mjs";
import { setCsrfCookie, clearCsrfCookie, generateCsrfToken } from "./middleware/csrf.mjs";
import { dashboardRouter } from "./staff-dashboard.mjs";
import { teachingRouter } from "./staff-teaching.mjs";
import { registrarRouter } from "./staff-registrar.mjs";
import { uitcRouter } from "./staff-uitc.mjs";
import { staffStandingsRouter } from "./staff-standings.mjs";
import { staffFeedbackRouter } from "./feedback.mjs";
import { staffVisitsRouter } from "./visits.mjs";
import {
  createRecoveryCodes,
  decryptMfaSecret,
  encryptMfaSecret,
  hashRecoveryCode,
  newMfaSecret,
  verifyTotpCode,
} from "./staff-mfa.mjs";

const COOKIE = "cu_staff";
export { GRADES };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_ORDER = DAYS.map((d) => `'${d}'`).join(",");
const DEFAULT_PROGRAM = "Bachelor of Science in Information Technology";
const timeOk = (t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const text = (v, min, max) => typeof v === "string" && v.trim().length >= min && v.trim().length <= max;

export function staffRouter(pool, { loginRateLimit = staffLoginRateLimit, mfaRateLimit = loginRateLimit } = {}) {
  const router = express.Router();
  const colleges = () => loadContent().data.colleges.map((c) => c.code);
  const fail = (response, status, error) => response.status(status).json({ error });

  // Who is signed in, and are they one of `roles`? Deans and teachers are always scoped to their own college/classes below.
  const auth = (...roles) => async (request, response, next) => {
    const token = getCookie(request, COOKIE);
    const [rows] = token ? await pool.execute(
      `SELECT staff.id, staff.username, staff.name, staff.role, staff.college_code,
              staff.password_change_required, staff.mfa_enabled_at
       FROM staff_sessions
       JOIN staff ON staff.id = staff_sessions.staff_id
       WHERE staff_sessions.token_hash = ? AND staff_sessions.expires_at > UTC_TIMESTAMP()
         AND staff.disabled_at IS NULL AND staff.mfa_enabled_at IS NOT NULL`, [hashToken(token)]) : [[]];
    if (!rows[0]) return fail(response, 401, "Sign in with your staff account.");
    if (roles.length && !roles.includes(rows[0].role)) return fail(response, 403, "Your role cannot do this.");
    request.user = rows[0];
    if (rows[0].password_change_required
      && !((request.method === "GET" && request.path === "/me")
        || (request.method === "POST" && request.path === "/password"))) {
      return fail(response, 403, "Change your temporary password to continue.");
    }
    next();
  };
  const dup = (error, response, message) => {
    if (error.code !== "ER_DUP_ENTRY") throw error;
    fail(response, 409, message);
  };

  router.use("/messages", staffMessagesRouter(pool, auth));

  router.post("/login", loginRateLimit, async (request, response) => {
    const { username, password } = request.body || {};
    if (typeof username !== "string" || username.length > 32 || typeof password !== "string" || password.length < 1 || password.length > 128) {
      return fail(response, 400, "Enter your username and password.");
    }
    const [rows] = await pool.execute(
      "SELECT id, username, password_hash, disabled_at, mfa_secret_encrypted, mfa_enabled_at FROM staff WHERE username = ?",
      [username.trim().toUpperCase()],
    );
    if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash))) {
      audit(pool, "anonymous", "staff_login_failed", `Username tried: ${username.trim().slice(0, 32)}`);
      return fail(response, 401, "The username or password is incorrect.");
    }
    if (rows[0].disabled_at) return fail(response, 403, "This account is disabled. Contact UITC.");

    if (!rows[0].mfa_enabled_at && !rows[0].mfa_secret_encrypted) {
      const secret = newMfaSecret();
      await pool.execute(
        "UPDATE staff SET mfa_secret_encrypted = COALESCE(mfa_secret_encrypted, ?) WHERE id = ? AND mfa_enabled_at IS NULL",
        [encryptMfaSecret(secret), rows[0].id],
      );
    }
    const [[mfa]] = await pool.execute(
      "SELECT mfa_secret_encrypted, mfa_enabled_at FROM staff WHERE id = ?",
      [rows[0].id],
    );
    if (!mfa?.mfa_secret_encrypted) throw new Error("Staff MFA enrollment has no secret.");

    const setupRequired = !mfa.mfa_enabled_at;
    const setupSecret = setupRequired ? decryptMfaSecret(mfa.mfa_secret_encrypted) : null;
    const challenge = newToken();
    await pool.execute("DELETE FROM staff_mfa_challenges WHERE expires_at <= UTC_TIMESTAMP()");
    await pool.execute(
      "INSERT INTO staff_mfa_challenges (token_hash, staff_id, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))",
      [hashToken(challenge), rows[0].id],
    );
    response.json({
      mfaRequired: true,
      setupRequired,
      challenge,
      ...(setupSecret ? {
        secret: setupSecret,
      } : {}),
    });
  });

  router.post("/mfa/verify", mfaRateLimit, async (request, response) => {
    const { challenge, code } = request.body || {};
    if (typeof challenge !== "string" || challenge.length > 64 || typeof code !== "string" || code.length > 32) {
      return fail(response, 400, "Enter your authenticator code.");
    }

    const connection = await pool.getConnection();
    let recoveryCodes = null;
    let account;
    try {
      await connection.beginTransaction();
      const [[pending]] = await connection.execute(
        `SELECT c.token_hash, s.id, s.username, s.disabled_at, s.mfa_secret_encrypted,
                s.mfa_enabled_at, s.mfa_last_used_step, s.password_change_required
         FROM staff_mfa_challenges c JOIN staff s ON s.id = c.staff_id
         WHERE c.token_hash = ? AND c.expires_at > UTC_TIMESTAMP() FOR UPDATE`,
        [hashToken(challenge)],
      );
      if (!pending || pending.disabled_at || !pending.mfa_secret_encrypted) {
        await connection.rollback();
        return fail(response, 401, "Your sign-in challenge expired. Sign in again.");
      }

      const secret = decryptMfaSecret(pending.mfa_secret_encrypted);
      const step = verifyTotpCode(secret, code);
      const recoveryHash = hashRecoveryCode(code);
      if (step === null) {
        if (!pending.mfa_enabled_at || !recoveryHash) {
          await connection.rollback();
          return fail(response, 401, "The authenticator or recovery code is incorrect.");
        }
        const [deleted] = await connection.execute(
          "DELETE FROM staff_mfa_recovery_codes WHERE staff_id = ? AND code_hash = ?",
          [pending.id, recoveryHash],
        );
        if (deleted.affectedRows !== 1) {
          await connection.rollback();
          return fail(response, 401, "The authenticator or recovery code is incorrect.");
        }
      } else {
        const [updated] = pending.mfa_enabled_at
          ? await connection.execute(
            "UPDATE staff SET mfa_last_used_step = ? WHERE id = ? AND (mfa_last_used_step IS NULL OR mfa_last_used_step < ?)",
            [step, pending.id, step],
          )
          : await connection.execute(
            "UPDATE staff SET mfa_enabled_at = UTC_TIMESTAMP(), mfa_last_used_step = ? WHERE id = ? AND mfa_enabled_at IS NULL",
            [step, pending.id],
          );
        if (updated.affectedRows !== 1) {
          await connection.rollback();
          return fail(response, 401, "That authenticator code has already been used. Enter the current code.");
        }
        if (!pending.mfa_enabled_at) {
          recoveryCodes = createRecoveryCodes();
          for (const recoveryCode of recoveryCodes) {
            await connection.execute(
              "INSERT INTO staff_mfa_recovery_codes (staff_id, code_hash) VALUES (?, ?)",
              [pending.id, hashRecoveryCode(recoveryCode)],
            );
          }
        }
      }

      await connection.execute("DELETE FROM staff_mfa_challenges WHERE token_hash = ?", [pending.token_hash]);
      const token = newToken();
      await connection.execute(
        "INSERT INTO staff_sessions (staff_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))",
        [pending.id, hashToken(token)],
      );
      await connection.commit();
      account = { username: pending.username, passwordChangeRequired: Boolean(pending.password_change_required), token };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    setCookie(response, COOKIE, account.token);
    setCsrfCookie(response, generateCsrfToken());
    audit(pool, account.username, recoveryCodes ? "staff_mfa_enabled" : "staff_login");
    response.json({
      authenticated: true,
      passwordChangeRequired: account.passwordChangeRequired,
      ...(recoveryCodes ? { recoveryCodes } : {}),
    });
  });

  router.post("/logout", async (request, response) => {
    const token = getCookie(request, COOKIE);
    if (token) await pool.execute("DELETE FROM staff_sessions WHERE token_hash = ?", [hashToken(token)]);
    clearCookie(response, COOKIE);
    clearCsrfCookie(response);
    response.json({ authenticated: false });
  });

  router.get("/me", auth(), (request, response) => {
    response.json({
      ...request.user,
      password_change_required: Boolean(request.user.password_change_required),
      ...currentTerm(),
      colleges: loadContent().data.colleges,
      grades: GRADES,
    });
  });

  router.post("/password", passwordChangeRateLimit, auth(), async (request, response) => {
    const { oldPassword, newPassword } = request.body || {};
    if (typeof oldPassword !== "string" || oldPassword.length > 128 || typeof newPassword !== "string") return fail(response, 400, "Complete both password fields.");
    if (!strongPassword(newPassword)) return fail(response, 400, "Use at least 12 characters with uppercase, lowercase, a number, and a symbol.");
    const [rows] = await pool.execute("SELECT password_hash FROM staff WHERE id = ?", [request.user.id]);
    if (!(await verifyPassword(oldPassword, rows[0].password_hash))) return fail(response, 401, "Your current password is incorrect.");
    const token = getCookie(request, COOKIE);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "UPDATE staff SET password_hash = ?, password_change_required = FALSE WHERE id = ?",
        [await hashPassword(newPassword), request.user.id],
      );
      await connection.execute(
        "DELETE FROM staff_sessions WHERE staff_id = ? AND token_hash <> ?",
        [request.user.id, hashToken(token)],
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    response.json({ updated: true });
  });

  // ---- subjects: registrar for any college, dean for their own ----
  const mine = (user, column) => (user.role === "dean" ? { sql: `AND ${column} = ?`, args: [user.college_code] } : { sql: "", args: [] });

  router.get("/subjects", auth("registrar", "dean"), async (request, response) => {
    const scope = mine(request.user, "college_code");
    const [rows] = await pool.execute(
      `SELECT id, code, title, lec_units, lab_units, college_code, year_level, term FROM subjects WHERE 1 = 1 ${scope.sql} ORDER BY year_level, term, code`, scope.args);
    response.json(rows);
  });

  router.post("/subjects", auth("registrar", "dean"), async (request, response) => {
    const b = request.body || {};
    const code = typeof b.code === "string" ? b.code.trim().toUpperCase() : "";
    const college = request.user.role === "dean" ? request.user.college_code : b.college_code;
    if (!/^[A-Z0-9-]{2,16}$/.test(code) || !text(b.title, 3, 160)) return fail(response, 400, "Enter a subject code (letters and numbers) and a title.");
    if (!int(b.lec_units, 0, 9) || !int(b.lab_units, 0, 9) || b.lec_units + b.lab_units === 0) return fail(response, 400, "Lecture and lab units must total at least 1.");
    if (!int(b.year_level, 1, 4) || !int(b.term, 1, 2)) return fail(response, 400, "Choose a year level (1-4) and a semester.");
    if (!colleges().includes(college)) return fail(response, 400, "Choose a college.");
    try {
      await pool.execute("INSERT INTO subjects (code, title, lec_units, lab_units, college_code, year_level, term) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [code, b.title.trim(), b.lec_units, b.lab_units, college, b.year_level, b.term]);
      audit(pool, request.user.username, "subject_added", `${code} ${b.title.trim()} (${college})`);
      response.status(201).json({ created: true });
    } catch (error) { dup(error, response, `Subject code ${code} already exists.`); }
  });

  // ---- sections (offerings) for the current term ----
  const listOfferings = (where, args) => pool.execute(
    `SELECT o.id, o.subject_id, s.code, s.title, s.college_code, s.lec_units, s.lab_units, o.section, o.day, o.start_time, o.end_time, o.room, o.capacity, o.teacher_id, t.name AS teacher,
            (SELECT COUNT(*) FROM enrollments e WHERE e.offering_id = o.id) AS enrolled,
            (SELECT COUNT(*) FROM enrollments e JOIN grades g ON g.enrollment_id = e.id WHERE e.offering_id = o.id) AS graded,
            COALESCE(gs.status, 'open') AS sheet_status, gs.note AS sheet_note
     FROM offerings o JOIN subjects s ON s.id = o.subject_id LEFT JOIN staff t ON t.id = o.teacher_id
     LEFT JOIN grade_sheets gs ON gs.offering_id = o.id
     WHERE o.sy = ? AND o.term = ? ${where} ORDER BY s.year_level, o.section, FIELD(o.day, ${DAY_ORDER}), o.start_time`,
    [currentTerm().sy, currentTerm().term, ...args]);
  const shape = (r) => ({ ...r, start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5), start_time: undefined, end_time: undefined });

  router.get("/offerings", auth("registrar", "dean"), async (request, response) => {
    const scope = mine(request.user, "s.college_code");
    response.json((await listOfferings(scope.sql, scope.args))[0].map(shape));
  });

  // A section may not overlap another one with the same teacher, room or section name on that day.
  async function clash({ day, start, end, teacher_id, room, section }, ignoreId = 0) {
    const { sy, term } = currentTerm();
    const [rows] = await pool.execute(
      `SELECT s.code, o.section FROM offerings o JOIN subjects s ON s.id = o.subject_id
       WHERE o.sy = ? AND o.term = ? AND o.day = ? AND o.start_time < ? AND o.end_time > ? AND o.id <> ?
         AND (o.teacher_id = ? OR (o.room = ? AND o.room <> 'TBA') OR o.section = ?) LIMIT 1`,
      [sy, term, day, end, start, ignoreId, teacher_id ?? 0, room, section]);
    return rows[0] ? `That time overlaps ${rows[0].code} (${rows[0].section}): same teacher, room or section.` : null;
  }
  async function teacherOk(user, teacherId) {
    if (teacherId == null) return true;
    const [rows] = await pool.execute("SELECT college_code FROM staff WHERE id = ? AND role = 'teacher'", [teacherId]);
    return rows[0] && (user.role === "registrar" || rows[0].college_code === user.college_code);
  }

  router.post("/offerings", auth("registrar", "dean"), async (request, response) => {
    const b = request.body || {};
    const room = typeof b.room === "string" && b.room.trim() ? b.room.trim().slice(0, 24) : "TBA";
    const teacherId = b.teacher_id ? Number(b.teacher_id) : null;
    const section = typeof b.section === "string" ? b.section.trim().toUpperCase() : "";
    if (!/^[A-Z0-9-]{2,16}$/.test(section) || !DAYS.includes(b.day) || !timeOk(b.start) || !timeOk(b.end) || b.start >= b.end) {
      return fail(response, 400, "Enter a section, a day, and a start time that is before the end time.");
    }
    const scope = mine(request.user, "college_code");
    const [subjects] = await pool.execute(`SELECT id FROM subjects WHERE id = ? ${scope.sql}`, [Number(b.subject_id), ...scope.args]);
    if (!subjects[0]) return fail(response, 404, "That subject is not in your college.");
    if (!(await teacherOk(request.user, teacherId))) return fail(response, 400, "Choose a teacher from your college.");
    const capacity = b.capacity === undefined || b.capacity === "" ? 40 : Number(b.capacity);
    if (!int(capacity, 1, 200)) return fail(response, 400, "Capacity must be between 1 and 200 students.");
    const problem = await clash({ day: b.day, start: b.start, end: b.end, teacher_id: teacherId, room, section });
    if (problem) return fail(response, 409, problem);
    const { sy, term } = currentTerm();
    try {
      await pool.execute("INSERT INTO offerings (subject_id, section, sy, term, teacher_id, day, start_time, end_time, room, capacity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [subjects[0].id, section, sy, term, teacherId, b.day, b.start, b.end, room, capacity]);
      audit(pool, request.user.username, "section_opened", `${section} ${b.day} ${b.start}-${b.end} ${room}`);
      response.status(201).json({ created: true });
    } catch (error) { dup(error, response, "That subject already has this section this semester."); }
  });

  router.patch("/offerings/:id/teacher", auth("registrar", "dean"), async (request, response) => {
    const teacherId = request.body?.teacher_id ? Number(request.body.teacher_id) : null;
    const scope = mine(request.user, "s.college_code");
    const [rows] = await listOfferings(`AND o.id = ? ${scope.sql}`, [Number(request.params.id), ...scope.args]);
    const o = rows[0] && shape(rows[0]);
    if (!o) return fail(response, 404, "Section not found.");
    if (!(await teacherOk(request.user, teacherId))) return fail(response, 400, "Choose a teacher from your college.");
    const problem = await clash({ ...o, teacher_id: teacherId }, o.id);
    if (problem) return fail(response, 409, problem);
    await pool.execute("UPDATE offerings SET teacher_id = ? WHERE id = ?", [teacherId, o.id]);
    audit(pool, request.user.username, "teacher_assigned", `${o.code} ${o.section} -> teacher #${teacherId ?? "none"}`);
    response.json({ updated: true });
  });

  // Change a section's room, capacity or meeting time. The clash rules apply to the new time.
  router.patch("/offerings/:id", auth("registrar", "dean"), async (request, response) => {
    const b = request.body || {};
    const scope = mine(request.user, "s.college_code");
    const [rows] = await listOfferings(`AND o.id = ? ${scope.sql}`, [Number(request.params.id), ...scope.args]);
    const o = rows[0] && shape(rows[0]);
    if (!o) return fail(response, 404, "Section not found.");
    if (["approved", "final"].includes(o.sheet_status)) return fail(response, 409, "This section's grades are approved. Return the grade sheet before changing it.");
    const next = {
      day: b.day ?? o.day, start: b.start ?? o.start, end: b.end ?? o.end,
      room: typeof b.room === "string" && b.room.trim() ? b.room.trim().slice(0, 24) : o.room,
      capacity: b.capacity === undefined ? o.capacity : Number(b.capacity),
    };
    if (!DAYS.includes(next.day) || !timeOk(next.start) || !timeOk(next.end) || next.start >= next.end) return fail(response, 400, "Enter a day and a start time that is before the end time.");
    if (!int(next.capacity, 1, 200)) return fail(response, 400, "Capacity must be between 1 and 200 students.");
    if (next.capacity < o.enrolled) return fail(response, 409, `${o.enrolled} students are already enrolled, so capacity cannot go below that.`);
    const problem = await clash({ ...next, teacher_id: o.teacher_id, section: o.section }, o.id);
    if (problem) return fail(response, 409, problem);
    await pool.execute("UPDATE offerings SET day = ?, start_time = ?, end_time = ?, room = ?, capacity = ? WHERE id = ?", [next.day, next.start, next.end, next.room, next.capacity, o.id]);
    audit(pool, request.user.username, "section_changed", `${o.code} ${o.section} -> ${next.day} ${next.start}-${next.end} ${next.room} cap ${next.capacity}`);
    response.json({ updated: true });
  });

  router.delete("/offerings/:id", auth("registrar", "dean"), async (request, response) => {
    const scope = mine(request.user, "s.college_code");
    const [rows] = await listOfferings(`AND o.id = ? ${scope.sql}`, [Number(request.params.id), ...scope.args]);
    const o = rows[0];
    if (!o) return fail(response, 404, "Section not found.");
    if (o.enrolled) return fail(response, 409, "Students are enrolled in this section. Drop them first.");
    await pool.execute("DELETE FROM offerings WHERE id = ?", [o.id]);
    audit(pool, request.user.username, "section_deleted", `${o.code} ${o.section}`);
    response.json({ deleted: true });
  });

  // ---- accounts ----
  router.get("/users", auth("registrar", "dean"), async (request, response) => {
    const scope = request.user.role === "dean" ? "AND st.role = 'teacher' AND st.college_code = ?" : "AND st.role IN ('dean', 'teacher')";
    const { sy, term } = currentTerm();
    // Teaching load for the current term: sections, units and weekly hours.
    const [rows] = await pool.execute(
      `SELECT st.id, st.username, st.name, st.role, st.college_code,
              COUNT(o.id) AS sections, COALESCE(SUM(s.lec_units + s.lab_units), 0) AS units,
              COALESCE(ROUND(SUM(TIME_TO_SEC(TIMEDIFF(o.end_time, o.start_time))) / 3600, 1), 0) AS hours
       FROM staff st LEFT JOIN offerings o ON o.teacher_id = st.id AND o.sy = ? AND o.term = ?
       LEFT JOIN subjects s ON s.id = o.subject_id
       WHERE 1 = 1 ${scope} GROUP BY st.id ORDER BY st.role, st.college_code, st.name`,
      [sy, term, ...(request.user.role === "dean" ? [request.user.college_code] : [])]);
    response.json(rows.map((r) => ({ ...r, units: Number(r.units), hours: Number(r.hours) })));
  });

  router.post("/users", auth("registrar", "dean"), async (request, response) => {
    const b = request.body || {};
    const role = request.user.role === "dean" ? "teacher" : b.role;
    const college = request.user.role === "dean" ? request.user.college_code : b.college_code;
    const username = typeof b.username === "string" ? b.username.trim().toUpperCase() : "";
    if (!["dean", "teacher"].includes(role) || !colleges().includes(college)) return fail(response, 400, "Choose a role and a college.");
    if (!/^[A-Z0-9-]{3,32}$/.test(username) || !text(b.name, 2, 120)) return fail(response, 400, "Enter a name and a username (letters, numbers, dashes).");
    if (typeof b.password !== "string" || !strongPassword(b.password)) return fail(response, 400, "Temporary password needs 12+ characters with uppercase, lowercase, a number, and a symbol.");
    if (role === "dean") {
      const [deans] = await pool.execute("SELECT 1 FROM staff WHERE role = 'dean' AND college_code = ?", [college]);
      if (deans[0]) return fail(response, 409, `${college} already has a dean. Remove them first to replace.`);
    }
    try {
      await pool.execute("INSERT INTO staff (username, password_hash, name, role, college_code, password_change_required) VALUES (?, ?, ?, ?, ?, TRUE)",
        [username, await hashPassword(b.password), b.name.trim(), role, college]);
      audit(pool, request.user.username, "staff_created", `${username} (${role}, ${college})`);
      response.status(201).json({ created: true });
    } catch (error) { dup(error, response, `Username ${username} is taken.`); }
  });

  router.delete("/users/:id", auth("registrar"), async (request, response) => {
    const [[target]] = await pool.execute("SELECT username FROM staff WHERE id = ? AND role IN ('dean', 'teacher')", [Number(request.params.id)]);
    if (!target) return fail(response, 404, "Account not found.");
    await pool.execute("DELETE FROM staff WHERE id = ?", [Number(request.params.id)]);
    audit(pool, request.user.username, "staff_removed", target.username);
    response.json({ deleted: true });
  });

  // ---- students and enrollment (registrar) ----
  // Registrar sees every student, a dean only those of their own college. gwa/units come from graded subjects only.
  router.get("/students", auth("registrar", "dean"), async (request, response) => {
    const dean = request.user.role === "dean";
    const [rows] = await pool.execute(
      `SELECT st.student_id, st.name, st.program, st.year_level, st.college_code, st.disabled_at IS NOT NULL AS disabled,
              ROUND(SUM(CASE WHEN g.grade REGEXP '^[0-9]' THEN g.grade * (s.lec_units + s.lab_units) END)
                    / NULLIF(SUM(CASE WHEN g.grade REGEXP '^[0-9]' THEN s.lec_units + s.lab_units END), 0), 2) AS gwa,
              COALESCE(SUM(CASE WHEN g.grade REGEXP '^[0-9]' AND g.grade <= 3 THEN s.lec_units + s.lab_units END), 0) AS units_earned,
              COALESCE(SUM(g.grade = '5.00' OR g.grade = 'INC'), 0) AS at_risk
       FROM students st LEFT JOIN enrollments e ON e.student_id = st.id LEFT JOIN offerings o ON o.id = e.offering_id
       LEFT JOIN subjects s ON s.id = o.subject_id LEFT JOIN grades g ON g.enrollment_id = e.id
       WHERE ${dean ? "st.college_code = ?" : "1 = 1"} GROUP BY st.id ORDER BY st.year_level, st.name`,
      dean ? [request.user.college_code] : []);
    response.json(rows.map((r) => ({ ...r, disabled: Boolean(r.disabled), gwa: r.gwa === null ? null : Number(r.gwa), units_earned: Number(r.units_earned), at_risk: Number(r.at_risk) })));
  });

  router.post("/students", auth("registrar"), async (request, response) => {
    const b = request.body || {};
    const username = typeof b.student_id === "string" ? b.student_id.trim().toUpperCase() : "";
    if (!/^CUT-\d{2}-\d{4}$/.test(username) || !text(b.name, 2, 120)) return fail(response, 400, "Enter a name and a student number like CUT-26-1234.");
    if (typeof b.birthdate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.birthdate) || !int(b.year_level, 1, 4)) return fail(response, 400, "Enter a birthdate and a year level (1-4).");
    if (!colleges().includes(b.college_code)) return fail(response, 400, "Choose the student's college.");
    if (typeof b.password !== "string" || !strongPassword(b.password)) return fail(response, 400, "Temporary password needs 12+ characters with uppercase, lowercase, a number, and a symbol.");
    try {
      await pool.execute("INSERT INTO students (username, password_hash, birthdate, name, student_id, program, year_level, college_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [username, await hashPassword(b.password), b.birthdate, b.name.trim(), username, text(b.program, 3, 120) ? b.program.trim() : DEFAULT_PROGRAM, b.year_level, b.college_code]);
      audit(pool, request.user.username, "student_created", username);
      response.status(201).json({ created: true });
    } catch (error) { dup(error, response, `Student ${username} already exists.`); }
  });

  router.post("/enroll", auth("registrar"), async (request, response) => {
    const { student_id, offering_id } = request.body || {};
    const [students] = await pool.execute("SELECT id FROM students WHERE student_id = ?", [String(student_id || "").trim().toUpperCase()]);
    const [offerings] = await listOfferings("AND o.id = ?", [Number(offering_id)]);
    if (!students[0] || !offerings[0]) return fail(response, 404, "Student or section not found.");
    const o = shape(offerings[0]);
    if (o.enrolled >= o.capacity) return fail(response, 409, `${o.code} ${o.section} is full (${o.capacity} students).`);
    const { sy, term } = currentTerm();
    const [clashes] = await pool.execute(
      `SELECT s.code FROM enrollments e JOIN offerings x ON x.id = e.offering_id JOIN subjects s ON s.id = x.subject_id
       WHERE e.student_id = ? AND x.sy = ? AND x.term = ? AND x.day = ? AND x.start_time < ? AND x.end_time > ? LIMIT 1`,
      [students[0].id, sy, term, o.day, o.end, o.start]);
    if (clashes[0]) return fail(response, 409, `This overlaps ${clashes[0].code} in the student's schedule.`);
    try {
      await pool.execute("INSERT INTO enrollments (student_id, offering_id) VALUES (?, ?)", [students[0].id, o.id]);
      audit(pool, request.user.username, "student_enrolled", `${String(student_id).toUpperCase()} in ${o.code} ${o.section}`);
      response.status(201).json({ enrolled: true });
    } catch (error) { dup(error, response, "Student is already enrolled in this section."); }
  });

  // ---- teacher: own classes and grading ----
  router.get("/classes", auth("teacher"), async (request, response) => {
    response.json((await listOfferings("AND o.teacher_id = ?", [request.user.id]))[0].map(shape));
  });

  router.get("/classes/:id/roster", auth("teacher"), async (request, response) => {
    const { sy, term } = currentTerm();
    const [rows] = await pool.execute(
      `SELECT e.id AS enrollment_id, st.student_id, st.name, g.grade
       FROM offerings o JOIN enrollments e ON e.offering_id = o.id JOIN students st ON st.id = e.student_id
       LEFT JOIN grades g ON g.enrollment_id = e.id
       WHERE o.id = ? AND o.teacher_id = ? AND o.sy = ? AND o.term = ? ORDER BY st.name`,
      [Number(request.params.id), request.user.id, sy, term]);
    response.json(rows);
  });

  const ctx = { pool, auth, fail, mine, listOfferings, shape, clash, int, text, timeOk, DAYS, DEFAULT_PROGRAM, colleges, audit: (user, action, detail) => audit(pool, user.username, action, detail) };
  router.use("/dashboard", dashboardRouter(ctx));
  router.use("/teaching", teachingRouter(ctx));
  router.use("/registrar", registrarRouter(ctx));
  router.use("/uitc", uitcRouter(ctx));
  router.use("/standings", staffStandingsRouter(auth, (user, action, detail) => audit(pool, user.username, action, detail)));
  router.use("/feedback", staffFeedbackRouter(pool, auth));
  router.use("/visits", staffVisitsRouter(pool, auth));

  router.use((error, _request, response, _next) => {
    console.error("Staff API error:", error);
    fail(response, 500, "Something went wrong. Please try again.");
  });
  return router;
}
