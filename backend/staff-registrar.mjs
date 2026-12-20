import express from "express";
import { hashPassword, tempPassword } from "./auth.mjs";
import { currentTerm } from "./services/content-service.mjs";
import { curriculumStatus, graduationReview } from "./records.mjs";

// Applicant program -> [full program name, owning college]. Anything else is kept as typed and the registrar picks the college.
const PROGRAMS = {
  "BS Information Technology": ["Bachelor of Science in Information Technology", "CIT"],
  "BS Computer Engineering": ["Bachelor of Science in Computer Engineering", "COE"],
  "BS Architecture": ["Bachelor of Science in Architecture", "CAFA"],
};
const DOCUMENT_MOVES = { pending: ["processing", "rejected"], processing: ["ready", "rejected"], ready: ["released"], released: [], rejected: [] };
const FILE_TYPES = { "application/pdf": "PDF", "image/jpeg": "JPEG", "image/png": "PNG" };
const parseJson = (value) => (typeof value === "string" ? JSON.parse(value) : value ?? {});
const score = (v) => typeof v === "number" && v >= 0 && v <= 100;

export function registrarRouter({ pool, auth, fail, mine, listOfferings, shape, audit, int, text, colleges }) {
  const router = express.Router();

  // ================= student records and enrollment =================
  const findStudent = async (user, studentNumber) => {
    const dean = user.role === "dean";
    const [rows] = await pool.execute(
      `SELECT id, student_id, name, program, year_level, college_code, birthdate, disabled_at IS NOT NULL AS disabled FROM students
       WHERE student_id = ? ${dean ? "AND college_code = ?" : ""}`, [String(studentNumber).toUpperCase(), ...(dean ? [user.college_code] : [])]);
    return rows[0] || null;
  };

  router.get("/students/:studentId/record", auth("registrar", "dean"), async (request, response) => {
    const student = await findStudent(request.user, request.params.studentId);
    if (!student) return fail(response, 404, "Student not found.");
    const { sy, term } = currentTerm();
    const [current] = await pool.execute(
      `SELECT s.code, s.title, s.lec_units + s.lab_units AS units, o.id AS offering_id, o.section, o.day, o.start_time, o.end_time, o.room, t.name AS teacher, g.grade
       FROM enrollments e JOIN offerings o ON o.id = e.offering_id JOIN subjects s ON s.id = o.subject_id LEFT JOIN staff t ON t.id = o.teacher_id LEFT JOIN grades g ON g.enrollment_id = e.id
       WHERE e.student_id = ? AND o.sy = ? AND o.term = ? ORDER BY FIELD(o.day, 'Mon','Tue','Wed','Thu','Fri','Sat','Sun'), o.start_time`, [student.id, sy, term]);
    const [applications] = await pool.execute("SELECT status FROM graduation_applications WHERE student_id = ?", [student.id]);
    const { id, birthdate, ...shown } = student;
    response.json({
      student: { ...shown, disabled: Boolean(student.disabled) },
      current: current.map((r) => ({ ...r, units: Number(r.units), start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5), start_time: undefined, end_time: undefined })),
      curriculum: await curriculumStatus(pool, id), graduation: applications[0]?.status || null,
    });
  });

  router.patch("/students/:studentId", auth("registrar"), async (request, response) => {
    const b = request.body || {};
    const student = await findStudent(request.user, request.params.studentId);
    if (!student) return fail(response, 404, "Student not found.");
    const year = b.year_level ?? student.year_level;
    const college = b.college_code ?? student.college_code;
    const program = text(b.program, 3, 120) ? b.program.trim() : student.program;
    if (!int(year, 1, 4) || !colleges().includes(college)) return fail(response, 400, "Choose a year level (1-4) and a college.");
    await pool.execute("UPDATE students SET year_level = ?, college_code = ?, program = ? WHERE id = ?", [year, college, program, student.id]);
    audit(request.user, "student_updated", `${student.student_id}: year ${year}, ${college}`);
    response.json({ updated: true });
  });

  // Enroll a student in every section of one block (for example BSIT-2A-M), skipping what cannot be added and saying why.
  router.post("/enroll-block", auth("registrar"), async (request, response) => {
    const { student_id, section } = request.body || {};
    const student = await findStudent(request.user, student_id || "");
    if (!student) return fail(response, 404, "Student not found.");
    const { sy, term } = currentTerm();
    const [offerings] = await listOfferings("AND o.section = ?", [String(section || "").trim().toUpperCase()]);
    if (!offerings.length) return fail(response, 404, "No sections found for that block this semester.");
    const enrolled = []; const skipped = [];
    for (const row of offerings.map(shape)) {
      const [already] = await pool.execute("SELECT 1 FROM enrollments WHERE student_id = ? AND offering_id = ?", [student.id, row.id]);
      if (already[0]) { skipped.push({ code: row.code, reason: "Already enrolled" }); continue; }
      if (row.enrolled >= row.capacity) { skipped.push({ code: row.code, reason: "Section is full" }); continue; }
      const [clashes] = await pool.execute(
        `SELECT s.code FROM enrollments e JOIN offerings x ON x.id = e.offering_id JOIN subjects s ON s.id = x.subject_id
         WHERE e.student_id = ? AND x.sy = ? AND x.term = ? AND x.day = ? AND x.start_time < ? AND x.end_time > ? LIMIT 1`, [student.id, sy, term, row.day, row.end, row.start]);
      if (clashes[0]) { skipped.push({ code: row.code, reason: `Overlaps ${clashes[0].code}` }); continue; }
      await pool.execute("INSERT INTO enrollments (student_id, offering_id) VALUES (?, ?)", [student.id, row.id]);
      enrolled.push(row.code);
    }
    audit(request.user, "block_enrolled", `${student.student_id} in ${String(section).toUpperCase()}: ${enrolled.length} added, ${skipped.length} skipped`);
    response.json({ enrolled, skipped });
  });

  router.delete("/students/:studentId/enrollments/:offeringId", auth("registrar"), async (request, response) => {
    const student = await findStudent(request.user, request.params.studentId);
    if (!student) return fail(response, 404, "Student not found.");
    const [rows] = await pool.execute(
      `SELECT e.id, s.code, o.section, g.grade, COALESCE(gs.status, 'open') AS sheet FROM enrollments e JOIN offerings o ON o.id = e.offering_id JOIN subjects s ON s.id = o.subject_id
       LEFT JOIN grades g ON g.enrollment_id = e.id LEFT JOIN grade_sheets gs ON gs.offering_id = o.id WHERE e.student_id = ? AND e.offering_id = ?`, [student.id, Number(request.params.offeringId)]);
    if (!rows[0]) return fail(response, 404, "The student is not enrolled in that section.");
    if (rows[0].grade || rows[0].sheet !== "open") return fail(response, 409, "A grade is already recorded for this subject, so it cannot be dropped here.");
    await pool.execute("DELETE FROM enrollments WHERE id = ?", [rows[0].id]);
    audit(request.user, "enrollment_dropped", `${student.student_id} from ${rows[0].code} ${rows[0].section}`);
    response.json({ dropped: true });
  });

  // ================= admissions =================
  const detailRows = async (applicationId) => {
    const [[application]] = await pool.execute(
      `SELECT ap.id, ap.reference_number, ap.application_type, ap.preferred_program, ap.campus, ap.academic_year, ap.status, ap.details, ap.submitted_at,
              a.id AS applicant_id, a.username, a.email, a.first_name, a.middle_name, a.last_name, a.birthdate, a.converted_student_id
       FROM applications ap JOIN applicants a ON a.id = ap.applicant_id WHERE ap.id = ?`, [applicationId]);
    return application || null;
  };

  async function recompute(applicationId) {
    const [[application]] = await pool.execute("SELECT status FROM applications WHERE id = ?", [applicationId]);
    if (!application || ["enrolled", "cancelled"].includes(application.status)) return;
    const [[exam]] = await pool.execute("SELECT status, exam_date, overall_score, passing_score FROM entrance_exams WHERE application_id = ?", [applicationId]);
    const [requirements] = await pool.execute("SELECT status FROM applicant_requirements WHERE application_id = ?", [applicationId]);
    let status = "submitted";
    if (exam?.status === "scheduled" && exam.exam_date) status = "exam_scheduled";
    if (exam?.status === "completed") {
      if (Number(exam.overall_score) < Number(exam.passing_score)) status = "exam_failed";
      else if (requirements.length && requirements.every((r) => r.status === "verified")) status = "qualified";
      else if (requirements.some((r) => ["under_review", "verified", "rejected"].includes(r.status))) status = "requirements_review";
      else status = "exam_passed";
    }
    await pool.execute("UPDATE applications SET status = ? WHERE id = ?", [status, applicationId]);
  }
  const notify = (applicationId, subject, body) =>
    pool.execute("INSERT INTO admission_messages (application_id, subject, body) VALUES (?, ?, ?)", [applicationId, subject, body]);

  router.get("/applicants", auth("registrar"), async (_request, response) => {
    const [rows] = await pool.execute(
      `SELECT ap.id, ap.reference_number, ap.application_type, ap.preferred_program, ap.status, ap.submitted_at,
              a.first_name, a.last_name, a.email, ee.status AS exam_status, ee.exam_date, ee.overall_score,
              (SELECT COUNT(*) FROM applicant_requirements r WHERE r.application_id = ap.id AND r.status = 'verified') AS verified,
              (SELECT COUNT(*) FROM applicant_requirements r WHERE r.application_id = ap.id) AS total,
              (SELECT COUNT(*) FROM applicant_requirements r WHERE r.application_id = ap.id AND r.status = 'under_review') AS to_review,
              (SELECT COUNT(*) FROM admission_messages m WHERE m.application_id = ap.id AND m.sender = 'applicant' AND m.is_read = FALSE) AS unread
       FROM applications ap JOIN applicants a ON a.id = ap.applicant_id LEFT JOIN entrance_exams ee ON ee.application_id = ap.id
       ORDER BY ap.status IN ('enrolled', 'cancelled', 'exam_failed'), ap.submitted_at DESC`);
    response.json(rows.map((r) => ({ ...r, name: `${r.first_name} ${r.last_name}`, verified: Number(r.verified), total: Number(r.total), to_review: Number(r.to_review), unread: Number(r.unread) })));
  });

  router.get("/applicants/:id", auth("registrar"), async (request, response) => {
    const application = await detailRows(Number(request.params.id));
    if (!application) return fail(response, 404, "Applicant not found.");
    await pool.execute("UPDATE admission_messages SET is_read = TRUE WHERE application_id = ? AND sender = 'applicant'", [application.id]);
    const [[exam]] = await pool.execute("SELECT * FROM entrance_exams WHERE application_id = ?", [application.id]);
    const [requirements] = await pool.execute("SELECT id, requirement_type, label, status, file_name, mime_type, file_size_bytes, review_note, updated_at FROM applicant_requirements WHERE application_id = ? ORDER BY id", [application.id]);
    const [messages] = await pool.execute("SELECT id, subject, body, sender, sent_at FROM admission_messages WHERE application_id = ? ORDER BY sent_at DESC, id DESC", [application.id]);
    const suggested = PROGRAMS[application.preferred_program] || [application.preferred_program, null];
    response.json({ application: { ...application, details: parseJson(application.details), suggested_program: suggested[0], suggested_college: suggested[1] }, exam: exam || null, requirements, messages });
  });

  router.put("/applicants/:id/exam", auth("registrar"), async (request, response) => {
    const application = await detailRows(Number(request.params.id));
    if (!application) return fail(response, 404, "Applicant not found.");
    if (["enrolled", "cancelled"].includes(application.status)) return fail(response, 409, "This application is closed.");
    const b = request.body || {};
    if (b.scores) {
      const { general, mathematics, science, english } = b.scores;
      if (![general, mathematics, science, english].every(score)) return fail(response, 400, "Enter each section score from 0 to 100.");
      const overall = Number(((general + mathematics + science + english) / 4).toFixed(2));
      await pool.execute(
        `UPDATE entrance_exams SET status = 'completed', general_ability_score = ?, mathematics_score = ?, science_score = ?, english_score = ?, overall_score = ?, recorded_at = UTC_TIMESTAMP() WHERE application_id = ?`,
        [general, mathematics, science, english, overall, application.id]);
      await recompute(application.id);
      const [[exam]] = await pool.execute("SELECT overall_score, passing_score FROM entrance_exams WHERE application_id = ?", [application.id]);
      const passed = Number(exam.overall_score) >= Number(exam.passing_score);
      await notify(application.id, "Your entrance examination result", passed
        ? `You scored ${overall}% and passed the entrance examination. Upload any remaining requirements so the Admissions Office can verify them.`
        : `You scored ${overall}%, below the ${Number(exam.passing_score)}% passing mark. Contact the Admissions Office about retake schedules.`);
      audit(request.user, "exam_recorded", `${application.reference_number}: ${overall}%`);
      return response.json({ overall, passed });
    }
    if (b.no_show) {
      await pool.execute("UPDATE entrance_exams SET status = 'no_show' WHERE application_id = ?", [application.id]);
      await recompute(application.id);
      audit(request.user, "exam_no_show", application.reference_number);
      return response.json({ updated: true });
    }
    if (typeof b.exam_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.exam_date) || Number.isNaN(Date.parse(b.exam_date)) || !text(b.venue, 3, 160)) return fail(response, 400, "Enter an exam date and a venue.");
    await pool.execute(
      `UPDATE entrance_exams SET status = 'scheduled', exam_date = ?, venue = ?, overall_score = NULL, general_ability_score = NULL, mathematics_score = NULL, science_score = NULL, english_score = NULL, recorded_at = NULL WHERE application_id = ?`,
      [b.exam_date, b.venue.trim(), application.id]);
    await recompute(application.id);
    await notify(application.id, "Entrance examination schedule", `Your entrance examination is on ${b.exam_date} at ${b.venue.trim()}. Bring a valid ID and your printed exam permit from the Entrance Exam tab.`);
    audit(request.user, "exam_scheduled", `${application.reference_number}: ${b.exam_date}`);
    response.json({ scheduled: true });
  });

  router.post("/requirements/:id/review", auth("registrar"), async (request, response) => {
    const { decision, note } = request.body || {};
    if (!["verified", "rejected"].includes(decision)) return fail(response, 400, "Choose verify or reject.");
    if (decision === "rejected" && !text(note, 3, 255)) return fail(response, 400, "Tell the applicant what is wrong with the document.");
    const [[requirement]] = await pool.execute("SELECT id, application_id, label, status FROM applicant_requirements WHERE id = ?", [Number(request.params.id)]);
    if (!requirement) return fail(response, 404, "Requirement not found.");
    if (!["under_review", "uploaded"].includes(requirement.status)) return fail(response, 409, "Only an uploaded document can be reviewed.");
    await pool.execute("UPDATE applicant_requirements SET status = ?, review_note = ?, reviewed_at = UTC_TIMESTAMP() WHERE id = ?", [decision, decision === "rejected" ? note.trim() : null, requirement.id]);
    await recompute(requirement.application_id);
    if (decision === "rejected") await notify(requirement.application_id, `${requirement.label}: please upload again`, note.trim());
    audit(request.user, `requirement_${decision}`, `${requirement.label} (application #${requirement.application_id})`);
    response.json({ status: decision });
  });

  router.get("/requirements/:id/file", auth("registrar"), async (request, response) => {
    const [[row]] = await pool.execute(
      `SELECT r.file_name, r.mime_type, f.file_data FROM applicant_requirements r JOIN applicant_requirement_files f ON f.requirement_id = r.id WHERE r.id = ?`, [Number(request.params.id)]);
    if (!row) return fail(response, 404, "No file has been uploaded for this requirement.");
    response.set({ "Content-Type": row.mime_type, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": `inline; filename="${row.file_name.replace(/[^\w.\- ]/g, "_")}"` });
    response.send(row.file_data);
  });

  router.post("/applicants/:id/message", auth("registrar"), async (request, response) => {
    const { subject, body } = request.body || {};
    if (!text(subject, 3, 160) || !text(body, 3, 2000)) return fail(response, 400, "Enter a subject and a message.");
    const application = await detailRows(Number(request.params.id));
    if (!application) return fail(response, 404, "Applicant not found.");
    await notify(application.id, subject.trim(), body.trim());
    response.status(201).json({ sent: true });
  });

  // Turn a qualified applicant into a student: number, record, temporary password. The password is shown once and never stored in clear.
  router.post("/applicants/:id/admit", auth("registrar"), async (request, response) => {
    const b = request.body || {};
    const application = await detailRows(Number(request.params.id));
    if (!application) return fail(response, 404, "Applicant not found.");
    if (application.status !== "qualified") return fail(response, 409, "Only qualified applicants (exam passed, every document verified) can be admitted.");
    const birthdate = typeof b.birthdate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.birthdate) ? b.birthdate : application.birthdate;
    if (!birthdate) return fail(response, 400, "Enter the applicant's birthdate. They have not provided one.");
    if (!colleges().includes(b.college_code)) return fail(response, 400, "Choose the student's college.");
    const yy = application.academic_year.slice(2, 4);
    const program = (PROGRAMS[application.preferred_program] || [application.preferred_program])[0];
    const password = tempPassword();
    const name = [application.first_name, application.middle_name, application.last_name].filter(Boolean).join(" ");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[last]] = await connection.execute("SELECT MAX(CAST(SUBSTRING(student_id, 8) AS UNSIGNED)) AS n FROM students WHERE student_id LIKE ?", [`CUT-${yy}-%`]);
      const studentNumber = `CUT-${yy}-${String((last.n || 1000) + 1).padStart(4, "0")}`;
      const [result] = await connection.execute(
        "INSERT INTO students (username, password_hash, birthdate, name, student_id, program, year_level, college_code) VALUES (?, ?, ?, ?, ?, ?, 1, ?)",
        [studentNumber, await hashPassword(password), birthdate, name, studentNumber, program, b.college_code]);
      await connection.execute("UPDATE applicants SET converted_student_id = ?, birthdate = ? WHERE id = ?", [result.insertId, birthdate, application.applicant_id]);
      await connection.execute("UPDATE applications SET status = 'enrolled' WHERE id = ?", [application.id]);
      await connection.execute("INSERT INTO admission_messages (application_id, subject, body) VALUES (?, ?, ?)",
        [application.id, "Welcome to Coding University", `Your admission is confirmed. Your student number is ${studentNumber}. The Registrar will give you your temporary password and enrollment instructions.`]);
      await connection.commit();
      audit(request.user, "applicant_admitted", `${application.reference_number} -> ${studentNumber}`);
      response.status(201).json({ student_number: studentNumber, temporary_password: password, birthdate });
    } catch (error) {
      await connection.rollback();
      if (error.code === "ER_DUP_ENTRY") return fail(response, 409, "Another student was created at the same moment. Try again.");
      throw error;
    } finally { connection.release(); }
  });

  // ================= document requests =================
  router.get("/documents", auth("registrar"), async (_request, response) => {
    const [rows] = await pool.execute(
      `SELECT d.id, d.doc_type, d.copies, d.purpose, d.status, d.note, d.created_at, d.updated_at, st.student_id, st.name, st.year_level
       FROM document_requests d JOIN students st ON st.id = d.student_id
       ORDER BY d.status IN ('released', 'rejected'), d.created_at`);
    response.json(rows);
  });

  router.patch("/documents/:id", auth("registrar"), async (request, response) => {
    const { status, note } = request.body || {};
    const [[row]] = await pool.execute("SELECT id, status, doc_type FROM document_requests WHERE id = ?", [Number(request.params.id)]);
    if (!row) return fail(response, 404, "Request not found.");
    if (!DOCUMENT_MOVES[row.status].includes(status)) return fail(response, 409, `A ${row.status} request cannot become ${status}.`);
    if (status === "rejected" && !text(note, 3, 255)) return fail(response, 400, "Tell the student why it was rejected.");
    await pool.execute("UPDATE document_requests SET status = ?, note = ?, handled_by = ? WHERE id = ?", [status, text(note, 1, 255) ? note.trim() : null, request.user.id, row.id]);
    audit(request.user, "document_request", `#${row.id} ${row.doc_type} -> ${status}`);
    response.json({ status });
  });

  // ================= graduation =================
  router.get("/graduation", auth("registrar", "dean"), async (request, response) => {
    const dean = request.user.role === "dean";
    const [rows] = await pool.execute(
      `SELECT ga.id, ga.status, ga.sy, ga.dean_note, ga.registrar_note, ga.created_at, st.id AS sid, st.student_id, st.name, st.college_code, st.year_level, st.program
       FROM graduation_applications ga JOIN students st ON st.id = ga.student_id ${dean ? "WHERE st.college_code = ?" : ""}
       ORDER BY FIELD(ga.status, 'submitted', 'endorsed', 'approved', 'rejected'), ga.created_at`, dean ? [request.user.college_code] : []);
    const list = [];
    for (const { sid, ...row } of rows) {
      const review = await graduationReview(pool, { id: sid, year_level: row.year_level });
      list.push({ ...row, gwa: review.totals.gwa, remaining_units: review.remainingUnits, honors: review.honors, unmet: review.checks.filter((c) => !c.met).map((c) => c.label) });
    }
    response.json(list);
  });

  // endorse: dean, submitted -> endorsed. approve: registrar, endorsed -> approved. reject: dean (submitted) or registrar (submitted or endorsed).
  router.post("/graduation/:id/decide", auth("registrar", "dean"), async (request, response) => {
    const { decision, note } = request.body || {};
    const dean = request.user.role === "dean";
    const [[row]] = await pool.execute(
      `SELECT ga.id, ga.status, st.student_id FROM graduation_applications ga JOIN students st ON st.id = ga.student_id
       WHERE ga.id = ? ${dean ? "AND st.college_code = ?" : ""}`, [Number(request.params.id), ...(dean ? [request.user.college_code] : [])]);
    if (!row) return fail(response, 404, "Application not found.");
    const next = { endorse: ["submitted", "endorsed", "dean"], approve: ["endorsed", "approved", "registrar"], reject: [dean ? ["submitted"] : ["submitted", "endorsed"], "rejected", request.user.role] }[decision];
    if (!next) return fail(response, 400, "Choose endorse, approve or reject.");
    if (next[2] !== request.user.role) return fail(response, 403, "Your role cannot do this.");
    if (![].concat(next[0]).includes(row.status)) return fail(response, 409, `A ${row.status} application cannot be ${decision === "reject" ? "rejected" : decision + "d"}.`);
    if (decision === "reject" && !text(note, 3, 255)) return fail(response, 400, "Tell the student why it was rejected.");
    const column = dean ? "dean" : "registrar";
    await pool.execute(`UPDATE graduation_applications SET status = ?, ${column}_note = ?, ${column}_id = ? WHERE id = ?`, [next[1], text(note, 1, 255) ? note.trim() : null, request.user.id, row.id]);
    audit(request.user, `graduation_${next[1]}`, row.student_id);
    response.json({ status: next[1] });
  });

  return router;
}
