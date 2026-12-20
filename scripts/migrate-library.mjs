import "dotenv/config";
import { createLibraryPool } from "../backend/library/database.mjs";

const pool = createLibraryPool({ migration: true });
if (!pool) throw new Error("Configure the library database name and dedicated migration credentials first.");

const statements = [
  `CREATE TABLE IF NOT EXISTS library_books (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title VARCHAR(160) NOT NULL,
    author VARCHAR(120) NOT NULL,
    genre VARCHAR(60) NOT NULL,
    publication_year SMALLINT UNSIGNED NOT NULL,
    isbn VARCHAR(20) NULL,
    online_url VARCHAR(500) NULL,
    description VARCHAR(1000) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY library_books_title_author_unique (title, author),
    KEY library_books_genre_year_index (genre, publication_year)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_saved_books (
    student_id VARCHAR(32) NOT NULL,
    source ENUM('campus','openlibrary') NOT NULL,
    source_id VARCHAR(80) NOT NULL,
    title VARCHAR(200) NOT NULL,
    author VARCHAR(160) NOT NULL,
    genre VARCHAR(120) NOT NULL,
    publication_year SMALLINT UNSIGNED NULL,
    isbn VARCHAR(20) NULL,
    description TEXT NULL,
    cover_id BIGINT UNSIGNED NULL,
    added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, source, source_id),
    KEY library_saved_books_student_added_index (student_id, added_at)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_staff (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    username VARCHAR(32) NOT NULL,
    password_hash VARCHAR(180) NOT NULL,
    name VARCHAR(120) NOT NULL,
    role ENUM('librarian','library_admin') NOT NULL DEFAULT 'librarian',
    disabled_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY library_staff_username_unique (username)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_staff_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    staff_id BIGINT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY library_staff_sessions_token_unique (token_hash),
    KEY library_staff_sessions_expiry_index (expires_at),
    CONSTRAINT library_staff_sessions_staff_fk
      FOREIGN KEY (staff_id) REFERENCES library_staff (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_categories (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(80) NOT NULL,
    slug VARCHAR(90) NOT NULL,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY library_categories_name_unique (name),
    UNIQUE KEY library_categories_slug_unique (slug)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_subjects (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(24) NOT NULL,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY library_subjects_code_unique (code),
    UNIQUE KEY library_subjects_name_unique (name)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_resources (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title VARCHAR(160) NOT NULL,
    description VARCHAR(1000) NOT NULL,
    category_id BIGINT UNSIGNED NOT NULL,
    subject_id BIGINT UNSIGNED NULL,
    author VARCHAR(120) NULL,
    tags JSON NULL,
    file_name VARCHAR(255) NOT NULL,
    storage_key CHAR(36) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_size_bytes INT UNSIGNED NOT NULL,
    status ENUM('pending_review','published','archived') NOT NULL DEFAULT 'pending_review',
    view_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
    download_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
    uploaded_by BIGINT UNSIGNED NULL,
    uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY library_resources_storage_unique (storage_key),
    KEY library_resources_status_date_index (status, uploaded_at),
    KEY library_resources_category_subject_index (category_id, subject_id),
    KEY library_resources_popularity_index (status, download_count),
    CONSTRAINT library_resources_category_fk
      FOREIGN KEY (category_id) REFERENCES library_categories (id) ON DELETE RESTRICT,
    CONSTRAINT library_resources_subject_fk
      FOREIGN KEY (subject_id) REFERENCES library_subjects (id) ON DELETE SET NULL,
    CONSTRAINT library_resources_uploader_fk
      FOREIGN KEY (uploaded_by) REFERENCES library_staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_student_resources (
    student_id VARCHAR(32) NOT NULL,
    resource_id BIGINT UNSIGNED NOT NULL,
    is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
    progress_percent TINYINT UNSIGNED NOT NULL DEFAULT 0,
    last_viewed_at DATETIME NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, resource_id),
    KEY library_student_resources_recent_index (student_id, last_viewed_at),
    KEY library_student_resources_favorite_index (student_id, is_favorite),
    CONSTRAINT library_student_resources_resource_fk
      FOREIGN KEY (resource_id) REFERENCES library_resources (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_collections (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    student_id VARCHAR(32) NOT NULL,
    name VARCHAR(80) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY library_collections_student_name_unique (student_id, name),
    KEY library_collections_student_index (student_id, updated_at)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_collection_resources (
    collection_id BIGINT UNSIGNED NOT NULL,
    resource_id BIGINT UNSIGNED NOT NULL,
    added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (collection_id, resource_id),
    KEY library_collection_resources_resource_index (resource_id),
    CONSTRAINT library_collection_resources_collection_fk
      FOREIGN KEY (collection_id) REFERENCES library_collections (id) ON DELETE CASCADE,
    CONSTRAINT library_collection_resources_resource_fk
      FOREIGN KEY (resource_id) REFERENCES library_resources (id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_copies (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    book_id BIGINT UNSIGNED NOT NULL,
    barcode VARCHAR(40) NOT NULL,
    status ENUM('available','reserved','loaned') NOT NULL DEFAULT 'available',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY library_copies_barcode_unique (barcode),
    KEY library_copies_book_status_index (book_id, status),
    CONSTRAINT library_copies_book_fk
      FOREIGN KEY (book_id) REFERENCES library_books (id) ON DELETE RESTRICT
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_loans (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    loan_number VARCHAR(40) NOT NULL,
    copy_id BIGINT UNSIGNED NOT NULL,
    student_id VARCHAR(32) NOT NULL,
    student_name VARCHAR(120) NOT NULL,
    status ENUM('reserved','checked_out','returned','cancelled') NOT NULL DEFAULT 'reserved',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    checked_out_at DATETIME NULL,
    due_date DATE NOT NULL,
    returned_at DATETIME NULL,
    handled_by BIGINT UNSIGNED NULL,
    PRIMARY KEY (id),
    UNIQUE KEY library_loans_number_unique (loan_number),
    KEY library_loans_student_index (student_id, id),
    KEY library_loans_status_due_index (status, due_date),
    CONSTRAINT library_loans_copy_fk
      FOREIGN KEY (copy_id) REFERENCES library_copies (id) ON DELETE RESTRICT,
    CONSTRAINT library_loans_staff_fk
      FOREIGN KEY (handled_by) REFERENCES library_staff (id) ON DELETE SET NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS library_audit_log (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_type ENUM('student','staff') NOT NULL,
    actor_id VARCHAR(32) NOT NULL,
    actor_label VARCHAR(120) NOT NULL,
    action VARCHAR(48) NOT NULL,
    detail VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY library_audit_created_index (created_at),
    KEY library_audit_actor_index (actor_type, actor_id, created_at)
  ) ENGINE=InnoDB`,
];

try {
  for (const statement of statements) await pool.execute(statement);
  console.log("Library database schema is ready.");
} finally {
  await pool.end();
}
