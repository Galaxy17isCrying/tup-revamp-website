import express from "express";
import { currentTerm } from "./services/content-service.mjs";
import { requireStudent } from "./middleware/require-student.mjs";
import { studentMessagesRouter } from "./student-messages.mjs";
import { studentProfileRouter } from "./student-profile.mjs";
import { studentServicesRouter } from "./student-services.mjs";
import { libraryStudentRouter } from "./library/routes.mjs";

const DAY_ORDER = "'Mon','Tue','Wed','Thu','Fri','Sat','Sun'";
const termLabel = (n) => `${n === 1 ? "1st" : "2nd"} Semester`;

export function studentRouter(pool, libraryPool = null) {
  const router = express.Router();
  const auth = requireStudent(pool);
  router.use("/messages", auth, studentMessagesRouter(pool));
  router.use("/profile", auth, studentProfileRouter(pool));
  router.use("/library", libraryStudentRouter(pool, libraryPool));

  router.get("/", auth, async (request, response) => {
    try {
      const { sy, term } = currentTerm();
      const [rows] = await pool.execute(
        `SELECT s.code, s.title, s.lec_units, s.lab_units, o.section, o.day, o.start_time, o.end_time, o.room, t.name AS faculty
         FROM enrollments e
         JOIN offerings o ON o.id = e.offering_id
         JOIN subjects s ON s.id = o.subject_id
         LEFT JOIN staff t ON t.id = o.teacher_id
         WHERE e.student_id = ? AND o.sy = ? AND o.term = ?
         ORDER BY FIELD(o.day, ${DAY_ORDER}), o.start_time`,
        [request.student.id, sy, term],
      );
      const subjects = rows.map((r) => ({
        code: r.code, title: r.title, lec: r.lec_units, lab: r.lab_units, units: r.lec_units + r.lab_units,
        kind: r.lec_units === 0 && r.lab_units > 0 ? "Laboratory" : "Lecture",
        faculty: r.faculty || "TBA", room: r.room || "TBA", section: r.section, day: r.day,
        start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5),
      }));
      response.json({
        name: request.student.name, id: request.student.student_id, program: request.student.program, yearLevel: request.student.year_level,
        term: termLabel(term), sy, section: subjects[0]?.section || "—", subjects,
      });
    } catch (error) {
      console.error("Student record lookup failed:", error);
      response.status(500).json({ error: "Unable to load the student record." });
    }
  });

  router.get("/grades", auth, async (request, response) => {
    try {
      const { sy, term } = currentTerm();
      const [pendingRows] = await pool.execute(
        `SELECT DISTINCT t.id AS staff_id, t.name AS faculty
           FROM enrollments e
           JOIN offerings o ON o.id = e.offering_id
           JOIN staff t ON t.id = o.teacher_id
          WHERE e.student_id = ?
            AND o.sy = ? AND o.term = ?
            AND NOT EXISTS (
              SELECT 1 FROM faculty_evaluations fe
              WHERE fe.student_id = e.student_id
                AND fe.staff_id = t.id
                AND fe.sy = o.sy
                AND fe.term = o.term
            )`,
        [request.student.id, sy, term],
      );
      if (pendingRows.length) {
        return response.json({
          gradesLocked: true,
          pendingEvaluations: pendingRows.map((r) => ({ staffId: r.staff_id, faculty: r.faculty })),
          records: [],
        });
      }

      const [rows] = await pool.execute(
        `SELECT s.code, s.title, s.lec_units + s.lab_units AS units, s.year_level, s.term, o.sy, g.grade
         FROM enrollments e
         JOIN offerings o ON o.id = e.offering_id
         JOIN subjects s ON s.id = o.subject_id
         LEFT JOIN grades g ON g.enrollment_id = e.id
         WHERE e.student_id = ?
         ORDER BY s.year_level, s.term, s.code`,
        [request.student.id],
      );
      response.json({
        gradesLocked: false,
        pendingEvaluations: [],
        records: rows.map((r) => ({
          code: r.code, title: r.title, units: Number(r.units), year: r.year_level,
          term: r.term, sy: r.sy, grade: r.grade,
        })),
      });
    } catch (error) {
      console.error("Grades lookup failed:", error);
      response.status(500).json({ error: "Unable to load your grades." });
    }
  });

  router.get("/evaluations", auth, async (request, response) => {
        try {
          const { sy, term } = currentTerm();
          const [rows] = await pool.execute(
            `SELECT t.id AS staff_id, t.name AS faculty, s.code, s.title, o.section,
                    fe.id AS evaluation_id
               FROM enrollments e
               JOIN offerings o ON o.id = e.offering_id
               JOIN subjects s ON s.id = o.subject_id
               JOIN staff t ON t.id = o.teacher_id
               LEFT JOIN faculty_evaluations fe
                 ON fe.student_id = e.student_id
                AND fe.staff_id = t.id
                AND fe.sy = o.sy
                AND fe.term = o.term
              WHERE e.student_id = ? AND o.sy = ? AND o.term = ?
              ORDER BY t.name, s.code`,
            [request.student.id, sy, term],
          );
          const faculties = new Map();
          for (const row of rows) {
            if (!faculties.has(row.staff_id)) {
              faculties.set(row.staff_id, {
                staffId: row.staff_id,
                faculty: row.faculty,
                submitted: Boolean(row.evaluation_id),
                subjects: [],
              });
            }
            faculties.get(row.staff_id).subjects.push({ code: row.code, title: row.title, section: row.section });
          }
          response.json({ sy, term, faculties: [...faculties.values()] });
        } catch (error) {
          console.error("Faculty evaluations lookup failed:", error);
          response.status(500).json({ error: "Unable to load faculty evaluations." });
        }
  });

  router.post("/evaluations/:staffId", auth, async (request, response) => {
        try {
          const staffId = Number(request.params.staffId);
          const ratings = [
            "teachingEffectiveness",
            "subjectMastery",
            "communication",
            "classroomManagement",
            "studentSupport",
            "overallRating",
          ];
          const values = Object.fromEntries(ratings.map((key) => [key, Number(request.body?.[key])]));
          if (!Number.isSafeInteger(staffId) || staffId < 1 || ratings.some((key) => !Number.isInteger(values[key]) || values[key] < 1 || values[key] > 5)) {
            return response.status(400).json({ error: "Provide ratings from 1 to 5 for every item." });
          }
          const { sy, term } = currentTerm();
          const [eligible] = await pool.execute(
            `SELECT 1
               FROM enrollments e
               JOIN offerings o ON o.id = e.offering_id
              WHERE e.student_id = ? AND o.sy = ? AND o.term = ? AND o.teacher_id = ?
              LIMIT 1`,
            [request.student.id, sy, term, staffId],
          );
          if (!eligible.length) return response.status(404).json({ error: "This faculty member is not assigned to your current classes." });
          await pool.execute(
            `INSERT INTO faculty_evaluations
              (student_id, staff_id, sy, term, teaching_effectiveness, subject_mastery, communication,
               classroom_management, student_support, overall_rating, comments)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               teaching_effectiveness = VALUES(teaching_effectiveness),
               subject_mastery = VALUES(subject_mastery),
               communication = VALUES(communication),
               classroom_management = VALUES(classroom_management),
               student_support = VALUES(student_support),
               overall_rating = VALUES(overall_rating),
               comments = VALUES(comments)`,
            [
              request.student.id, staffId, sy, term,
              values.teachingEffectiveness, values.subjectMastery, values.communication,
              values.classroomManagement, values.studentSupport, values.overallRating,
              typeof request.body?.comments === "string" ? request.body.comments.trim().slice(0, 2000) : null,
            ],
          );
          response.json({ submitted: true });
        } catch (error) {
          console.error("Faculty evaluation submission failed:", error);
          response.status(500).json({ error: "Unable to submit the faculty evaluation." });
        }
  });

  router.use("/", auth, studentServicesRouter(pool));

  return router;
}
