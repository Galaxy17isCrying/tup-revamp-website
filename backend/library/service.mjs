import { hashPassword, strongPassword, verifyPassword } from "../auth.mjs";
import { LibraryError } from "./errors.mjs";
import { getOpenLibraryBookDetails } from "./open-library.mjs";
import { LibraryRepository } from "./repository.mjs";

const clean = (value, min, max) => typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
const validUrl = (value) => {
  if (value === "" || value == null) return true;
  if (typeof value !== "string" || value.length > 500) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

export class LibraryService {
  constructor(pool) {
    this.repository = new LibraryRepository(pool);
  }

  listStudentLoans(studentId) {
    return this.repository.listStudentLoans(studentId);
  }

  reserveBook(bookId, student) {
    if (!Number.isSafeInteger(bookId) || bookId < 1) throw new LibraryError(400, "Choose a valid book.");
    return this.repository.reserveBook(bookId, student);
  }

  cancelReservation(loanId, studentId) {
    if (!Number.isSafeInteger(loanId) || loanId < 1) throw new LibraryError(400, "Choose a valid reservation.");
    return this.repository.cancelReservation(loanId, studentId);
  }

  cancelStaffReservation(loanId, staff) {
    if (!Number.isSafeInteger(loanId) || loanId < 1) throw new LibraryError(400, "Choose a valid reservation.");
    return this.repository.cancelStaffReservation(loanId, staff);
  }

  listStaffLoans() {
    return this.repository.listStaffLoans();
  }

  listBooks(filters) {
    return this.repository.listBooks(filters);
  }

  async getBook(bookId) {
    if (!/^\d+$/.test(String(bookId)) || !Number.isSafeInteger(Number(bookId)) || Number(bookId) < 1) {
      throw new LibraryError(400, "Choose a valid campus book.");
    }
    const book = await this.repository.getBook(Number(bookId));
    if (!book) throw new LibraryError(404, "This book is not in the campus catalog.");
    return book;
  }

  listSavedBooks(studentId) {
    return this.repository.listSavedBooks(studentId);
  }

  async saveBook(studentId, body = {}) {
    const { source, sourceId } = body;
    if (source === "campus") {
      const book = await this.getBook(sourceId);
      return this.repository.saveBook(studentId, source, String(book.id), book);
    }
    if (source !== "openlibrary" || typeof sourceId !== "string" || !/^OL\d+W$/.test(sourceId)) {
      throw new LibraryError(400, "Choose a valid book to save.");
    }
    const book = { ...await getOpenLibraryBookDetails(sourceId) };
    const author = typeof body.author === "string" ? body.author.trim() : "";
    if (author.length > 160) throw new LibraryError(400, "The author name is too long.");
    if (author) book.author = author;
    return this.repository.saveBook(studentId, source, sourceId, book);
  }

  removeSavedBook(studentId, source, sourceId) {
    if (source === "campus") {
      if (!/^\d+$/.test(sourceId) || !Number.isSafeInteger(Number(sourceId)) || Number(sourceId) < 1) {
        throw new LibraryError(400, "Choose a valid campus book.");
      }
    } else if (source !== "openlibrary" || !/^OL\d+W$/.test(sourceId)) {
      throw new LibraryError(400, "Choose a valid saved book.");
    }
    return this.repository.removeSavedBook(studentId, source, sourceId);
  }

  listLibrarians() {
    return this.repository.listLibrarians();
  }

  listAuditLog() {
    return this.repository.listAuditLog();
  }

  updateLoanStatus(loanId, status, staff) {
    if (!Number.isSafeInteger(loanId) || loanId < 1) throw new LibraryError(400, "Choose a valid loan.");
    if (!["checked_out", "returned"].includes(status)) throw new LibraryError(400, "Choose a valid loan action.");
    return this.repository.updateLoanStatus(loanId, status, staff);
  }

  async createBook(body, staff) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const author = typeof body.author === "string" ? body.author.trim() : "";
    const genre = typeof body.genre === "string" ? body.genre.trim() : "";
    const year = Number(body.publicationYear);
    const initialCopies = Number(body.initialCopies ?? 0);
    const isbn = typeof body.isbn === "string" && body.isbn.trim() ? body.isbn.trim() : null;
    const onlineUrl = typeof body.onlineUrl === "string" && body.onlineUrl.trim() ? body.onlineUrl.trim() : null;
    const description = typeof body.description === "string" && body.description.trim() ? body.description.trim() : null;

    if (!clean(title, 1, 160) || !clean(author, 1, 120) || !clean(genre, 2, 60)) {
      throw new LibraryError(400, "Enter a title, author, and genre.");
    }
    if (!Number.isInteger(year) || year < 1000 || year > new Date().getFullYear() || !Number.isInteger(initialCopies) || initialCopies < 0 || initialCopies > 100) {
      throw new LibraryError(400, "Enter a valid publication year and 0 to 100 physical copies.");
    }
    if ((isbn && isbn.length > 20) || (description && description.length > 1000) || !validUrl(onlineUrl)) {
      throw new LibraryError(400, "Check the ISBN, description length, and secure online link (HTTPS only).");
    }
    try {
      return await this.repository.createBook({
        title, author, genre, publicationYear: year, isbn, onlineUrl, description, initialCopies,
      }, staff);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") throw new LibraryError(409, "That title and author are already in the catalog.");
      throw error;
    }
  }

  addCopies(bookId, count, staff) {
    if (!Number.isSafeInteger(bookId) || bookId < 1 || !Number.isInteger(count) || count < 1 || count > 100) {
      throw new LibraryError(400, "Add between 1 and 100 copies.");
    }
    return this.repository.addCopies(bookId, count, staff);
  }

  async createLibrarian(body, actor) {
    const username = typeof body.username === "string" ? body.username.trim().toUpperCase() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const role = body.role;
    if (!/^[A-Z0-9-]{3,32}$/.test(username) || !clean(name, 2, 120) || !["librarian", "library_admin"].includes(role)) {
      throw new LibraryError(400, "Enter a valid account name, username, and library role.");
    }
    if (typeof body.password !== "string" || !strongPassword(body.password)) {
      throw new LibraryError(400, "Use at least 12 characters with uppercase, lowercase, a number, and a symbol.");
    }
    try {
      return await this.repository.createLibrarian({
        username, name, role, passwordHash: await hashPassword(body.password),
      }, actor);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") throw new LibraryError(409, "That library username is already in use.");
      throw error;
    }
  }

  setLibrarianDisabled(id, disabled, actor) {
    if (!Number.isSafeInteger(id) || id < 1 || typeof disabled !== "boolean") {
      throw new LibraryError(400, "Choose a librarian and an account status.");
    }
    if (id === actor.id && disabled) throw new LibraryError(409, "You cannot disable your own account.");
    return this.repository.setLibrarianDisabled(id, disabled, actor);
  }

  async updatePassword(body, staff, currentTokenHash) {
    if (typeof body.oldPassword !== "string" || body.oldPassword.length > 128 || typeof body.newPassword !== "string" || !strongPassword(body.newPassword)) {
      throw new LibraryError(400, "Use your current password and a new password with at least 12 characters, uppercase, lowercase, a number, and a symbol.");
    }
    const hash = await this.repository.getPasswordHash(staff.id);
    if (!hash || !(await verifyPassword(body.oldPassword, hash))) {
      throw new LibraryError(401, "Your current password is incorrect.");
    }
    if (await verifyPassword(body.newPassword, hash)) {
      throw new LibraryError(400, "Choose a new password different from your current one.");
    }
    return this.repository.updatePassword(staff.id, await hashPassword(body.newPassword), currentTokenHash, staff.username);
  }
}
