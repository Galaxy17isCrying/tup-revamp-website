import { currentTerm } from "./services/content-service.mjs";

export const GRADES = ["1.00", "1.25", "1.50", "1.75", "2.00", "2.25", "2.50", "2.75", "3.00", "5.00", "INC", "DRP"];
const points = (grade) => (grade && /^\d/.test(grade) ? Number(grade) : null); // INC and DRP carry no weight

// Today in Manila as YYYY-MM-DD.
export const manilaDate = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

// Latin honors by weighted average (1.00 is best). The registrar still verifies them.
export const honors = (gwa) => (gwa === null ? null : gwa <= 1.2 ? "Summa Cum Laude" : gwa <= 1.45 ? "Magna Cum Laude" : gwa <= 1.75 ? "Cum Laude" : null);

// Every curriculum subject with the student's latest attempt at it. 9
// shortcut: the university has one program today, so the whole subjects table is the curriculum. Scope it by program when a second one is added.
export async function curriculumStatus(pool, studentId) {
  const { sy, term } = currentTerm();
  const [subjects] = await pool.execute("SELECT id, code, title, lec_units + lab_units AS units, year_level, term FROM subjects ORDER BY year_level, term, code");
  const [attempts] = await pool.execute(
    `SELECT o.subject_id, o.sy, o.term, g.grade FROM enrollments e JOIN offerings o ON o.id = e.offering_id
     LEFT JOIN grades g ON g.enrollment_id = e.id WHERE e.student_id = ? ORDER BY e.id`, [studentId]);
  const latest = new Map(attempts.map((a) => [Number(a.subject_id), a]));
  const list = subjects.map((s) => {
    const attempt = latest.get(Number(s.id));
    const grade = attempt?.grade ?? null;
    const status = !attempt ? "todo"
      : grade === null ? (attempt.sy === sy && attempt.term === term ? "enrolled" : "ungraded")
      : grade === "INC" ? "inc" : grade === "DRP" ? "dropped" : Number(grade) <= 3 ? "passed" : "failed";
    return { code: s.code, title: s.title, units: Number(s.units), year: s.year_level, term: s.term, status, grade };
  });
  const units = (test) => list.filter(test).reduce((n, r) => n + r.units, 0);
  const rated = list.filter((r) => points(r.grade) !== null);
  const ratedUnits = rated.reduce((n, r) => n + r.units, 0);
  const count = (status) => list.filter((r) => r.status === status).length;
  return {
    subjects: list,
    totals: {
      required: units(() => true), earned: units((r) => r.status === "passed"), enrolled: units((r) => r.status === "enrolled"),
      gwa: ratedUnits ? Number((rated.reduce((n, r) => n + points(r.grade) * r.units, 0) / ratedUnits).toFixed(2)) : null,
      failed: count("failed"), inc: count("inc"), dropped: count("dropped"),
    },
  };
}

// Teachers of the student's current classes who have not been evaluated yet.
export async function pendingEvaluations(pool, studentId) {
  const { sy, term } = currentTerm();
  const [[row]] = await pool.execute(
    `SELECT COUNT(DISTINCT o.teacher_id) AS n FROM enrollments e JOIN offerings o ON o.id = e.offering_id
     WHERE e.student_id = ? AND o.sy = ? AND o.term = ? AND o.teacher_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM faculty_evaluations fe WHERE fe.student_id = e.student_id AND fe.staff_id = o.teacher_id AND fe.sy = o.sy AND fe.term = o.term)`,
    [studentId, sy, term]);
  return Number(row.n);
}

// The checklist behind "Application for Graduation". Candidates are fourth-years with nothing outstanding before this year.
export async function graduationReview(pool, student) {
  const curriculum = await curriculumStatus(pool, student.id);
  const early = curriculum.subjects.filter((r) => r.year < 4 && r.status !== "passed").length;
  const outstanding = curriculum.totals.failed + curriculum.totals.inc + curriculum.totals.dropped;
  const pending = await pendingEvaluations(pool, student.id);
  const checks = [
    { label: "Fourth-year standing", met: student.year_level === 4, detail: student.year_level === 4 ? "You are a fourth-year student." : "Only fourth-year students can apply." },
    { label: "Years 1 to 3 completed", met: early === 0, detail: early ? `${early} earlier subject${early > 1 ? "s" : ""} not yet passed.` : "Every earlier subject is passed." },
    { label: "No failed, incomplete or dropped subjects", met: outstanding === 0, detail: outstanding ? `${outstanding} subject${outstanding > 1 ? "s" : ""} need to be resolved with the registrar.` : "Nothing outstanding." },
    { label: "Faculty evaluations submitted", met: pending === 0, detail: pending ? `${pending} faculty evaluation${pending > 1 ? "s" : ""} still due.` : "All submitted for this semester." },
  ];
  const { totals } = curriculum;
  return { checks, eligible: checks.every((c) => c.met), totals, remainingUnits: totals.required - totals.earned, honors: honors(totals.gwa) };
}
