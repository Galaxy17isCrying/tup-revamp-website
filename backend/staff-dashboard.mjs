import express from "express";
import { currentTerm } from "./services/content-service.mjs";

// One endpoint, one shape for every role: stats to glance at, "attention" items that name the tab where the work is,
// and an optional extra (today's classes for teachers, recent activity for UITC).
export function dashboardRouter({ pool, auth, shape, listOfferings }) {
  const router = express.Router();
  const count = async (sql, args = []) => Number((await pool.execute(sql, args))[0][0].n);
  const stat = (label, value, hint = "") => ({ label, value, hint });
  const attention = (items) => items.filter((item) => item.count > 0);

  router.get("/", auth(), async (request, response) => {
    const { sy, term } = currentTerm();
    const t = [sy, term];
    const user = request.user;

    if (user.role === "teacher") {
      const [rows] = await listOfferings("AND o.teacher_id = ?", [user.id]);
      const classes = rows.map(shape);
      const today = new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: "Asia/Manila" });
      const rating = await pool.execute("SELECT ROUND(AVG(overall_rating), 2) AS n FROM faculty_evaluations WHERE staff_id = ? AND sy = ? AND term = ?", [user.id, ...t]);
      const ungraded = classes.filter((c) => ["open", "returned"].includes(c.sheet_status) && c.graded < c.enrolled);
      return response.json({
        stats: [
          stat("Classes this semester", classes.length), stat("Students", classes.reduce((n, c) => n + c.enrolled, 0)),
          stat("Grades still to enter", classes.reduce((n, c) => n + (c.enrolled - c.graded), 0)),
          stat("Evaluation rating", rating[0][0].n === null ? "—" : Number(rating[0][0].n).toFixed(2), "out of 5"),
        ],
        attention: attention([
          { label: "Classes with grades still to enter", count: ungraded.length, tab: "Classes" },
          { label: "Grade sheets returned for changes", count: classes.filter((c) => c.sheet_status === "returned").length, tab: "Classes" },
        ]),
        today: classes.filter((c) => c.day === today).sort((a, b) => a.start.localeCompare(b.start)),
      });
    }

    if (user.role === "dean") {
      const c = user.college_code;
      const [unassigned, sections, teachers, subjects, students, sheets, graduation, atRisk, rating] = await Promise.all([
        count("SELECT COUNT(*) AS n FROM offerings o JOIN subjects s ON s.id = o.subject_id WHERE o.sy = ? AND o.term = ? AND s.college_code = ? AND o.teacher_id IS NULL", [...t, c]),
        count("SELECT COUNT(*) AS n FROM offerings o JOIN subjects s ON s.id = o.subject_id WHERE o.sy = ? AND o.term = ? AND s.college_code = ?", [...t, c]),
        count("SELECT COUNT(*) AS n FROM staff WHERE role = 'teacher' AND college_code = ?", [c]),
        count("SELECT COUNT(*) AS n FROM subjects WHERE college_code = ?", [c]),
        count("SELECT COUNT(*) AS n FROM students WHERE college_code = ?", [c]),
        count("SELECT COUNT(*) AS n FROM grade_sheets gs JOIN offerings o ON o.id = gs.offering_id JOIN subjects s ON s.id = o.subject_id WHERE gs.status = 'submitted' AND s.college_code = ?", [c]),
        count("SELECT COUNT(*) AS n FROM graduation_applications ga JOIN students st ON st.id = ga.student_id WHERE ga.status = 'submitted' AND st.college_code = ?", [c]),
        count(`SELECT COUNT(DISTINCT e.student_id) AS n FROM enrollments e JOIN grades g ON g.enrollment_id = e.id JOIN students st ON st.id = e.student_id
               WHERE st.college_code = ? AND g.grade IN ('5.00', 'INC')`, [c]),
        pool.execute("SELECT ROUND(AVG(fe.overall_rating), 2) AS n FROM faculty_evaluations fe JOIN staff t ON t.id = fe.staff_id WHERE t.college_code = ? AND fe.sy = ? AND fe.term = ?", [c, ...t]),
      ]);
      return response.json({
        stats: [stat("Students", students), stat("Teachers", teachers), stat("Sections this semester", sections, `${subjects} subjects in the catalog`),
          stat("Faculty rating", rating[0][0].n === null ? "—" : Number(rating[0][0].n).toFixed(2), "out of 5")],
        attention: attention([
          { label: "Grade sheets waiting for your review", count: sheets, tab: "Grade sheets" },
          { label: "Graduation applications to endorse", count: graduation, tab: "Graduation" },
          { label: "Sections without a teacher", count: unassigned, tab: "Sections" },
          { label: "Students with a failed or incomplete grade", count: atRisk, tab: "Students" },
        ]),
      });
    }

    if (user.role === "registrar") {
      const [students, enrolled, sections, teachers, unassigned, empty, review, ready, documents, approved, endorsed] = await Promise.all([
        count("SELECT COUNT(*) AS n FROM students"),
        count("SELECT COUNT(DISTINCT e.student_id) AS n FROM enrollments e JOIN offerings o ON o.id = e.offering_id WHERE o.sy = ? AND o.term = ?", t),
        count("SELECT COUNT(*) AS n FROM offerings WHERE sy = ? AND term = ?", t),
        count("SELECT COUNT(*) AS n FROM staff WHERE role = 'teacher'"),
        count("SELECT COUNT(*) AS n FROM offerings WHERE sy = ? AND term = ? AND teacher_id IS NULL", t),
        count("SELECT COUNT(*) AS n FROM offerings o WHERE o.sy = ? AND o.term = ? AND NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.offering_id = o.id)", t),
        count("SELECT COUNT(*) AS n FROM applicant_requirements WHERE status = 'under_review'"),
        count("SELECT COUNT(*) AS n FROM applications WHERE status = 'qualified'"),
        count("SELECT COUNT(*) AS n FROM document_requests WHERE status IN ('pending', 'processing')"),
        count("SELECT COUNT(*) AS n FROM grade_sheets WHERE status = 'approved'"),
        count("SELECT COUNT(*) AS n FROM graduation_applications WHERE status = 'endorsed'"),
      ]);
      return response.json({
        stats: [stat("Students", students, `${enrolled} enrolled this semester`), stat("Sections this semester", sections), stat("Teachers", teachers),
          stat("Applicants in process", await count("SELECT COUNT(*) AS n FROM applications WHERE status NOT IN ('enrolled', 'cancelled', 'exam_failed')"))],
        attention: attention([
          { label: "Applicant documents to review", count: review, tab: "Admissions" },
          { label: "Qualified applicants ready to be admitted", count: ready, tab: "Admissions" },
          { label: "Document requests to process", count: documents, tab: "Requests" },
          { label: "Approved grade sheets to finalize", count: approved, tab: "Grade sheets" },
          { label: "Graduation applications to approve", count: endorsed, tab: "Graduation" },
          { label: "Sections without a teacher", count: unassigned, tab: "Sections" },
          { label: "Sections with no students yet", count: empty, tab: "Sections" },
        ]),
      });
    }

    // UITC
    const [open, progress, high, disabled, sessions] = await Promise.all([
      count("SELECT COUNT(*) AS n FROM support_tickets WHERE status = 'open'"),
      count("SELECT COUNT(*) AS n FROM support_tickets WHERE status = 'in_progress'"),
      count("SELECT COUNT(*) AS n FROM support_tickets WHERE status IN ('open', 'in_progress') AND priority = 'high'"),
      count("SELECT (SELECT COUNT(*) FROM students WHERE disabled_at IS NOT NULL) + (SELECT COUNT(*) FROM staff WHERE disabled_at IS NOT NULL) + (SELECT COUNT(*) FROM applicants WHERE disabled_at IS NOT NULL) AS n"),
      count(`SELECT (SELECT COUNT(*) FROM student_sessions WHERE expires_at > UTC_TIMESTAMP()) + (SELECT COUNT(*) FROM staff_sessions WHERE expires_at > UTC_TIMESTAMP())
             + (SELECT COUNT(*) FROM applicant_sessions WHERE expires_at > UTC_TIMESTAMP()) AS n`),
    ]);
    const [recent] = await pool.execute("SELECT id, actor, action, detail, created_at FROM audit_log ORDER BY id DESC LIMIT 8");
    response.json({
      stats: [stat("Open tickets", open), stat("In progress", progress), stat("Active sessions", sessions, "students, staff and applicants"), stat("Disabled accounts", disabled)],
      attention: attention([
        { label: "New tickets waiting", count: open, tab: "Tickets" },
        { label: "High-priority tickets still open", count: high, tab: "Tickets" },
        { label: "Disabled accounts to review", count: disabled, tab: "Accounts" },
      ]),
      recent,
    });
  });

  return router;
}
