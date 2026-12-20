import { randomUUID } from "node:crypto";
import { LibraryError } from "./errors.mjs";

const loanNumber = () => `LIB-${new Date().getFullYear()}-${randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase()}`;
const copyBarcode = (bookId) => `CU-${bookId}-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;

export class LibraryRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async listBooks({ search = "", genre = "", year = "", bookId = null } = {}) {
    const filters = [];
    const values = [];
    if (search) {
      filters.push("(b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ?)");
      values.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (genre) {
      filters.push("b.genre = ?");
      values.push(genre);
    }
    if (year) {
      filters.push("b.publication_year = ?");
      values.push(Number(year));
    }
    if (bookId !== null) {
      filters.push("b.id = ?");
      values.push(bookId);
    }
    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    const [rows] = await this.pool.execute(
      `SELECT b.id, b.title, b.author, b.genre, b.publication_year AS publicationYear,
              b.isbn, b.online_url AS onlineUrl, b.description,
              COUNT(c.id) AS totalCopies,
              SUM(c.status = 'available') AS availableCopies
       FROM library_books b LEFT JOIN library_copies c ON c.book_id = b.id
       ${where}
       GROUP BY b.id, b.title, b.author, b.genre, b.publication_year, b.isbn, b.online_url, b.description
       ORDER BY b.title, b.author`,
      values,
    );
    return rows.map((row) => ({
      ...row,
      totalCopies: Number(row.totalCopies),
      availableCopies: Number(row.availableCopies || 0),
    }));
  }

  async getBook(bookId) {
    const books = await this.listBooks({ bookId });
    return books.find((book) => Number(book.id) === bookId) || null;
  }

  async listSavedBooks(studentId) {
    const [rows] = await this.pool.execute(
      `SELECT source AS bookSource, source_id AS sourceId, title, author, genre,
              publication_year AS publicationYear, isbn, description, cover_id AS coverId,
              added_at AS addedAt
       FROM library_saved_books
       WHERE student_id = ?
       ORDER BY added_at DESC, title`,
      [studentId],
    );
    return rows.map((book) => ({
      ...book,
      id: book.bookSource === "openlibrary" ? `openlibrary:/works/${book.sourceId}` : Number(book.sourceId),
      coverUrl: Number.isSafeInteger(Number(book.coverId)) && Number(book.coverId) > 0
        ? `https://covers.openlibrary.org/b/id/${book.coverId}-M.jpg`
        : null,
      externalUrl: book.bookSource === "openlibrary" ? `https://openlibrary.org/works/${book.sourceId}` : null,
    }));
  }

  async saveBook(studentId, source, sourceId, book) {
    await this.pool.execute(
      `INSERT INTO library_saved_books
         (student_id, source, source_id, title, author, genre, publication_year, isbn, description, cover_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title = VALUES(title), author = VALUES(author), genre = VALUES(genre),
         publication_year = VALUES(publication_year), isbn = VALUES(isbn), description = VALUES(description),
         cover_id = VALUES(cover_id)`,
      [studentId, source, sourceId, book.title, book.author, book.genre, book.publicationYear, book.isbn, book.description, book.coverId],
    );
    return { saved: true };
  }

  async removeSavedBook(studentId, source, sourceId) {
    const [result] = await this.pool.execute(
      "DELETE FROM library_saved_books WHERE student_id = ? AND source = ? AND source_id = ?",
      [studentId, source, sourceId],
    );
    return { removed: result.affectedRows > 0 };
  }

  async listStudentLoans(studentId) {
    const [rows] = await this.pool.execute(
      `SELECT l.id, l.loan_number AS loanNumber, l.status,
              CASE WHEN l.status = 'checked_out' AND l.due_date < CURRENT_DATE THEN 'overdue' ELSE l.status END AS displayStatus,
              l.created_at AS requestedAt, l.checked_out_at AS checkedOutAt, l.due_date AS dueDate,
              l.returned_at AS returnedAt, b.title, b.author, c.barcode
       FROM library_loans l
       JOIN library_copies c ON c.id = l.copy_id
       JOIN library_books b ON b.id = c.book_id
       WHERE l.student_id = ?
       ORDER BY l.id DESC LIMIT 100`,
      [studentId],
    );
    return rows;
  }

  async reserveBook(bookId, student) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [copies] = await connection.execute(
        "SELECT id, barcode FROM library_copies WHERE book_id = ? AND status = 'available' ORDER BY id LIMIT 1 FOR UPDATE",
        [bookId],
      );
      if (!copies[0]) throw new LibraryError(409, "No physical copies are available to reserve.");
      const number = loanNumber();
      const [result] = await connection.execute(
        `INSERT INTO library_loans (loan_number, copy_id, student_id, student_name, status, due_date)
         VALUES (?, ?, ?, ?, 'reserved', DATE_ADD(CURRENT_DATE, INTERVAL 14 DAY))`,
        [number, copies[0].id, student.student_id, student.name],
      );
      await connection.execute("UPDATE library_copies SET status = 'reserved' WHERE id = ?", [copies[0].id]);
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('student', ?, ?, 'copy_reserved', ?)",
        [student.student_id, student.name, `${number}: copy ${copies[0].barcode}`],
      );
      const [loans] = await connection.execute(
        `SELECT l.id, l.loan_number AS loanNumber, l.status, l.created_at AS requestedAt,
                l.due_date AS dueDate, b.title, b.author, c.barcode
         FROM library_loans l JOIN library_copies c ON c.id = l.copy_id JOIN library_books b ON b.id = c.book_id
         WHERE l.id = ?`,
        [result.insertId],
      );
      await connection.commit();
      return loans[0];
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async cancelReservation(loanId, studentId) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        "SELECT id, loan_number, copy_id FROM library_loans WHERE id = ? AND student_id = ? AND status = 'reserved' FOR UPDATE",
        [loanId, studentId],
      );
      if (!rows[0]) throw new LibraryError(409, "Only your reservation awaiting pickup can be cancelled.");
      const [copyUpdate] = await connection.execute("UPDATE library_copies SET status = 'available' WHERE id = ? AND status = 'reserved'", [rows[0].copy_id]);
      if (!copyUpdate.affectedRows) throw new LibraryError(409, "The reserved copy is no longer available.");
      await connection.execute("UPDATE library_loans SET status = 'cancelled' WHERE id = ?", [loanId]);
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('student', ?, ?, 'reservation_cancelled', ?)",
        [studentId, studentId, rows[0].loan_number],
      );
      await connection.commit();
      return { cancelled: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async cancelStaffReservation(loanId, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        "SELECT id, loan_number, copy_id FROM library_loans WHERE id = ? AND status = 'reserved' FOR UPDATE",
        [loanId],
      );
      if (!rows[0]) throw new LibraryError(409, "This reservation is no longer awaiting pickup.");
      const [copyUpdate] = await connection.execute("UPDATE library_copies SET status = 'available' WHERE id = ? AND status = 'reserved'", [rows[0].copy_id]);
      if (!copyUpdate.affectedRows) throw new LibraryError(409, "The reserved copy is no longer available.");
      await connection.execute("UPDATE library_loans SET status = 'cancelled', handled_by = ? WHERE id = ?", [staff.id, loanId]);
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'reservation_cancelled', ?)",
        [staff.id, staff.username, rows[0].loan_number],
      );
      await connection.commit();
      return { cancelled: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async listStaffLoans() {
    const [rows] = await this.pool.execute(
      `SELECT l.id, l.loan_number AS loanNumber, l.student_id AS studentId, l.student_name AS studentName,
              l.status, CASE WHEN l.status = 'checked_out' AND l.due_date < CURRENT_DATE THEN 'overdue' ELSE l.status END AS displayStatus,
              l.created_at AS requestedAt, l.checked_out_at AS checkedOutAt, l.due_date AS dueDate,
              b.title, b.author, c.barcode
       FROM library_loans l
       JOIN library_copies c ON c.id = l.copy_id
       JOIN library_books b ON b.id = c.book_id
       WHERE l.status IN ('reserved', 'checked_out')
       ORDER BY FIELD(l.status, 'reserved', 'checked_out'), l.created_at`,
    );
    return rows;
  }

  async updateLoanStatus(loanId, status, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        "SELECT id, loan_number, copy_id, status FROM library_loans WHERE id = ? FOR UPDATE",
        [loanId],
      );
      const loan = rows[0];
      const expected = status === "checked_out" ? "reserved" : "checked_out";
      if (!loan || loan.status !== expected) {
        throw new LibraryError(409, status === "checked_out" ? "This reservation is no longer awaiting pickup." : "This loan is not currently checked out.");
      }
      if (status === "checked_out") {
        const [copyUpdate] = await connection.execute("UPDATE library_copies SET status = 'loaned' WHERE id = ? AND status = 'reserved'", [loan.copy_id]);
        if (!copyUpdate.affectedRows) throw new LibraryError(409, "The reserved copy is no longer available.");
        await connection.execute("UPDATE library_loans SET status = 'checked_out', checked_out_at = CURRENT_TIMESTAMP, handled_by = ? WHERE id = ?", [staff.id, loanId]);
      } else {
        const [copyUpdate] = await connection.execute("UPDATE library_copies SET status = 'available' WHERE id = ? AND status = 'loaned'", [loan.copy_id]);
        if (!copyUpdate.affectedRows) throw new LibraryError(409, "The loaned copy is not in the expected state.");
        await connection.execute("UPDATE library_loans SET status = 'returned', returned_at = CURRENT_TIMESTAMP, handled_by = ? WHERE id = ?", [staff.id, loanId]);
      }
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, ?, ?)",
        [staff.id, staff.username, status === "checked_out" ? "loan_checked_out" : "loan_returned", loan.loan_number],
      );
      await connection.commit();
      return { updated: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async createBook(book, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        `INSERT INTO library_books (title, author, genre, publication_year, isbn, online_url, description)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [book.title, book.author, book.genre, book.publicationYear, book.isbn, book.onlineUrl, book.description],
      );
      for (let index = 0; index < book.initialCopies; index += 1) {
        await connection.execute(
          "INSERT INTO library_copies (book_id, barcode) VALUES (?, ?)",
          [result.insertId, copyBarcode(result.insertId)],
        );
      }
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'book_added', ?)",
        [staff.id, staff.username, book.title],
      );
      await connection.commit();
      return { created: true, id: result.insertId };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async addCopies(bookId, count, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [books] = await connection.execute("SELECT id, title FROM library_books WHERE id = ? FOR UPDATE", [bookId]);
      if (!books[0]) throw new LibraryError(404, "Book not found.");
      for (let index = 0; index < count; index += 1) {
        await connection.execute(
          "INSERT INTO library_copies (book_id, barcode) VALUES (?, ?)",
          [bookId, copyBarcode(bookId)],
        );
      }
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'copies_added', ?)",
        [staff.id, staff.username, `${count} copies: ${books[0].title}`],
      );
      await connection.commit();
      return { added: count };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async listLibrarians() {
    const [rows] = await this.pool.execute(
      "SELECT id, username, name, role, disabled_at AS disabledAt FROM library_staff ORDER BY name",
    );
    return rows;
  }

  async listAuditLog() {
    const [rows] = await this.pool.execute(
      "SELECT actor_type AS actorType, actor_label AS actor, action, detail, created_at AS createdAt FROM library_audit_log ORDER BY id DESC LIMIT 100",
    );
    return rows;
  }

  async getPasswordHash(id) {
    const [rows] = await this.pool.execute("SELECT password_hash FROM library_staff WHERE id = ?", [id]);
    return rows[0]?.password_hash || null;
  }

  async createLibrarian(account, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        "INSERT INTO library_staff (username, password_hash, name, role) VALUES (?, ?, ?, ?)",
        [account.username, account.passwordHash, account.name, account.role],
      );
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'account_created', ?)",
        [staff.id, staff.username, `${account.username} (${account.role})`],
      );
      await connection.commit();
      return { created: true, id: result.insertId };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async setLibrarianDisabled(id, disabled, actor) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [admins] = await connection.execute(
        "SELECT id FROM library_staff WHERE role = 'library_admin' AND disabled_at IS NULL ORDER BY id FOR UPDATE",
      );
      const [rows] = await connection.execute("SELECT id, role FROM library_staff WHERE id = ? FOR UPDATE", [id]);
      if (!rows[0]) throw new LibraryError(404, "Librarian account not found.");
      if (disabled && rows[0].role === "library_admin") {
        if (admins.length <= 1) throw new LibraryError(409, "At least one active library administrator must remain.");
      }
      await connection.execute("UPDATE library_staff SET disabled_at = IF(?, UTC_TIMESTAMP(), NULL) WHERE id = ?", [disabled, id]);
      if (disabled) await connection.execute("DELETE FROM library_staff_sessions WHERE staff_id = ?", [id]);
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, ?, ?)",
        [actor.id, actor.username, disabled ? "account_disabled" : "account_enabled", String(id)],
      );
      await connection.commit();
      return { updated: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async updatePassword(id, passwordHash, currentTokenHash, username) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute("UPDATE library_staff SET password_hash = ? WHERE id = ?", [passwordHash, id]);
      await connection.execute("DELETE FROM library_staff_sessions WHERE staff_id = ? AND token_hash <> ?", [id, currentTokenHash]);
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'password_changed', '')",
        [id, username],
      );
      await connection.commit();
      return { updated: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
}
