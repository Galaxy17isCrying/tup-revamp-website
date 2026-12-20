-- Safe, repeatable migration for an existing chupi_uni database.
-- Does not drop tables or delete existing records.
CREATE TABLE IF NOT EXISTS faculties (
  code VARCHAR(8) NOT NULL,
  name VARCHAR(120) NOT NULL,
  PRIMARY KEY (code),
  UNIQUE KEY faculties_name_unique (name)
) ENGINE=InnoDB;

INSERT INTO faculties (code, name) VALUES
  ('COE', 'College of Engineering'),
  ('COS', 'College of Science'),
  ('CIT', 'College of Industrial Technology'),
  ('CIE', 'College of Industrial Education'),
  ('CAFA', 'College of Architecture and Fine Arts'),
  ('CLA', 'College of Liberal Arts'),
 
ON DUPLICATE KEY UPDATE name = VALUES(name);

SET @staff_faculty_fk_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'staff'
      AND CONSTRAINT_NAME = 'staff_faculty_fk'
  ),
  'SELECT 1',
  'ALTER TABLE staff ADD CONSTRAINT staff_faculty_fk FOREIGN KEY (college_code) REFERENCES faculties (code)'
);
PREPARE staff_faculty_fk_stmt FROM @staff_faculty_fk_sql;
EXECUTE staff_faculty_fk_stmt;
DEALLOCATE PREPARE staff_faculty_fk_stmt;

SET @subjects_faculty_fk_sql = IF(
  EXISTS (
    SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'subjects'
      AND CONSTRAINT_NAME = 'subjects_faculty_fk'
  ),
  'SELECT 1',
  'ALTER TABLE subjects ADD CONSTRAINT subjects_faculty_fk FOREIGN KEY (college_code) REFERENCES faculties (code)'
);
PREPARE subjects_faculty_fk_stmt FROM @subjects_faculty_fk_sql;
EXECUTE subjects_faculty_fk_stmt;
DEALLOCATE PREPARE subjects_faculty_fk_stmt;
