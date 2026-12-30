import "dotenv/config";
import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import fs from "node:fs";
import yaml from "js-yaml";
import { createPool } from "../backend/database.mjs";
import { PROGRAM, curriculum, fixedSlots } from "./curriculum.mjs";

const scrypt = promisify(scryptCallback);
const studentPassword = "Student123";
const staffPassword = "Staff#Test2026";
const applicantPassword = "Applicant123";
const { sy: CURRENT_SY, term: CURRENT_TERM } = yaml.load(fs.readFileSync(new URL("../data/term.yml", import.meta.url), "utf8"));
const startYear = Number(CURRENT_SY.slice(0, 4));

// [username, birthdate, name, current year level]
const students = [
  ["CUT-26-1234", "2004-01-15", "Alex Reyes", 1], ["CUT-26-1235", "2004-03-22", "Jamie Santos", 1],
  ["CUT-26-1236", "2003-07-09", "Taylor Cruz", 2], ["CUT-26-1237", "2004-11-02", "Morgan Garcia", 2],
  ["CUT-26-1238", "2003-05-18", "Casey Mendoza", 3], ["CUT-26-1239", "2004-09-27", "Jordan Flores", 3],
  ["CUT-26-1240", "2003-12-06", "Riley Aquino", 4], ["CUT-26-1241", "2004-06-11", "Avery Bautista", 4],
];
const colleges = yaml.load(fs.readFileSync(new URL("../data/colleges.yml", import.meta.url), "utf8"));
const deanNames = ["Elena Marquez", "Victor Lim", "Noel Castillo", "Irene Soriano", "Raul Fernandez", "Carla Pascual"];
const staff = [
  ["REG-001", "Rosa Villanueva", "registrar", null],
  ...colleges.map((c, i) => [`DEAN-${c.code}`, deanNames[i], "dean", c.code]),
  ["TCH-101", "Marco Dizon", "teacher", "CIT"], ["TCH-102", "Lea Navarro", "teacher", "CIT"], ["TCH-103", "Paolo Ramos", "teacher", "CIT"],
  ["TCH-104", "Grace Tan", "teacher", "CIT"], ["TCH-105", "Ian Salazar", "teacher", "CIT"], ["TCH-106", "Mina Cortez", "teacher", "CIT"],
  ["TCH-201", "Sonia Cabrera", "teacher", "CLA"], ["TCH-202", "Ben Ocampo", "teacher", "CLA"], ["TCH-203", "Dina Robles", "teacher", "CLA"],
  ["TCH-301", "Arthur Bondoc", "teacher", "COS"],
  ["UITC-001", "Dennis Alvarez", "uitc", null],
];

const pool = createPool({ connectionLimit: 2 });
const hash = async (password) => { const salt = randomBytes(16).toString("hex"); return `scrypt$${salt}$${(await scrypt(password, salt, 64)).toString("hex")}`; };
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
let seed = 7; // small deterministic PRNG so every seed run gives the same grades
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const SCALE = ["1.00", "1.25", "1.25", "1.50", "1.50", "1.75", "1.75", "2.00", "2.00", "2.25", "2.50", "2.75", "3.00"];
const pickGrade = () => (rand() < 0.015 ? "5.00" : SCALE[Math.floor(rand() * SCALE.length)]);

try {
  for (const faculty of colleges) {
    await pool.execute(
      `INSERT INTO faculties (code, name) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [faculty.code, faculty.name],
    );
  }

  const subjectId = {};
  for (const [key, rows] of Object.entries(curriculum)) {
    const [year, term] = key.split("-").map(Number);
    for (const [code, title, lec, lab, college] of rows) {
      await pool.execute(
        `INSERT INTO subjects (code, title, lec_units, lab_units, college_code, year_level, term) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE title = VALUES(title), lec_units = VALUES(lec_units), lab_units = VALUES(lab_units), college_code = VALUES(college_code), year_level = VALUES(year_level), term = VALUES(term)`,
        [code, title, lec, lab, college, year, term],
      );
      subjectId[code] = (await pool.execute("SELECT id FROM subjects WHERE code = ?", [code]))[0][0].id;
    }
  }

  const staffRows = {};
  for (const [username, name, role, college] of staff) {
    await pool.execute(
      `INSERT INTO staff (username, password_hash, name, role, college_code, password_change_required) VALUES (?, ?, ?, ?, ?, TRUE)
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), name = VALUES(name), role = VALUES(role), college_code = VALUES(college_code), password_change_required = TRUE`,
      [username, await hash(staffPassword), name, role, college],
    );
    staffRows[username] = (await pool.execute("SELECT id FROM staff WHERE username = ?", [username]))[0][0].id;
  }
  const teachersByCollege = {};
  for (const [username, , role, college] of staff) if (role === "teacher") (teachersByCollege[college] ||= []).push(staffRows[username]);

  // One section per (year, term, sy). Teachers are picked greedily so nobody is double-booked.
  const busy = {}; // `${sy}-${term}-${teacher}` -> [[day, start, end]]
  const offeringIds = {};
  async function ensureSection(year, term, sy) {
    const key = `${year}-${term}-${sy}`;
    if (offeringIds[key]) return offeringIds[key];
    const section = `BSIT-${year}${year === 3 && term === 1 && sy === CURRENT_SY ? "C" : "A"}-M`;
    const dayEnd = {}; let n = 0;
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const ids = [];
    for (const [code, , lec, lab, college] of curriculum[`${year}-${term}`]) {
      let slot = sy === CURRENT_SY && term === CURRENT_TERM ? fixedSlots[`${year}-${term}`]?.[code] : null;
      if (!slot && code.startsWith("NSTP")) slot = ["Sun", "08:00", "11:00"];
      if (!slot) {
        const day = days[n++ % 6];
        const start = dayEnd[day] ?? 7 * 60;
        const end = start + Math.min(4, lec + lab * 3) * 60;
        dayEnd[day] = end + 30;
        slot = [day, hhmm(start), hhmm(end)];
      }
      const [day, start, end] = slot;
      const teacher = (teachersByCollege[college] || []).find((t) =>
        !(busy[`${sy}-${term}-${t}`] || []).some(([d, s, e]) => d === day && mins(start) < e && s < mins(end)));
      if (teacher) (busy[`${sy}-${term}-${teacher}`] ||= []).push([day, mins(start), mins(end)]);
      await pool.execute(
        `INSERT INTO offerings (subject_id, section, sy, term, teacher_id, day, start_time, end_time, room) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE teacher_id = VALUES(teacher_id), day = VALUES(day), start_time = VALUES(start_time), end_time = VALUES(end_time), room = VALUES(room)`,
        [subjectId[code], section, sy, term, teacher ?? null, day, start, end, lab ? `Lab ${200 + n}` : `Room ${100 + n}`],
      );
      ids.push((await pool.execute("SELECT id FROM offerings WHERE subject_id = ? AND section = ? AND sy = ? AND term = ?", [subjectId[code], section, sy, term]))[0][0].id);
    }
    return (offeringIds[key] = ids);
  }

  for (const [username, birthdate, name, level] of students) {
    await pool.execute(
      `INSERT INTO students (username, password_hash, birthdate, name, student_id, program, year_level, college_code) VALUES (?, ?, ?, ?, ?, ?, ?, 'CIT')
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), birthdate = VALUES(birthdate), name = VALUES(name), program = VALUES(program), year_level = VALUES(year_level), college_code = VALUES(college_code), disabled_at = NULL`,
      [username, await hash(studentPassword), birthdate, name, username, PROGRAM, level],
    );
    const sid = (await pool.execute("SELECT id FROM students WHERE username = ?", [username]))[0][0].id;
    // Every term before the current one is finished and graded; the current term is enrolled, not yet graded.
    for (let year = 1; year <= level; year++) {
      for (const term of [1, 2]) {
        const current = year === level;
        if (current && term > CURRENT_TERM) break;
        const sy = `${startYear - (level - year)}-${startYear + 1 - (level - year)}`;
        for (const oid of await ensureSection(year, term, sy)) {
          await pool.execute("INSERT IGNORE INTO enrollments (student_id, offering_id) VALUES (?, ?)", [sid, oid]);
          if (!current) {
            const eid = (await pool.execute("SELECT id FROM enrollments WHERE student_id = ? AND offering_id = ?", [sid, oid]))[0][0].id;
            await pool.execute("INSERT IGNORE INTO grades (enrollment_id, grade) VALUES (?, ?)", [eid, pickGrade()]);
          }
        }
      }
    }
  }
  await pool.execute(
    `INSERT INTO applicants (username, password_hash, email, first_name, middle_name, last_name, birthdate)
     VALUES (?, ?, ?, 'Alexandra', 'P.', 'Reyes', '2007-08-19')
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), first_name = VALUES(first_name), middle_name = VALUES(middle_name), last_name = VALUES(last_name), birthdate = VALUES(birthdate)`,
    ["AP-2026-0148", await hash(applicantPassword), "alexandra.reyes@example.test"],
  );
  const applicantId = (await pool.execute("SELECT id FROM applicants WHERE username = 'AP-2026-0148'"))[0][0].id;
  await pool.execute(
    `INSERT INTO applications
      (applicant_id, reference_number, application_type, preferred_program, campus, academic_year, status, submitted_at)
     VALUES (?, 'CU-APP-2026-0148', 'freshman', 'BS Information Technology', 'Manila Campus', '2026-2027', 'requirements_review', UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE preferred_program = VALUES(preferred_program), status = VALUES(status), submitted_at = VALUES(submitted_at)`,
    [applicantId],
  );
  const applicationId = (await pool.execute("SELECT id FROM applications WHERE applicant_id = ?", [applicantId]))[0][0].id;
  await pool.execute(
    `INSERT INTO entrance_exams
      (application_id, exam_date, venue, status, overall_score, general_ability_score, mathematics_score, science_score, english_score, passing_score, recorded_at)
     VALUES (?, '2026-12-05', 'Coding University Testing Center', 'completed', 88.50, 91.00, 87.00, 86.00, 90.00, 75.00, UTC_TIMESTAMP())
     ON DUPLICATE KEY UPDATE exam_date = VALUES(exam_date), venue = VALUES(venue), status = VALUES(status), overall_score = VALUES(overall_score), general_ability_score = VALUES(general_ability_score), mathematics_score = VALUES(mathematics_score), science_score = VALUES(science_score), english_score = VALUES(english_score), passing_score = VALUES(passing_score), recorded_at = VALUES(recorded_at)`,
    [applicationId],
  );
  for (const [requirementType, label, status] of [
    ["photo", "Recent 2x2 photo", "verified"],
    ["birth_certificate", "Birth certificate", "verified"],
    ["report_card", "Senior high school report card", "under_review"],
    ["good_moral", "Good moral certificate", "missing"],
  ]) {
    await pool.execute(
      `INSERT INTO applicant_requirements (application_id, requirement_type, label, status)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE label = VALUES(label), status = VALUES(status)`,
      [applicationId, requirementType, label, status],
    );
  }
  // A tiny valid PDF so reviewers have something to open for documents that are "under review".
  const samplePdf = Buffer.from("%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
  const reviewFile = async (applicationId, type) => {
    const rid = (await pool.execute("SELECT id FROM applicant_requirements WHERE application_id = ? AND requirement_type = ?", [applicationId, type]))[0][0].id;
    await pool.execute("UPDATE applicant_requirements SET file_name = 'sample-document.pdf', mime_type = 'application/pdf', file_size_bytes = ? WHERE id = ?", [samplePdf.length, rid]);
    await pool.execute("INSERT INTO applicant_requirement_files (requirement_id, file_data) VALUES (?, ?) ON DUPLICATE KEY UPDATE file_data = VALUES(file_data)", [rid, samplePdf]);
  };
  for (const type of ["photo", "birth_certificate", "report_card"]) await reviewFile(applicationId, type);
  await pool.execute("UPDATE applications SET details = ? WHERE id = ?", [JSON.stringify({ mobile: "0917 555 0148", address: "12 Mabini St, Manila", school: "Manila Science High School", strand: "STEM", average: "93" }), applicationId]);

  // More applicants so the admissions desk has work in every state. [username, first, last, email, birthdate, status, exam, requirement statuses]
  const extraApplicants = [
    ["AP-2026-0149", "Miguel", "Santos", "miguel.santos@example.test", "2008-02-11", "exam_scheduled", { status: "scheduled", date: "2026-12-28" }, ["under_review", "missing", "missing", "missing"]],
    ["AP-2026-0150", "Bianca", "Lim", "bianca.lim@example.test", "2007-10-03", "exam_failed", { status: "completed", scores: [70, 66, 68, 72] }, ["verified", "verified", "under_review", "missing"]],
    ["AP-2026-0151", "Joaquin", "Dela Cruz", "joaquin.delacruz@example.test", "2007-05-30", "qualified", { status: "completed", scores: [84, 80, 82, 86] }, ["verified", "verified", "verified", "verified"]],
    ["AP-2026-0152", "Patricia", "Gonzales", "patricia.gonzales@example.test", "2007-12-14", "requirements_review", { status: "completed", scores: [90, 92, 88, 91] }, ["verified", "under_review", "under_review", "missing"]],
  ];
  const types = [["photo", "Recent 2x2 photo"], ["birth_certificate", "Birth certificate"], ["report_card", "Senior high school report card"], ["good_moral", "Good moral certificate"]];
  for (const [username, first, last, email, birth, status, exam, reqs] of extraApplicants) {
    await pool.execute(
      `INSERT INTO applicants (username, password_hash, email, first_name, last_name, birthdate) VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), first_name = VALUES(first_name), last_name = VALUES(last_name), birthdate = VALUES(birthdate)`,
      [username, await hash(applicantPassword), email, first, last, birth]);
    const aid = (await pool.execute("SELECT id FROM applicants WHERE username = ?", [username]))[0][0].id;
    const ref = `CU-APP-2026-${username.slice(-4)}`;
    await pool.execute(
      `INSERT INTO applications (applicant_id, reference_number, application_type, preferred_program, campus, academic_year, status, submitted_at)
       VALUES (?, ?, 'freshman', 'BS Information Technology', 'Manila Campus', '2026-2027', ?, UTC_TIMESTAMP())
       ON DUPLICATE KEY UPDATE status = VALUES(status)`, [aid, ref, status]);
    const appId = (await pool.execute("SELECT id FROM applications WHERE applicant_id = ?", [aid]))[0][0].id;
    const [g, m, sc, en] = exam.scores || [null, null, null, null];
    await pool.execute(
      `INSERT INTO entrance_exams (application_id, exam_date, venue, status, overall_score, general_ability_score, mathematics_score, science_score, english_score)
       VALUES (?, ?, 'Coding University Testing Center', ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE exam_date = VALUES(exam_date), status = VALUES(status), overall_score = VALUES(overall_score), general_ability_score = VALUES(general_ability_score), mathematics_score = VALUES(mathematics_score), science_score = VALUES(science_score), english_score = VALUES(english_score)`,
      [appId, exam.date || "2026-12-05", exam.status, exam.scores ? (g + m + sc + en) / 4 : null, g, m, sc, en]);
    for (const [i, [type, label]] of types.entries()) {
      await pool.execute(
        `INSERT INTO applicant_requirements (application_id, requirement_type, label, status) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status = VALUES(status)`, [appId, type, label, reqs[i]]);
      if (reqs[i] !== "missing") await reviewFile(appId, type);
    }
    await pool.execute("INSERT IGNORE INTO admission_messages (application_id, subject, body) VALUES (?, 'Application received', 'Your application has been received.')", [appId]);
  }
  await pool.execute(
    `INSERT INTO admission_messages (application_id, subject, body, sender, is_read)
     SELECT ap.id, 'Question about the good moral certificate', 'Can the certificate come from my junior high school? I transferred schools in Grade 11.', 'applicant', FALSE
     FROM applications ap JOIN applicants a ON a.id = ap.applicant_id
     WHERE a.username = 'AP-2026-0149' AND NOT EXISTS (SELECT 1 FROM admission_messages m WHERE m.application_id = ap.id AND m.sender = 'applicant')`);

  await pool.execute(
    `INSERT IGNORE INTO admission_messages (application_id, subject, body)
     VALUES (?, 'Your entrance examination result', 'You have passed the entrance examination. Please upload the remaining requirements and monitor your portal for enrollment instructions.')`,
    [applicationId],
  );
  // ---- demo data for grade sheets, evaluations, attendance, graduation, requests and tickets ----
  const idOf = async (sql, args = []) => (await pool.execute(sql, args))[0][0]?.id;
  await pool.execute(
    `INSERT IGNORE INTO grade_sheets (offering_id, status, reviewed_at, note) SELECT id, 'final', UTC_TIMESTAMP(), NULL FROM offerings WHERE NOT (sy = ? AND term = ?)`, [CURRENT_SY, CURRENT_TERM]);

  // One finished current-term class waiting for the dean, so the review queue is not empty.
  const queued = curriculum[`4-${CURRENT_TERM}`].find((row) => row[4] === "CIT");
  const queuedOffering = await idOf("SELECT o.id FROM offerings o JOIN subjects s ON s.id = o.subject_id WHERE s.code = ? AND o.sy = ? AND o.term = ? AND o.teacher_id IS NOT NULL", [queued[0], CURRENT_SY, CURRENT_TERM]);
  if (queuedOffering) {
    const [roster] = await pool.execute("SELECT e.id FROM enrollments e WHERE e.offering_id = ?", [queuedOffering]);
    for (const { id } of roster) await pool.execute("INSERT IGNORE INTO grades (enrollment_id, grade) VALUES (?, ?)", [id, pickGrade()]);
    await pool.execute("INSERT IGNORE INTO grade_sheets (offering_id, status, submitted_at) VALUES (?, 'submitted', UTC_TIMESTAMP())", [queuedOffering]);
  }

  // Third- and fourth-years have evaluated their teachers (so their grades are visible and fourth-years can apply to graduate).
  const comments = ["Explains hard topics clearly.", "Very approachable during consultations.", "Great pacing, labs were useful.", null];
  for (const [username, , , level] of students.filter((row) => row[3] >= 3)) {
    const sid = await idOf("SELECT id FROM students WHERE username = ?", [username]);
    const [teachers] = await pool.execute(
      "SELECT DISTINCT o.teacher_id FROM enrollments e JOIN offerings o ON o.id = e.offering_id WHERE e.student_id = ? AND o.sy = ? AND o.term = ? AND o.teacher_id IS NOT NULL", [sid, CURRENT_SY, CURRENT_TERM]);
    for (const { teacher_id } of teachers) {
      const r = () => 3 + Math.floor(rand() * 3);
      await pool.execute(
        `INSERT IGNORE INTO faculty_evaluations (student_id, staff_id, sy, term, teaching_effectiveness, subject_mastery, communication, classroom_management, student_support, overall_rating, comments)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [sid, teacher_id, CURRENT_SY, CURRENT_TERM, r(), r(), r(), r(), r(), r(), comments[Math.floor(rand() * comments.length)]]);
    }
  }

  // Attendance: the last three meetings of every current-term section.
  const weekday = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 0 };
  const manilaToday = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }) + "T00:00:00Z");
  const [meetings] = await pool.execute("SELECT e.id AS enrollment_id, o.day FROM enrollments e JOIN offerings o ON o.id = e.offering_id WHERE o.sy = ? AND o.term = ?", [CURRENT_SY, CURRENT_TERM]);
  for (const { enrollment_id, day } of meetings) {
    const back = (manilaToday.getUTCDay() - weekday[day] + 7) % 7 || 7;
    for (let k = 0; k < 3; k++) {
      const date = new Date(manilaToday.getTime() - (back + 7 * k) * 86400000).toISOString().slice(0, 10);
      const roll = rand();
      await pool.execute("INSERT IGNORE INTO attendance (enrollment_id, session_date, status) VALUES (?, ?, ?)", [enrollment_id, date, roll < 0.8 ? "present" : roll < 0.89 ? "late" : roll < 0.96 ? "absent" : "excused"]);
    }
  }

  // Graduation applications: one waiting for the dean, one endorsed and waiting for the registrar.
  const deanCit = staffRows["DEAN-CIT"];
  await pool.execute("INSERT IGNORE INTO graduation_applications (student_id, sy, status) SELECT id, ?, 'submitted' FROM students WHERE username = 'CUT-26-1240'", [CURRENT_SY]);
  await pool.execute("INSERT IGNORE INTO graduation_applications (student_id, sy, status, dean_id, dean_note) SELECT id, ?, 'endorsed', ?, 'Cleared all major subjects.' FROM students WHERE username = 'CUT-26-1241'", [CURRENT_SY, deanCit]);

  const [[{ n: requestCount }]] = await pool.execute("SELECT COUNT(*) AS n FROM document_requests");
  if (!requestCount) {
    for (const [username, type, copies, purpose, status] of [
      ["CUT-26-1236", "certificate_of_enrollment", 2, "Scholarship application", "pending"],
      ["CUT-26-1238", "certificate_of_grades", 1, "Internship requirement", "processing"],
      ["CUT-26-1240", "good_moral", 1, "Job application", "ready"],
    ]) await pool.execute("INSERT INTO document_requests (student_id, doc_type, copies, purpose, status) SELECT id, ?, ?, ?, ? FROM students WHERE username = ?", [type, copies, purpose, status, username]);
  }
  const [[{ n: ticketCount }]] = await pool.execute("SELECT COUNT(*) AS n FROM support_tickets");
  if (!ticketCount) {
    await pool.execute("INSERT INTO support_tickets (requester_type, requester_id, requester_name, requester_username, category, subject, body, priority) SELECT 'student', id, name, username, 'portal_error', 'Schedule page will not load', 'The weekly timetable stays blank on my phone after I sign in.', 'normal' FROM students WHERE username = 'CUT-26-1235'");
    await pool.execute("INSERT INTO support_tickets (requester_type, requester_id, requester_name, requester_username, category, subject, body, priority, status, assigned_to) SELECT 'staff', id, name, username, 'email', 'Cannot receive the university email', 'Messages sent to my campus address bounce back since Monday.', 'high', 'in_progress', ? FROM staff WHERE username = 'TCH-101'", [staffRows["UITC-001"]]);
  }
  await pool.execute("INSERT INTO audit_log (actor, action, detail) SELECT 'system', 'database_seeded', 'Demo data refreshed' WHERE NOT EXISTS (SELECT 1 FROM audit_log)");

  console.log(`Seeded ${students.length} students (password ${studentPassword}), ${staff.length} staff accounts (password ${staffPassword}), and applicants AP-2026-0148 to AP-2026-0152 (password ${applicantPassword}).`);
} finally {
  await pool.end();
}
