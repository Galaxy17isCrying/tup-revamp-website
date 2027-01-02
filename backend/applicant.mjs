import express from "express";
import { randomBytes } from "node:crypto";
import {
  clearCookie,
  getCookie,
  hashPassword,
  hashToken,
  newToken,
  setCookie,
  strongPassword,
  verifyPassword,
} from "./auth.mjs";
import { setCsrfCookie, clearCsrfCookie, generateCsrfToken } from "./middleware/csrf.mjs";
import { passwordChangeRateLimit, studentLoginRateLimit } from "./middleware/rate-limits.mjs";

const COOKIE = "cu_applicant_session";
const FILE_TYPES = {
  "application/pdf": (d) => d.subarray(0, 4).toString("latin1") === "%PDF",
  "image/jpeg": (d) => d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff,
  "image/png": (d) => d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
};
const REQUIREMENTS = {
  freshman: [["photo", "Recent 2x2 photo"], ["birth_certificate", "Birth certificate"], ["report_card", "Senior high school report card"], ["good_moral", "Good moral certificate"]],
  transfer: [["photo", "Recent 2x2 photo"], ["birth_certificate", "Birth certificate"], ["other", "Transcript of records and honorable dismissal"], ["good_moral", "Good moral certificate"]],
};
const parseJson = (value) => (typeof value === "string" ? JSON.parse(value) : value ?? {});
const DETAIL_FIELDS = { mobile: 32, address: 200, school: 160, strand: 80, average: 6 };
const REQUIREMENT_COLUMNS = "id, requirement_type, label, status, file_name, mime_type, file_size_bytes, review_note, updated_at";

async function getApplicant(request, pool) {
  const token = getCookie(request, COOKIE);
  if (!token) return null;
  const [rows] = await pool.execute(
    `SELECT a.id, a.username, a.email, a.first_name, a.middle_name, a.last_name, a.birthdate, a.converted_student_id
       FROM applicant_sessions s
       JOIN applicants a ON a.id = s.applicant_id
      WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP() AND a.disabled_at IS NULL`,
    [hashToken(token)],
  );
  return rows[0] || null;
}

export function applicantRouter(pool, loginRateLimit = studentLoginRateLimit) {
  const router = express.Router();

  router.post("/register", loginRateLimit, async (request, response) => {
    const { firstName, lastName, email, password, program, applicationType } = request.body || {};
    const type = applicationType === "transfer" ? "transfer" : "freshman";
    if (
      typeof firstName !== "string" || !firstName.trim() ||
      typeof lastName !== "string" || !lastName.trim() ||
      typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof password !== "string" || !strongPassword(password)
    ) {
      return response.status(400).json({ error: "Use a valid name and email, and a strong 12-character password." });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const referenceNumber = `CU-APP-2026-${randomBytes(2).toString("hex").toUpperCase()}`;
    const username = `AP-${referenceNumber.slice(-4)}`;
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [existing] = await connection.execute("SELECT id FROM applicants WHERE email = ?", [normalizedEmail]);
      if (existing.length) {
        await connection.rollback();
        return response.status(409).json({ error: "An applicant account already exists for this email." });
      }

      const [applicantResult] = await connection.execute(
        `INSERT INTO applicants (username, password_hash, email, first_name, last_name)
         VALUES (?, ?, ?, ?, ?)`,
        [username, await hashPassword(password), normalizedEmail, firstName.trim(), lastName.trim()],
      );
      const applicantId = applicantResult.insertId;
      const [applicationResult] = await connection.execute(
        `INSERT INTO applications
          (applicant_id, reference_number, application_type, preferred_program, campus, academic_year, status, submitted_at)
         VALUES (?, ?, ?, ?, 'Manila Campus', '2026-2027', 'submitted', UTC_TIMESTAMP())`,
        [applicantId, referenceNumber, type, typeof program === "string" && program.trim() ? program.trim() : "BS Information Technology"],
      );
      const applicationId = applicationResult.insertId;
      await connection.execute(
        `INSERT INTO entrance_exams (application_id, status) VALUES (?, 'scheduled')`,
        [applicationId],
      );
      for (const [requirementType, label] of REQUIREMENTS[type]) {
        await connection.execute(
          `INSERT INTO applicant_requirements (application_id, requirement_type, label, status)
           VALUES (?, ?, ?, 'missing')`,
          [applicationId, requirementType, label],
        );
      }
      await connection.execute(
        `INSERT INTO admission_messages (application_id, subject, body)
         VALUES (?, 'Application received', 'Your application has been received. Complete the requirements and monitor this portal for your entrance exam and admission status.')`,
        [applicationId],
      );
      await connection.commit();
      setCsrfCookie(response, generateCsrfToken());
      response.status(201).json({ registered: true, username, referenceNumber });
    } catch (error) {
      await connection.rollback();
      console.error("Applicant registration failed:", error);
      response.status(500).json({ error: "Unable to create your applicant account." });
    } finally {
      connection.release();
    }
  });

  router.post("/login", loginRateLimit, async (request, response) => {
    const { username, password } = request.body || {};
    if (typeof username !== "string" || !username.trim() || username.length > 32 || typeof password !== "string" || !password || password.length > 128) {
      return response.status(400).json({ error: "Enter your username and password." });
    }
    try {
      const normalized = username.trim().toUpperCase();
      const [rows] = await pool.execute(
        "SELECT id, password_hash, disabled_at FROM applicants WHERE username = ?",
        [normalized],
      );
      const applicant = rows[0];
      if (!applicant || !(await verifyPassword(password, applicant.password_hash))) {
        return response.status(401).json({ error: "The username or password is incorrect." });
      }
      if (applicant.disabled_at) return response.status(403).json({ error: "This account is disabled. Contact the Admissions Office." });
      await pool.execute("DELETE FROM applicant_sessions WHERE expires_at <= UTC_TIMESTAMP()");
      const token = newToken();
      await pool.execute(
        "INSERT INTO applicant_sessions (applicant_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))",
        [applicant.id, hashToken(token)],
      );
      setCookie(response, COOKIE, token);
      setCsrfCookie(response, generateCsrfToken());
      response.json({ authenticated: true });
    } catch (error) {
      console.error("Applicant sign-in failed:", error);
      response.status(500).json({ error: "Unable to sign in right now." });
    }
  });

  router.post("/logout", async (request, response) => {
    const token = getCookie(request, COOKIE);
    if (token) await pool.execute("DELETE FROM applicant_sessions WHERE token_hash = ?", [hashToken(token)]);
    clearCookie(response, COOKIE);
    clearCsrfCookie(response);
    response.json({ authenticated: false });
  });

  router.get("/portal", async (request, response) => {
    try {
      const applicant = await getApplicant(request, pool);
      if (!applicant) return response.status(401).json({ error: "Sign in to view your applicant portal." });
      const [applications] = await pool.execute(
        `SELECT id, reference_number, application_type, preferred_program, campus, academic_year, status, details, submitted_at
           FROM applications WHERE applicant_id = ?`,
        [applicant.id],
      );
      const application = applications[0];
      if (!application) return response.status(404).json({ error: "Application not found." });
      const studentNumber = applicant.converted_student_id
        ? (await pool.execute("SELECT student_id FROM students WHERE id = ?", [applicant.converted_student_id]))[0][0]?.student_id ?? null
        : null;
      const [[exam], [requirements], [messages]] = await Promise.all([
        pool.execute("SELECT * FROM entrance_exams WHERE application_id = ?", [application.id]),
        pool.execute(`SELECT ${REQUIREMENT_COLUMNS} FROM applicant_requirements WHERE application_id = ? ORDER BY id`, [application.id]),
        pool.execute("SELECT id, subject, body, sender, is_read, sent_at FROM admission_messages WHERE application_id = ? ORDER BY sent_at DESC, id DESC", [application.id]),
      ]);
      response.json({
        applicant: {
          name: [applicant.first_name, applicant.middle_name, applicant.last_name].filter(Boolean).join(" "),
          username: applicant.username,
          email: applicant.email,
          birthdate: applicant.birthdate,
        },
        application: { ...application, details: parseJson(application.details), student_number: studentNumber },
        exam: exam[0] || null,
        requirements,
        messages,
      });
    } catch (error) {
      console.error("Applicant portal load failed:", error);
      response.status(500).json({ error: "Unable to load your applicant portal." });
    }
  });

  // Run the handler with the signed-in applicant and their application, or answer 401/404.
  const withApplication = (handler) => async (request, response) => {
    try {
      const applicant = await getApplicant(request, pool);
      if (!applicant) return response.status(401).json({ error: "Sign in to continue." });
      const [applications] = await pool.execute("SELECT id, status FROM applications WHERE applicant_id = ?", [applicant.id]);
      if (!applications[0]) return response.status(404).json({ error: "Application not found." });
      await handler(request, response, applicant, applications[0]);
    } catch (error) {
      console.error("Applicant request failed:", error);
      response.status(500).json({ error: "Something went wrong. Please try again." });
    }
  };
  const closed = (application) => ["enrolled", "cancelled"].includes(application.status);

  router.put("/application", withApplication(async (request, response, applicant, application) => {
    if (closed(application)) return response.status(409).json({ error: "This application is closed." });
    const b = request.body || {};
    const details = {};
    for (const [key, max] of Object.entries(DETAIL_FIELDS)) {
      const value = typeof b[key] === "string" ? b[key].trim() : "";
      if (value.length > max) return response.status(400).json({ error: `${key} is too long.` });
      details[key] = value;
    }
    if (details.average && !(Number(details.average) >= 60 && Number(details.average) <= 100)) return response.status(400).json({ error: "Enter your general average as a number from 60 to 100." });
    if (typeof b.birthdate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.birthdate) || Number.isNaN(Date.parse(b.birthdate)) || b.birthdate > new Date().toISOString().slice(0, 10)) {
      return response.status(400).json({ error: "Enter your birthdate." });
    }
    await pool.execute("UPDATE applicants SET birthdate = ? WHERE id = ?", [b.birthdate, applicant.id]);
    await pool.execute("UPDATE applications SET details = ? WHERE id = ?", [JSON.stringify(details), application.id]);
    response.json({ saved: true });
  }));

  // Raw bytes, not JSON. PDF, JPEG or PNG up to 2 MB; the file's first bytes must match its declared type.
  router.put("/requirements/:id/file", express.raw({ type: Object.keys(FILE_TYPES), limit: "2mb" }), withApplication(async (request, response, applicant, application) => {
    if (closed(application)) return response.status(409).json({ error: "This application is closed." });
    const type = request.headers["content-type"]?.split(";")[0];
    const data = request.body;
    if (!FILE_TYPES[type] || !Buffer.isBuffer(data) || !data.length || !FILE_TYPES[type](data)) return response.status(400).json({ error: "Upload a PDF, JPEG or PNG file up to 2 MB." });
    const [[requirement]] = await pool.execute("SELECT id, status FROM applicant_requirements WHERE id = ? AND application_id = ?", [Number(request.params.id), application.id]);
    if (!requirement) return response.status(404).json({ error: "Requirement not found." });
    if (requirement.status === "verified") return response.status(409).json({ error: "This document is already verified." });
    const name = String(request.headers["x-file-name"] || "document").replace(/[^\w.\- ]/g, "_").slice(0, 120) || "document";
    await pool.execute("UPDATE applicant_requirements SET status = 'under_review', file_name = ?, mime_type = ?, file_size_bytes = ?, review_note = NULL, reviewed_at = NULL WHERE id = ?", [name, type, data.length, requirement.id]);
    await pool.execute("INSERT INTO applicant_requirement_files (requirement_id, file_data) VALUES (?, ?) ON DUPLICATE KEY UPDATE file_data = VALUES(file_data)", [requirement.id, data]);
    await pool.execute("UPDATE applications SET status = 'requirements_review' WHERE id = ? AND status = 'exam_passed'", [application.id]);
    const [requirements] = await pool.execute(`SELECT ${REQUIREMENT_COLUMNS} FROM applicant_requirements WHERE application_id = ? ORDER BY id`, [application.id]);
    response.json({ requirements });
  }));

  router.post("/messages", withApplication(async (request, response, applicant, application) => {
    const { subject, body } = request.body || {};
    if (typeof subject !== "string" || subject.trim().length < 3 || subject.length > 160 || typeof body !== "string" || body.trim().length < 3 || body.length > 2000) {
      return response.status(400).json({ error: "Enter a subject and a message." });
    }
    const [[recent]] = await pool.execute("SELECT COUNT(*) AS n FROM admission_messages WHERE application_id = ? AND sender = 'applicant' AND sent_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)", [application.id]);
    if (recent.n >= 5) return response.status(429).json({ error: "You can send 5 messages a day. Try again tomorrow." });
    await pool.execute("INSERT INTO admission_messages (application_id, subject, body, sender, is_read) VALUES (?, ?, ?, 'applicant', FALSE)", [application.id, subject.trim(), body.trim()]);
    response.status(201).json({ sent: true });
  }));

  router.post("/messages/read", withApplication(async (_request, response, _applicant, application) => {
    await pool.execute("UPDATE admission_messages SET is_read = TRUE WHERE application_id = ? AND sender = 'admissions'", [application.id]);
    response.json({ read: true });
  }));

  router.post("/password", passwordChangeRateLimit, async (request, response) => {
    const applicant = await getApplicant(request, pool);
    if (!applicant) return response.status(401).json({ error: "Sign in to change your password." });
    const { oldPassword, newPassword } = request.body || {};
    if (typeof oldPassword !== "string" || oldPassword.length > 128 || typeof newPassword !== "string") return response.status(400).json({ error: "Complete both password fields." });
    if (!strongPassword(newPassword)) return response.status(400).json({ error: "Use at least 12 characters with uppercase, lowercase, a number, and a symbol." });
    const [[row]] = await pool.execute("SELECT password_hash FROM applicants WHERE id = ?", [applicant.id]);
    if (!(await verifyPassword(oldPassword, row.password_hash))) return response.status(401).json({ error: "Your current password is incorrect." });
    const token = getCookie(request, COOKIE);
    await pool.execute("UPDATE applicants SET password_hash = ? WHERE id = ?", [await hashPassword(newPassword), applicant.id]);
    await pool.execute("DELETE FROM applicant_sessions WHERE applicant_id = ? AND token_hash <> ?", [applicant.id, hashToken(token)]);
    response.json({ updated: true });
  });

  return router;
}
