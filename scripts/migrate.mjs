import "dotenv/config";
import { createPool } from "../backend/database.mjs";

const pool = createPool({ connectionLimit: 2 });
const schema = [
  `CREATE TABLE IF NOT EXISTS students (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    username VARCHAR(32) NOT NULL,
    password_hash VARCHAR(180) NOT NULL,
    birthdate DATE NOT NULL,
    name VARCHAR(120) NOT NULL,
    student_id VARCHAR(32) NOT NULL,
    program VARCHAR(120) NOT NULL DEFAULT 'Bachelor of Science in Information Technology',
    year_level TINYINT UNSIGNED NOT NULL DEFAULT 1,
    college_code VARCHAR(8) NULL,
    disabled_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY students_username_unique (username),
    UNIQUE KEY students_student_id_unique (student_id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS student_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id BIGINT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY student_sessions_token_unique (token_hash),
    KEY student_sessions_expiry_index (expires_at),
    CONSTRAINT student_sessions_student_fk
      FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS applicants (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    username VARCHAR(32) NOT NULL,
    password_hash VARCHAR(180) NOT NULL,
    email VARCHAR(160) NOT NULL,
    first_name VARCHAR(80) NOT NULL,
    middle_name VARCHAR(80) NULL,
    last_name VARCHAR(80) NOT NULL,
    birthdate DATE NULL,
    converted_student_id BIGINT UNSIGNED NULL,
    disabled_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY applicants_username_unique (username),
    UNIQUE KEY applicants_email_unique (email),
    KEY applicants_converted_student_index (converted_student_id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS applicant_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    applicant_id BIGINT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY applicant_sessions_token_unique (token_hash),
    KEY applicant_sessions_expiry_index (expires_at),
    CONSTRAINT applicant_sessions_applicant_fk FOREIGN KEY (applicant_id) REFERENCES applicants (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS applications (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    applicant_id BIGINT UNSIGNED NOT NULL,
    reference_number VARCHAR(32) NOT NULL,
    application_type ENUM('freshman','transfer','graduate') NOT NULL DEFAULT 'freshman',
    preferred_program VARCHAR(160) NOT NULL,
    campus VARCHAR(80) NOT NULL DEFAULT 'Manila Campus',
    academic_year VARCHAR(9) NOT NULL,
    status ENUM('draft','submitted','exam_scheduled','exam_passed','exam_failed','requirements_review','qualified','enrolled','cancelled') NOT NULL DEFAULT 'submitted',
    details JSON NULL,
    submitted_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY applications_reference_unique (reference_number),
    UNIQUE KEY applications_applicant_unique (applicant_id),
    CONSTRAINT applications_applicant_fk FOREIGN KEY (applicant_id) REFERENCES applicants (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS entrance_exams (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id BIGINT UNSIGNED NOT NULL,
    exam_date DATE NULL,
    venue VARCHAR(160) NULL,
    status ENUM('scheduled','completed','cancelled','no_show') NOT NULL DEFAULT 'scheduled',
    overall_score DECIMAL(5,2) NULL,
    general_ability_score DECIMAL(5,2) NULL,
    mathematics_score DECIMAL(5,2) NULL,
    science_score DECIMAL(5,2) NULL,
    english_score DECIMAL(5,2) NULL,
    passing_score DECIMAL(5,2) NOT NULL DEFAULT 75.00,
    recorded_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY entrance_exams_application_unique (application_id),
    CONSTRAINT entrance_exams_application_fk FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS applicant_requirements (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id BIGINT UNSIGNED NOT NULL,
    requirement_type ENUM('photo','birth_certificate','report_card','good_moral','entrance_exam_result','other') NOT NULL,
    label VARCHAR(160) NOT NULL,
    status ENUM('missing','uploaded','under_review','verified','rejected') NOT NULL DEFAULT 'missing',
    file_name VARCHAR(255) NULL,
    mime_type VARCHAR(100) NULL,
    file_size_bytes INT UNSIGNED NULL,
    review_note VARCHAR(255) NULL,
    reviewed_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY applicant_requirements_unique (application_id, requirement_type),
    KEY applicant_requirements_status_index (status),
    CONSTRAINT applicant_requirements_application_fk FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS applicant_requirement_files (
    requirement_id BIGINT UNSIGNED NOT NULL,
    file_data MEDIUMBLOB NOT NULL,
    PRIMARY KEY (requirement_id),
    CONSTRAINT applicant_requirement_files_fk FOREIGN KEY (requirement_id) REFERENCES applicant_requirements (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS admission_messages (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id BIGINT UNSIGNED NOT NULL,
    subject VARCHAR(160) NOT NULL,
    sender ENUM('admissions','applicant') NOT NULL DEFAULT 'admissions',
    body TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY admission_messages_application_index (application_id, sent_at),
    CONSTRAINT admission_messages_application_fk FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS faculties (
    code VARCHAR(8) NOT NULL,
    name VARCHAR(120) NOT NULL,
    PRIMARY KEY (code),
    UNIQUE KEY faculties_name_unique (name)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS staff (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    username VARCHAR(32) NOT NULL,
    password_hash VARCHAR(180) NOT NULL,
    name VARCHAR(120) NOT NULL,
    role ENUM('registrar','dean','teacher','uitc') NOT NULL,
    college_code VARCHAR(8) NULL,
    dean_college_code VARCHAR(8)
      GENERATED ALWAYS AS (CASE WHEN role = 'dean' THEN college_code ELSE NULL END) STORED,
    disabled_at DATETIME NULL,
    mfa_secret_encrypted VARCHAR(255) NULL,
    mfa_enabled_at DATETIME NULL,
    mfa_last_used_step BIGINT UNSIGNED NULL,
    password_change_required BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY staff_username_unique (username),
    UNIQUE KEY staff_dean_college_unique (dean_college_code),
    KEY staff_role_college_index (role, college_code),
    CONSTRAINT staff_role_college_check CHECK (
      (role IN ('registrar', 'uitc') AND college_code IS NULL)
      OR (role IN ('dean', 'teacher') AND college_code IS NOT NULL)
    ),
    CONSTRAINT staff_faculty_fk FOREIGN KEY (college_code) REFERENCES faculties (code)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS staff_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    staff_id BIGINT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY staff_sessions_token_unique (token_hash),
    CONSTRAINT staff_sessions_staff_fk
      FOREIGN KEY (staff_id) REFERENCES staff (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS staff_mfa_challenges (
    token_hash CHAR(64) NOT NULL,
    staff_id BIGINT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (token_hash),
    KEY staff_mfa_challenges_expiry_index (expires_at),
    CONSTRAINT staff_mfa_challenges_staff_fk
      FOREIGN KEY (staff_id) REFERENCES staff (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS staff_mfa_recovery_codes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    staff_id BIGINT UNSIGNED NOT NULL,
    code_hash CHAR(64) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY staff_mfa_recovery_code_unique (staff_id, code_hash),
    CONSTRAINT staff_mfa_recovery_codes_staff_fk
      FOREIGN KEY (staff_id) REFERENCES staff (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS request_rate_limits (
    rate_key VARCHAR(191) NOT NULL,
    hits INT UNSIGNED NOT NULL,
    reset_at_ms BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (rate_key),
    KEY request_rate_limits_expiry_index (reset_at_ms)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS message_threads (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id BIGINT UNSIGNED NOT NULL,
    staff_id BIGINT UNSIGNED NOT NULL,
    subject VARCHAR(160) NOT NULL,
    student_trashed_at DATETIME NULL,
    staff_trashed_at DATETIME NULL,
    student_deleted_at DATETIME NULL,
    staff_deleted_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY message_threads_student_index (student_id, updated_at),
    KEY message_threads_staff_index (staff_id, updated_at),
    CONSTRAINT message_threads_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT message_threads_staff_fk FOREIGN KEY (staff_id) REFERENCES staff (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS messages (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    thread_id BIGINT UNSIGNED NOT NULL,
    sender_type ENUM('student','staff') NOT NULL,
    student_sender_id BIGINT UNSIGNED NULL,
    staff_sender_id BIGINT UNSIGNED NULL,
    body TEXT NOT NULL,
    sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at DATETIME NULL,
    PRIMARY KEY (id),
    KEY messages_thread_index (thread_id, sent_at),
    CONSTRAINT messages_thread_fk FOREIGN KEY (thread_id) REFERENCES message_threads (id) ON DELETE CASCADE,
    CONSTRAINT messages_student_sender_fk FOREIGN KEY (student_sender_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT messages_staff_sender_fk FOREIGN KEY (staff_sender_id) REFERENCES staff (id) ON DELETE CASCADE,
    CONSTRAINT messages_sender_check CHECK (
      (sender_type = 'student' AND student_sender_id IS NOT NULL AND staff_sender_id IS NULL)
      OR (sender_type = 'staff' AND staff_sender_id IS NOT NULL AND student_sender_id IS NULL)
    )
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS student_message_drafts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id BIGINT UNSIGNED NOT NULL,
    recipient_staff_id BIGINT UNSIGNED NULL,
    subject VARCHAR(160) NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY student_message_drafts_owner_index (student_id, updated_at),
    CONSTRAINT student_message_drafts_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT student_message_drafts_staff_fk FOREIGN KEY (recipient_staff_id) REFERENCES staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS student_profiles (
    student_id BIGINT UNSIGNED NOT NULL,
    personal_information JSON NOT NULL,
    family_background JSON NOT NULL,
    educational_attainment JSON NOT NULL,
    employment_background JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id),
    CONSTRAINT student_profiles_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS student_profile_photos (
    student_id BIGINT UNSIGNED NOT NULL,
    mime_type ENUM('image/jpeg','image/png','image/webp') NOT NULL,
    image_data MEDIUMBLOB NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id),
    CONSTRAINT student_profile_photos_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS subjects (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(16) NOT NULL,
    title VARCHAR(160) NOT NULL,
    lec_units TINYINT UNSIGNED NOT NULL,
    lab_units TINYINT UNSIGNED NOT NULL,
    college_code VARCHAR(8) NOT NULL,
    year_level TINYINT UNSIGNED NOT NULL,
    term TINYINT UNSIGNED NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY subjects_code_unique (code),
    CONSTRAINT subjects_faculty_fk FOREIGN KEY (college_code) REFERENCES faculties (code)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS offerings (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    subject_id BIGINT UNSIGNED NOT NULL,
    section VARCHAR(16) NOT NULL,
    sy CHAR(9) NOT NULL,
    term TINYINT UNSIGNED NOT NULL,
    teacher_id BIGINT UNSIGNED NULL,
    day ENUM('Mon','Tue','Wed','Thu','Fri','Sat','Sun') NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    room VARCHAR(24) NOT NULL DEFAULT 'TBA',
    capacity SMALLINT UNSIGNED NOT NULL DEFAULT 40,
    PRIMARY KEY (id),
    UNIQUE KEY offerings_section_unique (subject_id, section, sy, term),
    KEY offerings_term_index (sy, term),
    CONSTRAINT offerings_subject_fk FOREIGN KEY (subject_id) REFERENCES subjects (id),
    CONSTRAINT offerings_teacher_fk FOREIGN KEY (teacher_id) REFERENCES staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS enrollments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id BIGINT UNSIGNED NOT NULL,
    offering_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY enrollments_unique (student_id, offering_id),
    CONSTRAINT enrollments_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT enrollments_offering_fk FOREIGN KEY (offering_id) REFERENCES offerings (id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS grades (
    enrollment_id BIGINT UNSIGNED NOT NULL,
    grade VARCHAR(4) NOT NULL,
    graded_by BIGINT UNSIGNED NULL,
    graded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (enrollment_id),
    CONSTRAINT grades_enrollment_fk FOREIGN KEY (enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE,
    CONSTRAINT grades_staff_fk FOREIGN KEY (graded_by) REFERENCES staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS faculty_evaluations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id BIGINT UNSIGNED NOT NULL,
    staff_id BIGINT UNSIGNED NOT NULL,
    sy CHAR(9) NOT NULL,
    term TINYINT UNSIGNED NOT NULL,
    teaching_effectiveness TINYINT UNSIGNED NOT NULL,
    subject_mastery TINYINT UNSIGNED NOT NULL,
    communication TINYINT UNSIGNED NOT NULL,
    classroom_management TINYINT UNSIGNED NOT NULL,
    student_support TINYINT UNSIGNED NOT NULL,
    overall_rating TINYINT UNSIGNED NOT NULL,
    comments TEXT NULL,
    submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY faculty_evaluations_unique (student_id, staff_id, sy, term),
    KEY faculty_evaluations_staff_index (staff_id, sy, term),
    CONSTRAINT faculty_evaluations_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT faculty_evaluations_staff_fk FOREIGN KEY (staff_id) REFERENCES staff (id) ON DELETE CASCADE,
    CONSTRAINT faculty_evaluation_rating_check CHECK (
      teaching_effectiveness BETWEEN 1 AND 5
      AND subject_mastery BETWEEN 1 AND 5
      AND communication BETWEEN 1 AND 5
      AND classroom_management BETWEEN 1 AND 5
      AND student_support BETWEEN 1 AND 5
      AND overall_rating BETWEEN 1 AND 5
    )
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS grade_sheets (
    offering_id BIGINT UNSIGNED NOT NULL,
    status ENUM('open','submitted','approved','returned','final') NOT NULL DEFAULT 'open',
    submitted_at DATETIME NULL,
    reviewed_by BIGINT UNSIGNED NULL,
    reviewed_at DATETIME NULL,
    note VARCHAR(255) NULL,
    PRIMARY KEY (offering_id),
    CONSTRAINT grade_sheets_offering_fk FOREIGN KEY (offering_id) REFERENCES offerings (id) ON DELETE CASCADE,
    CONSTRAINT grade_sheets_staff_fk FOREIGN KEY (reviewed_by) REFERENCES staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS attendance (
    enrollment_id BIGINT UNSIGNED NOT NULL,
    session_date DATE NOT NULL,
    status ENUM('present','late','absent','excused') NOT NULL,
    PRIMARY KEY (enrollment_id, session_date),
    CONSTRAINT attendance_enrollment_fk FOREIGN KEY (enrollment_id) REFERENCES enrollments (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS document_requests (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id BIGINT UNSIGNED NOT NULL,
    doc_type ENUM('certificate_of_enrollment','certificate_of_grades','transcript_of_records','good_moral','diploma_copy') NOT NULL,
    copies TINYINT UNSIGNED NOT NULL DEFAULT 1,
    purpose VARCHAR(160) NOT NULL,
    status ENUM('pending','processing','ready','released','rejected') NOT NULL DEFAULT 'pending',
    note VARCHAR(255) NULL,
    handled_by BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY document_requests_status_index (status, created_at),
    KEY document_requests_student_index (student_id, created_at),
    CONSTRAINT document_requests_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT document_requests_staff_fk FOREIGN KEY (handled_by) REFERENCES staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS graduation_applications (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id BIGINT UNSIGNED NOT NULL,
    sy CHAR(9) NOT NULL,
    status ENUM('submitted','endorsed','approved','rejected') NOT NULL DEFAULT 'submitted',
    dean_note VARCHAR(255) NULL,
    registrar_note VARCHAR(255) NULL,
    dean_id BIGINT UNSIGNED NULL,
    registrar_id BIGINT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY graduation_applications_student_unique (student_id),
    KEY graduation_applications_status_index (status),
    CONSTRAINT graduation_applications_student_fk FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
    CONSTRAINT graduation_applications_dean_fk FOREIGN KEY (dean_id) REFERENCES staff (id) ON DELETE SET NULL,
    CONSTRAINT graduation_applications_registrar_fk FOREIGN KEY (registrar_id) REFERENCES staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS support_tickets (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    requester_type ENUM('student','staff') NOT NULL,
    requester_id BIGINT UNSIGNED NOT NULL,
    requester_name VARCHAR(120) NOT NULL,
    requester_username VARCHAR(32) NOT NULL,
    category ENUM('account_access','portal_error','wifi_network','email','other') NOT NULL,
    subject VARCHAR(160) NOT NULL,
    body TEXT NOT NULL,
    status ENUM('open','in_progress','resolved','closed') NOT NULL DEFAULT 'open',
    priority ENUM('low','normal','high') NOT NULL DEFAULT 'normal',
    assigned_to BIGINT UNSIGNED NULL,
    resolution_note VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY support_tickets_status_index (status, created_at),
    KEY support_tickets_requester_index (requester_type, requester_id),
    CONSTRAINT support_tickets_staff_fk FOREIGN KEY (assigned_to) REFERENCES staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS feedback (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    area VARCHAR(8) NOT NULL,
    stars TINYINT UNSIGNED NOT NULL,
    comment VARCHAR(500) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY feedback_area_index (area, stars),
    CONSTRAINT feedback_stars_check CHECK (stars BETWEEN 1 AND 5)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS site_visits (
    day DATE NOT NULL,
    page VARCHAR(40) NOT NULL,
    views INT UNSIGNED NOT NULL DEFAULT 0,
    visitors INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (day, page)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS audit_log (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor VARCHAR(120) NOT NULL,
    action VARCHAR(48) NOT NULL,
    detail VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY audit_log_created_index (created_at)
  ) ENGINE=InnoDB`,
];

try {
  for (const statement of schema) await pool.execute(statement);

  const [threadColumns] = await pool.query("SHOW COLUMNS FROM message_threads");
  const threadColumnNames = new Set(threadColumns.map((column) => column.Field));
  if (!threadColumnNames.has("student_deleted_at")) {
    await pool.execute("ALTER TABLE message_threads ADD COLUMN student_deleted_at DATETIME NULL");
  }
  if (!threadColumnNames.has("staff_deleted_at")) {
    await pool.execute("ALTER TABLE message_threads ADD COLUMN staff_deleted_at DATETIME NULL");
  }

  const [columns] = await pool.query("SHOW COLUMNS FROM students");
  const names = new Set(columns.map((column) => column.Field));
  if (!names.has("program")) {
    await pool.execute(
      "ALTER TABLE students ADD COLUMN program VARCHAR(120) NOT NULL DEFAULT 'Bachelor of Science in Information Technology'",
    );
    names.add("program");
  }
  if (!names.has("year_level")) {
    await pool.execute("ALTER TABLE students ADD COLUMN year_level TINYINT UNSIGNED NOT NULL DEFAULT 1");
    names.add("year_level");
  }

  // Columns added after the first release, for databases created by an older migration.
  const addColumn = async (table, column, definition) => {
    const [found] = await pool.query(`SHOW COLUMNS FROM ${table} LIKE ?`, [column]);
    if (found.length) return false;
    await pool.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    return true;
  };
  await addColumn("students", "college_code", "VARCHAR(8) NULL");
  await addColumn("students", "disabled_at", "DATETIME NULL");
  await addColumn("staff", "disabled_at", "DATETIME NULL");
  const mfaEnabledAtAdded = await addColumn("staff", "mfa_enabled_at", "DATETIME NULL");
  await addColumn("staff", "mfa_secret_encrypted", "VARCHAR(255) NULL");
  await addColumn("staff", "mfa_last_used_step", "BIGINT UNSIGNED NULL");
  await addColumn("staff", "password_change_required", "BOOLEAN NOT NULL DEFAULT FALSE");
  if (mfaEnabledAtAdded) await pool.execute("DELETE FROM staff_sessions");
  await addColumn("applicants", "disabled_at", "DATETIME NULL");
  await addColumn("applications", "details", "JSON NULL");
  await addColumn("applicant_requirements", "review_note", "VARCHAR(255) NULL");
  await addColumn("admission_messages", "sender", "ENUM('admissions','applicant') NOT NULL DEFAULT 'admissions'");
  await addColumn("offerings", "capacity", "SMALLINT UNSIGNED NOT NULL DEFAULT 40");

  // The UITC role needs the wider role list and a college rule that lets it have no college.
  const [[roleColumn]] = await pool.query("SHOW COLUMNS FROM staff LIKE 'role'");
  if (!roleColumn.Type.includes("'uitc'")) {
    try { await pool.execute("ALTER TABLE staff DROP CHECK staff_role_college_check"); } catch { await pool.execute("ALTER TABLE staff DROP CONSTRAINT staff_role_college_check"); }
    await pool.execute("ALTER TABLE staff MODIFY role ENUM('registrar','dean','teacher','uitc') NOT NULL");
    await pool.execute(`ALTER TABLE staff ADD CONSTRAINT staff_role_college_check CHECK (
      (role IN ('registrar', 'uitc') AND college_code IS NULL) OR (role IN ('dean', 'teacher') AND college_code IS NOT NULL))`);
  }
  // Students created before colleges were tracked belong to the college that owns their program.
  await pool.execute("UPDATE students SET college_code = 'CIT' WHERE college_code IS NULL AND program LIKE '%Information Technology%'");

  const required = ["id", "username", "password_hash", "birthdate", "name", "student_id", "program", "year_level"];
  const missing = required.filter((column) => !names.has(column));
  if (missing.length) throw new Error(`Existing students table is missing required columns: ${missing.join(", ")}.`);
  console.log("Database migration complete. No tables or records were dropped.");
} finally {
  await pool.end();
}
