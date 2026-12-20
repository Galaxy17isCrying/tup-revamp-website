import express from "express";
import { currentTerm } from "./services/content-service.mjs";
import { audit } from "./audit.mjs";
import { curriculumStatus, graduationReview, pendingEvaluations } from "./records.mjs";

const DOC_TYPES = ["certificate_of_enrollment", "certificate_of_grades", "transcript_of_records", "good_moral", "diploma_copy"];
const CATEGORIES = ["account_access", "portal_error", "wifi_network", "email", "other"];
const clean = (v, min, max) => typeof v === "string" && v.trim().length >= min && v.trim().length <= max;

// Everything a student does beyond viewing a schedule and grades. Mounted behind requireStudent.
export function studentServicesRouter(pool) {
  const router = express.Router();

  router.get("/overview", async (request, response) => {
    const { sy, term } = currentTerm();
    const id = request.student.id;
    const [[unread]] = await pool.execute(
      `SELECT COUNT(*) AS n FROM messages m JOIN message_threads t ON t.id = m.thread_id
       WHERE t.student_id = ? AND m.sender_type = 'staff' AND m.read_at IS NULL AND t.student_trashed_at IS NULL AND t.student_deleted_at IS NULL`, [id]);
    const [[requests]] = await pool.execute("SELECT COUNT(*) AS n FROM document_requests WHERE student_id = ? AND status IN ('pending', 'processing', 'ready')", [id]);
    const [graduation] = await pool.execute("SELECT status FROM graduation_applications WHERE student_id = ?", [id]);
    const [attendance] = await pool.execute(
      `SELECT s.code, s.title, COALESCE(SUM(a.status = 'present'), 0) AS present, COALESCE(SUM(a.status = 'late'), 0) AS late,
              COALESCE(SUM(a.status = 'absent'), 0) AS absent, COALESCE(SUM(a.status = 'excused'), 0) AS excused
       FROM enrollments e JOIN offerings o ON o.id = e.offering_id JOIN subjects s ON s.id = o.subject_id JOIN attendance a ON a.enrollment_id = e.id
       WHERE e.student_id = ? AND o.sy = ? AND o.term = ? GROUP BY s.id, s.code, s.title ORDER BY s.code`, [id, sy, term]);
    const { totals } = await curriculumStatus(pool, id);
    response.json({
      gwa: totals.gwa, unitsEarned: totals.earned, unitsRequired: totals.required, unitsEnrolled: totals.enrolled,
      pendingEvaluations: await pendingEvaluations(pool, id), unreadMessages: Number(unread.n), openRequests: Number(requests.n), graduation: graduation[0]?.status || null,
      attendance: attendance.map((r) => ({ ...r, present: Number(r.present), late: Number(r.late), absent: Number(r.absent), excused: Number(r.excused) })),
    });
  });

  // Certificate of registration plus the full curriculum checklist.
  router.get("/enrollment", async (request, response) => {
    const { sy, term } = currentTerm();
    const [rows] = await pool.execute(
      `SELECT s.code, s.title, s.lec_units, s.lab_units, o.section, o.day, o.start_time, o.end_time, o.room, t.name AS faculty
       FROM enrollments e JOIN offerings o ON o.id = e.offering_id JOIN subjects s ON s.id = o.subject_id LEFT JOIN staff t ON t.id = o.teacher_id
       WHERE e.student_id = ? AND o.sy = ? AND o.term = ? ORDER BY s.code`, [request.student.id, sy, term]);
    const curriculum = await curriculumStatus(pool, request.student.id);
    response.json({
      sy, term, student: { name: request.student.name, id: request.student.student_id, program: request.student.program, yearLevel: request.student.year_level },
      status: rows.length ? "Officially enrolled" : "Not enrolled",
      subjects: rows.map((r) => ({ code: r.code, title: r.title, lec: r.lec_units, lab: r.lab_units, units: r.lec_units + r.lab_units, section: r.section,
        day: r.day, start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5), room: r.room, faculty: r.faculty || "TBA" })),
      curriculum,
    });
  });

  // ---- document requests ----
  router.get("/documents", async (request, response) => {
    const [rows] = await pool.execute("SELECT id, doc_type, copies, purpose, status, note, created_at, updated_at FROM document_requests WHERE student_id = ? ORDER BY id DESC LIMIT 50", [request.student.id]);
    response.json(rows);
  });

  router.post("/documents", async (request, response) => {
    const { doc_type, copies, purpose } = request.body || {};
    if (!DOC_TYPES.includes(doc_type) || !Number.isInteger(copies) || copies < 1 || copies > 5 || !clean(purpose, 3, 160)) {
      return response.status(400).json({ error: "Choose a document, 1 to 5 copies, and tell us what it is for." });
    }
    const [[open]] = await pool.execute("SELECT COUNT(*) AS n FROM document_requests WHERE student_id = ? AND status IN ('pending', 'processing')", [request.student.id]);
    if (open.n >= 5) return response.status(429).json({ error: "You have 5 requests being processed. Wait for some to be ready first." });
    await pool.execute("INSERT INTO document_requests (student_id, doc_type, copies, purpose) VALUES (?, ?, ?, ?)", [request.student.id, doc_type, copies, purpose.trim()]);
    response.status(201).json({ created: true });
  });

  // ---- application for graduation ----
  router.get("/graduation", async (request, response) => {
    const review = await graduationReview(pool, { id: request.student.id, year_level: request.student.year_level });
    const [rows] = await pool.execute("SELECT id, sy, status, dean_note, registrar_note, created_at, updated_at FROM graduation_applications WHERE student_id = ?", [request.student.id]);
    response.json({ ...review, application: rows[0] || null });
  });

  router.post("/graduation", async (request, response) => {
    const review = await graduationReview(pool, { id: request.student.id, year_level: request.student.year_level });
    if (!review.eligible) return response.status(409).json({ error: "Meet every requirement on the checklist before applying." });
    const [rows] = await pool.execute("SELECT id, status FROM graduation_applications WHERE student_id = ?", [request.student.id]);
    if (rows[0] && rows[0].status !== "rejected") return response.status(409).json({ error: "You already have an application on file." });
    const { sy } = currentTerm();
    await pool.execute(
      `INSERT INTO graduation_applications (student_id, sy, status) VALUES (?, ?, 'submitted')
       ON DUPLICATE KEY UPDATE sy = VALUES(sy), status = 'submitted', dean_note = NULL, registrar_note = NULL, dean_id = NULL, registrar_id = NULL`, [request.student.id, sy]);
    audit(pool, request.student.student_id, "graduation_applied", sy);
    response.status(201).json({ submitted: true });
  });

  router.delete("/graduation", async (request, response) => {
    const [result] = await pool.execute("DELETE FROM graduation_applications WHERE student_id = ? AND status = 'submitted'", [request.student.id]);
    result.affectedRows ? response.json({ withdrawn: true }) : response.status(409).json({ error: "Only an application that has not been endorsed yet can be withdrawn." });
  });

  // ---- UITC help desk ----
  router.get("/tickets", async (request, response) => {
    const [rows] = await pool.execute("SELECT id, category, subject, body, status, priority, resolution_note, created_at, updated_at FROM support_tickets WHERE requester_type = 'student' AND requester_id = ? ORDER BY id DESC LIMIT 50", [request.student.id]);
    response.json(rows);
  });

  router.post("/tickets", async (request, response) => {
    const { category, subject, body } = request.body || {};
    if (!CATEGORIES.includes(category) || !clean(subject, 3, 160) || !clean(body, 10, 2000)) {
      return response.status(400).json({ error: "Choose a category, a subject and describe the problem (at least 10 characters)." });
    }
    const [[open]] = await pool.execute("SELECT COUNT(*) AS n FROM support_tickets WHERE requester_type = 'student' AND requester_id = ? AND status IN ('open', 'in_progress')", [request.student.id]);
    if (open.n >= 5) return response.status(429).json({ error: "You already have 5 open tickets. Wait for UITC to resolve some first." });
    await pool.execute("INSERT INTO support_tickets (requester_type, requester_id, requester_name, requester_username, category, subject, body) VALUES ('student', ?, ?, ?, ?, ?, ?)",
      [request.student.id, request.student.name, request.student.student_id, category, subject.trim(), body.trim()]);
    response.status(201).json({ created: true });
  });

  router.use((error, _request, response, _next) => {
    console.error("Student services error:", error);
    response.status(500).json({ error: "Something went wrong. Please try again." });
  });
  return router;
}
