import express from "express";
import { currentTerm } from "./services/content-service.mjs";
import { GRADES, manilaDate } from "./records.mjs";

const ATTENDANCE = ["present", "late", "absent", "excused"];
const CRITERIA = ["teaching_effectiveness", "subject_mastery", "communication", "classroom_management", "student_support", "overall_rating"];
const MIN_RESPONSES = 3; // comments and per-criterion results stay hidden below this, so a student cannot be picked out

// Grade sheet moves: action -> [allowed current statuses, next status, roles]. A section with no row is "open".
const SHEET_MOVES = {
  approve: [["submitted"], "approved", ["dean", "registrar"]],
  return: [["submitted", "approved"], "returned", ["dean", "registrar"]],
  finalize: [["approved"], "final", ["registrar"]],
  reopen: [["final"], "returned", ["registrar"]],
};

export function teachingRouter({ pool, auth, fail, mine, listOfferings, shape, audit }) {
  const router = express.Router();

  // A class of the signed-in teacher this semester, with its grade sheet status.
  async function ownClass(request, id) {
    const [rows] = await listOfferings("AND o.id = ? AND o.teacher_id = ?", [Number(id), request.user.id]);
    return rows[0] ? shape(rows[0]) : null;
  }
  const editable = (cls) => ["open", "returned"].includes(cls.sheet_status);

  // ---- grading ----
  router.put("/classes/:id/grades", auth("teacher"), async (request, response) => {
    const cls = await ownClass(request, request.params.id);
    if (!cls) return fail(response, 404, "That is not one of your classes.");
    if (!editable(cls)) return fail(response, 409, "This grade sheet is already submitted. Ask your dean to return it if you need changes.");
    const entries = request.body?.grades;
    if (!Array.isArray(entries) || !entries.length || entries.length > 300 || entries.some((g) => !Number.isInteger(g?.enrollment_id) || (g.grade !== "" && !GRADES.includes(g.grade)))) {
      return fail(response, 400, "Send a list of enrollments with grades from the scale.");
    }
    const [own] = await pool.execute("SELECT id FROM enrollments WHERE offering_id = ?", [cls.id]);
    const ids = new Set(own.map((r) => r.id));
    if (entries.some((g) => !ids.has(g.enrollment_id))) return fail(response, 404, "A student in that list is not in this class.");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      for (const { enrollment_id, grade } of entries) {
        if (grade === "") await connection.execute("DELETE FROM grades WHERE enrollment_id = ?", [enrollment_id]);
        else await connection.execute("INSERT INTO grades (enrollment_id, grade, graded_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE grade = VALUES(grade), graded_by = VALUES(graded_by)", [enrollment_id, grade, request.user.id]);
      }
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); }
    response.json({ saved: entries.length });
  });

  router.post("/classes/:id/submit", auth("teacher"), async (request, response) => {
    const cls = await ownClass(request, request.params.id);
    if (!cls) return fail(response, 404, "That is not one of your classes.");
    if (!editable(cls)) return fail(response, 409, "This grade sheet is already submitted.");
    if (!cls.enrolled) return fail(response, 409, "There are no students in this class.");
    if (cls.graded < cls.enrolled) return fail(response, 409, `${cls.enrolled - cls.graded} student${cls.enrolled - cls.graded > 1 ? "s have" : " has"} no grade yet. Use INC if work is incomplete.`);
    await pool.execute(
      `INSERT INTO grade_sheets (offering_id, status, submitted_at, reviewed_by, reviewed_at, note) VALUES (?, 'submitted', UTC_TIMESTAMP(), NULL, NULL, NULL)
       ON DUPLICATE KEY UPDATE status = 'submitted', submitted_at = UTC_TIMESTAMP(), reviewed_by = NULL, reviewed_at = NULL, note = NULL`, [cls.id]);
    audit(request.user, "grades_submitted", `${cls.code} ${cls.section}`);
    response.json({ submitted: true });
  });

  // ---- attendance ----
  const validDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && value <= manilaDate();

  router.get("/classes/:id/attendance", auth("teacher"), async (request, response) => {
    const cls = await ownClass(request, request.params.id);
    if (!cls) return fail(response, 404, "That is not one of your classes.");
    const date = request.query.date ?? manilaDate();
    if (!validDate(date)) return fail(response, 400, "Choose today or an earlier date.");
    const [rows] = await pool.execute(
      `SELECT e.id AS enrollment_id, st.student_id, st.name,
              MAX(CASE WHEN a.session_date = ? THEN a.status END) AS status,
              COALESCE(SUM(a.status = 'present'), 0) AS present, COALESCE(SUM(a.status = 'late'), 0) AS late,
              COALESCE(SUM(a.status = 'absent'), 0) AS absent, COALESCE(SUM(a.status = 'excused'), 0) AS excused
       FROM enrollments e JOIN students st ON st.id = e.student_id LEFT JOIN attendance a ON a.enrollment_id = e.id
       WHERE e.offering_id = ? GROUP BY e.id, st.student_id, st.name ORDER BY st.name`, [date, cls.id]);
    const [sessions] = await pool.execute(
      "SELECT DISTINCT a.session_date AS d FROM attendance a JOIN enrollments e ON e.id = a.enrollment_id WHERE e.offering_id = ? ORDER BY d DESC LIMIT 60", [cls.id]);
    response.json({ date, sessions: sessions.map((r) => r.d), rows: rows.map((r) => ({ ...r, present: Number(r.present), late: Number(r.late), absent: Number(r.absent), excused: Number(r.excused) })) });
  });

  router.put("/classes/:id/attendance", auth("teacher"), async (request, response) => {
    const cls = await ownClass(request, request.params.id);
    if (!cls) return fail(response, 404, "That is not one of your classes.");
    const { date, marks } = request.body || {};
    if (!validDate(date)) return fail(response, 400, "Choose today or an earlier date.");
    if (!Array.isArray(marks) || !marks.length || marks.length > 300 || marks.some((m) => !Number.isInteger(m?.enrollment_id) || !ATTENDANCE.includes(m.status))) return fail(response, 400, "Mark each student present, late, absent or excused.");
    const [own] = await pool.execute("SELECT id FROM enrollments WHERE offering_id = ?", [cls.id]);
    const ids = new Set(own.map((r) => r.id));
    if (marks.some((m) => !ids.has(m.enrollment_id))) return fail(response, 404, "A student in that list is not in this class.");
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      for (const m of marks) await connection.execute("INSERT INTO attendance (enrollment_id, session_date, status) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = VALUES(status)", [m.enrollment_id, date, m.status]);
      await connection.commit();
    } catch (error) { await connection.rollback(); throw error; } finally { connection.release(); }
    response.json({ saved: marks.length });
  });

  // ---- grade sheet review (dean for their college, registrar for all) ----
  router.get("/sheets", auth("registrar", "dean"), async (request, response) => {
    const scope = mine(request.user, "s.college_code");
    const [rows] = await listOfferings(scope.sql, scope.args);
    const ids = rows.map((r) => r.id);
    const [stats] = ids.length ? await pool.query(
      `SELECT e.offering_id, ROUND(AVG(CASE WHEN g.grade REGEXP '^[0-9]' THEN g.grade END), 2) AS average,
              SUM(g.grade = '5.00') AS failed, SUM(g.grade = 'INC') AS inc, SUM(g.grade = 'DRP') AS dropped
       FROM enrollments e JOIN grades g ON g.enrollment_id = e.id WHERE e.offering_id IN (?) GROUP BY e.offering_id`, [ids]) : [[]];
    const byOffering = new Map(stats.map((r) => [r.offering_id, r]));
    response.json(rows.map(shape).map((o) => {
      const st = byOffering.get(o.id);
      return { id: o.id, code: o.code, title: o.title, college_code: o.college_code, section: o.section, teacher: o.teacher, enrolled: o.enrolled, graded: o.graded,
        status: o.sheet_status, note: o.sheet_note, average: st?.average == null ? null : Number(st.average), failed: Number(st?.failed || 0), inc: Number(st?.inc || 0), dropped: Number(st?.dropped || 0) };
    }));
  });

  router.post("/sheets/:id/review", auth("registrar", "dean"), async (request, response) => {
    const { action, note } = request.body || {};
    const move = SHEET_MOVES[action];
    if (!move) return fail(response, 400, "Choose approve, return, finalize or reopen.");
    if (!move[2].includes(request.user.role)) return fail(response, 403, "Your role cannot do this.");
    if (["return", "reopen"].includes(action) && !(typeof note === "string" && note.trim().length >= 3)) return fail(response, 400, "Tell the teacher what to fix.");
    const scope = mine(request.user, "s.college_code");
    const [rows] = await listOfferings(`AND o.id = ? ${scope.sql}`, [Number(request.params.id), ...scope.args]);
    const o = rows[0];
    if (!o) return fail(response, 404, "Grade sheet not found.");
    if (!move[0].includes(o.sheet_status)) return fail(response, 409, `A ${o.sheet_status} grade sheet cannot be ${action === "return" ? "returned" : action + "d"}.`);
    await pool.execute(
      `INSERT INTO grade_sheets (offering_id, status, reviewed_by, reviewed_at, note) VALUES (?, ?, ?, UTC_TIMESTAMP(), ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status), reviewed_by = VALUES(reviewed_by), reviewed_at = VALUES(reviewed_at), note = VALUES(note)`,
      [o.id, move[1], request.user.id, typeof note === "string" && note.trim() ? note.trim().slice(0, 255) : null]);
    audit(request.user, `grades_${move[1]}`, `${o.code} ${o.section}`);
    response.json({ status: move[1] });
  });

  // ---- faculty evaluation results: a teacher sees their own, a dean their college's ----
  const summarize = (rows) => {
    const n = rows.length;
    const average = (key) => (n ? Number((rows.reduce((sum, r) => sum + r[key], 0) / n).toFixed(2)) : null);
    const open = n >= MIN_RESPONSES;
    return {
      responses: n, overall: average("overall_rating"),
      criteria: open ? Object.fromEntries(CRITERIA.map((key) => [key, average(key)])) : null,
      comments: open ? rows.map((r) => r.comments).filter(Boolean) : [], hidden: n > 0 && !open,
    };
  };
  const evaluationRows = async (where, args) => (await pool.execute(
    `SELECT fe.staff_id, fe.sy, fe.term, fe.teaching_effectiveness, fe.subject_mastery, fe.communication, fe.classroom_management, fe.student_support, fe.overall_rating, fe.comments
     FROM faculty_evaluations fe JOIN staff t ON t.id = fe.staff_id WHERE ${where} ORDER BY fe.submitted_at`, args))[0];

  router.get("/my-evaluations", auth("teacher"), async (request, response) => {
    const rows = await evaluationRows("fe.staff_id = ?", [request.user.id]);
    const groups = new Map();
    for (const r of rows) (groups.get(`${r.sy}|${r.term}`) || groups.set(`${r.sy}|${r.term}`, []).get(`${r.sy}|${r.term}`)).push(r);
    response.json({
      minimum: MIN_RESPONSES,
      terms: [...groups].map(([key, list]) => { const [sy, term] = key.split("|"); return { sy, term: Number(term), ...summarize(list) }; })
        .sort((a, b) => b.sy.localeCompare(a.sy) || b.term - a.term),
    });
  });

  router.get("/evaluations", auth("registrar", "dean"), async (request, response) => {
    const { sy, term } = currentTerm();
    const scope = mine(request.user, "t.college_code");
    const [teachers] = await pool.execute(`SELECT t.id, t.name, t.college_code FROM staff t WHERE t.role = 'teacher' ${scope.sql} ORDER BY t.college_code, t.name`, scope.args);
    const rows = await evaluationRows(`fe.sy = ? AND fe.term = ? ${scope.sql}`, [sy, term, ...scope.args]);
    response.json({
      sy, term, minimum: MIN_RESPONSES,
      teachers: teachers.map((t) => ({ ...t, ...summarize(rows.filter((r) => r.staff_id === t.id)) })),
    });
  });

  return router;
}
