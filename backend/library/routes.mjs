import express from "express";
import multer from "multer";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { getCookie, hashToken, newToken, setCookie, verifyPassword } from "../auth.mjs";
import {
  libraryApiRateLimit,
  libraryDiscoveryRateLimit,
  libraryPasswordChangeRateLimit,
  libraryReservationRateLimit,
  libraryStaffLoginRateLimit,
  libraryUploadRateLimit,
} from "../middleware/rate-limits.mjs";
import { requireStudent } from "../middleware/require-student.mjs";
import { clearLibraryStaffCookie, LIBRARY_STAFF_COOKIE, requireLibraryStaff } from "./auth.mjs";
import { LibraryError } from "./errors.mjs";
import { LibraryResourceService } from "./resource-service.mjs";
import { LibraryService } from "./service.mjs";
import { LibraryFileStorage } from "./storage.mjs";
import { getOpenLibraryBookDetails, searchOpenLibraryBooks } from "./open-library.mjs";

const unavailable = (_request, response) => response.status(503).json({ error: "The library service is not configured. Contact the library." });
const downloadDisposition = (mode, fileName) => {
  const encodedName = encodeURIComponent(fileName).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${mode === "preview" ? "inline" : "attachment"}; filename*=UTF-8''${encodedName}`;
};

export function libraryStudentRouter(studentPool, libraryPool) {
  const router = express.Router();
  router.use(libraryApiRateLimit);
  router.use(requireStudent(studentPool));
  if (!libraryPool) {
    router.use(unavailable);
    return router;
  }
  const library = new LibraryService(libraryPool);
  const storage = new LibraryFileStorage();
  const resources = new LibraryResourceService(libraryPool, storage);

  router.get("/books", async (request, response) => {
    const search = typeof request.query.search === "string" ? request.query.search.trim().slice(0, 100) : "";
    const genre = typeof request.query.genre === "string" ? request.query.genre.trim().slice(0, 60) : "";
    const year = typeof request.query.year === "string" && /^\d{4}$/.test(request.query.year) ? request.query.year : "";
    response.json(await library.listBooks({ search, genre, year }));
  });
  router.get("/saved-books", async (request, response) => {
    response.json(await library.listSavedBooks(request.student.student_id));
  });
  router.post("/saved-books", async (request, response) => {
    response.status(201).json(await library.saveBook(request.student.student_id, request.body || {}));
  });
  router.delete("/saved-books/:source/:sourceId", async (request, response) => {
    response.json(await library.removeSavedBook(request.student.student_id, request.params.source, request.params.sourceId));
  });
  router.get("/loans", async (request, response) => {
    response.json(await library.listStudentLoans(request.student.student_id));
  });
  router.post("/loans", libraryReservationRateLimit, async (request, response) => {
    const loan = await library.reserveBook(Number(request.body?.bookId), request.student);
    response.status(201).json(loan);
  });
  router.delete("/loans/:id", async (request, response) => {
    response.json(await library.cancelReservation(Number(request.params.id), request.student.student_id));
  });
  router.get("/resources/recent", async (request, response) => {
    response.json(await resources.listStudentResources(request.student.student_id, "recent"));
  });
  router.get("/resources/favorites", async (request, response) => {
    response.json(await resources.listStudentResources(request.student.student_id, "favorites"));
  });
  router.get("/resources/progress", async (request, response) => {
    response.json(await resources.listStudentResources(request.student.student_id, "progress"));
  });
  router.get("/recommendations", async (request, response) => {
    response.json(await resources.recommendations(request.student.student_id));
  });
  router.patch("/resources/:id/favorite", async (request, response) => {
    response.json(await resources.setFavorite(request.params.id, request.student.student_id, request.body?.favorite));
  });
  router.patch("/resources/:id/progress", async (request, response) => {
    response.json(await resources.updateProgress(request.params.id, request.student.student_id, request.body?.progress));
  });
  router.get("/collections", async (request, response) => {
    response.json(await resources.listCollections(request.student.student_id));
  });
  router.post("/collections", async (request, response) => {
    response.status(201).json(await resources.createCollection(request.student.student_id, request.body || {}));
  });
  router.delete("/collections/:id", async (request, response) => {
    response.json(await resources.deleteCollection(request.params.id, request.student.student_id));
  });
  router.get("/collections/:id", async (request, response) => {
    response.json(await resources.getCollection(request.params.id, request.student.student_id));
  });
  router.post("/collections/:id/resources", async (request, response) => {
    response.status(201).json(await resources.addCollectionResource(request.params.id, request.body?.resourceId, request.student.student_id));
  });
  router.delete("/collections/:id/resources/:resourceId", async (request, response) => {
    response.json(await resources.removeCollectionResource(request.params.id, request.params.resourceId, request.student.student_id));
  });
  router.use((error, _request, response, next) => {
    if (error instanceof LibraryError) return response.status(error.status).json({ error: error.message });
    next(error);
  });
  return router;
}

export function libraryCatalogRouter(
  libraryPool,
  searchBooks = searchOpenLibraryBooks,
  getBookDetails = getOpenLibraryBookDetails,
) {
  const router = express.Router();
  router.use(libraryApiRateLimit);
  router.get("/discovery/books", libraryDiscoveryRateLimit, async (request, response, next) => {
    const search = typeof request.query.search === "string" ? request.query.search.trim().slice(0, 100) : "";
    try {
      response.json(await searchBooks(search));
    } catch (error) {
      if (error instanceof LibraryError) return response.status(error.status).json({ error: error.message });
      next(error);
    }
  });
  router.get("/discovery/books/:workId", libraryDiscoveryRateLimit, async (request, response, next) => {
    try {
      response.json(await getBookDetails(request.params.workId));
    } catch (error) {
      if (error instanceof LibraryError) return response.status(error.status).json({ error: error.message });
      next(error);
    }
  });
  if (!libraryPool) {
    router.use(unavailable);
    return router;
  }
  const library = new LibraryService(libraryPool);
  const storage = new LibraryFileStorage();
  const resources = new LibraryResourceService(libraryPool, storage);
  router.get("/books/:id", async (request, response, next) => {
    try {
      response.json(await library.getBook(request.params.id));
    } catch (error) {
      if (error instanceof LibraryError) return response.status(error.status).json({ error: error.message });
      next(error);
    }
  });
  router.get("/books", async (request, response) => {
    const search = typeof request.query.search === "string" ? request.query.search.trim().slice(0, 100) : "";
    const genre = typeof request.query.genre === "string" ? request.query.genre.trim().slice(0, 60) : "";
    const year = typeof request.query.year === "string" && /^\d{4}$/.test(request.query.year) ? request.query.year : "";
    response.json(await library.listBooks({ search, genre, year }));
  });
  router.get("/resources", async (request, response) => {
    response.json(await resources.listResources({
      search: request.query.search,
      categoryId: request.query.categoryId,
      subjectId: request.query.subjectId,
      fileType: request.query.fileType,
      sort: request.query.sort,
      page: request.query.page,
      pageSize: request.query.pageSize,
    }));
  });
  router.get("/categories", async (_request, response) => response.json(await resources.listCategories()));
  router.get("/subjects", async (_request, response) => response.json(await resources.listSubjects()));
  const sendResourceFile = async (request, response, activity, mode) => {
    const resource = await resources.getPublishedResource(request.params.id);
    if (mode === "preview" && !storage.previewable(resource.mimeType)) {
      throw new LibraryError(415, "This file type must be downloaded to open.");
    }
    await storage.assertExists(resource.storageKey);
    await resources.recordActivity(resource.id, request.student?.student_id, activity);
    response.set({
      "Content-Type": resource.mimeType,
      "Content-Length": String(resource.fileSizeBytes),
      "Content-Disposition": downloadDisposition(mode, resource.fileName),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    await pipeline(createReadStream(storage.resolve(resource.storageKey)), response);
  };
  router.get("/resources/:id/preview", async (request, response) => {
    await sendResourceFile(request, response, "view", "preview");
  });
  router.get("/resources/:id/download", async (request, response) => {
    await sendResourceFile(request, response, "download", "download");
  });
  router.use((error, _request, response, next) => {
    if (error instanceof LibraryError) return response.status(error.status).json({ error: error.message });
    next(error);
  });
  return router;
}

export function libraryStaffRouter(libraryPool, loginRateLimit = libraryStaffLoginRateLimit) {
  const router = express.Router();
  router.use(libraryApiRateLimit);
  if (!libraryPool) {
    router.use(unavailable);
    return router;
  }
  const library = new LibraryService(libraryPool);
  const storage = new LibraryFileStorage();
  const resources = new LibraryResourceService(libraryPool, storage);
  const upload = storage.uploadMiddleware();
  const auth = (...roles) => requireLibraryStaff(libraryPool, ...roles);

  router.post("/login", loginRateLimit, async (request, response) => {
    const { username, password } = request.body || {};
    if (typeof username !== "string" || username.length > 32 || typeof password !== "string" || password.length < 1 || password.length > 128) {
      return response.status(400).json({ error: "Enter your library username and password." });
    }
    const normalized = username.trim().toUpperCase();
    const [rows] = await libraryPool.execute(
      "SELECT id, username, password_hash, disabled_at FROM library_staff WHERE username = ?",
      [normalized],
    );
    if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash))) {
      return response.status(401).json({ error: "The username or password is incorrect." });
    }
    if (rows[0].disabled_at) return response.status(403).json({ error: "This library account is disabled. Contact a library administrator." });

    const token = newToken();
    await libraryPool.execute("DELETE FROM library_staff_sessions WHERE expires_at <= UTC_TIMESTAMP()");
    await libraryPool.execute(
      "INSERT INTO library_staff_sessions (staff_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))",
      [rows[0].id, hashToken(token)],
    );
    setCookie(response, LIBRARY_STAFF_COOKIE, token, { path: "/api/library/staff" });
    response.json({ authenticated: true });
  });

  router.post("/logout", async (request, response) => {
    const token = getCookie(request, LIBRARY_STAFF_COOKIE);
    if (token) await libraryPool.execute("DELETE FROM library_staff_sessions WHERE token_hash = ?", [hashToken(token)]);
    clearLibraryStaffCookie(response);
    response.json({ authenticated: false });
  });
  router.get("/me", auth(), (request, response) => response.json(request.libraryStaff));
  router.post("/password", libraryPasswordChangeRateLimit, auth(), async (request, response) => {
    const { oldPassword, newPassword } = request.body || {};
    if (typeof oldPassword !== "string" || oldPassword.length > 128 || typeof newPassword !== "string" || newPassword.length > 128) {
      throw new LibraryError(400, "Complete both password fields.");
    }
    await library.updatePassword({ oldPassword, newPassword }, request.libraryStaff, request.libraryTokenHash);
    response.json({ updated: true });
  });

  router.get("/loans", auth("librarian", "library_admin"), async (_request, response) => {
    response.json(await library.listStaffLoans());
  });
  router.get("/books", auth("librarian", "library_admin"), async (_request, response) => {
    response.json(await library.listBooks({}));
  });
  router.get("/resources", auth("librarian", "library_admin"), async (request, response) => {
    response.json(await resources.listResources({
      search: request.query.search,
      categoryId: request.query.categoryId,
      subjectId: request.query.subjectId,
      fileType: request.query.fileType,
      sort: request.query.sort,
      page: request.query.page,
      pageSize: request.query.pageSize || 60,
      status: request.query.status || "all",
    }));
  });
  router.get("/categories", auth("librarian", "library_admin"), async (_request, response) => {
    response.json(await resources.listCategories());
  });
  router.get("/subjects", auth("librarian", "library_admin"), async (_request, response) => {
    response.json(await resources.listSubjects());
  });
  const sendStaffResourceFile = async (request, response, mode) => {
    const resource = await resources.getStaffResource(request.params.id);
    if (mode === "preview" && !storage.previewable(resource.mimeType)) {
      throw new LibraryError(415, "This file type must be downloaded to open.");
    }
    await storage.assertExists(resource.storageKey);
    response.set({
      "Content-Type": resource.mimeType,
      "Content-Length": String(resource.fileSizeBytes),
      "Content-Disposition": downloadDisposition(mode, resource.fileName),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    await pipeline(createReadStream(storage.resolve(resource.storageKey)), response);
  };
  router.get("/resources/:id/preview", auth("librarian", "library_admin"), async (request, response) => {
    await sendStaffResourceFile(request, response, "preview");
  });
  router.get("/resources/:id/download", auth("librarian", "library_admin"), async (request, response) => {
    await sendStaffResourceFile(request, response, "download");
  });
  router.post("/resources", auth("librarian", "library_admin"), libraryUploadRateLimit, upload, async (request, response) => {
    response.status(201).json(await resources.uploadResource(request.body || {}, request.file, request.libraryStaff));
  });
  router.patch("/resources/:id", auth("librarian", "library_admin"), async (request, response) => {
    response.json(await resources.updateResource(request.params.id, request.body || {}, request.libraryStaff));
  });
  router.patch("/resources/:id/status", auth("library_admin"), async (request, response) => {
    response.json(await resources.setStatus(request.params.id, request.body?.status, request.libraryStaff));
  });
  router.delete("/resources/:id", auth("library_admin"), async (request, response) => {
    response.json(await resources.setStatus(request.params.id, "archived", request.libraryStaff));
  });
  router.post("/categories", auth("library_admin"), async (request, response) => {
    response.status(201).json(await resources.createCategory(request.body || {}, request.libraryStaff));
  });
  router.delete("/categories/:id", auth("library_admin"), async (request, response) => {
    response.json(await resources.deleteCategory(request.params.id, request.libraryStaff));
  });
  router.post("/subjects", auth("library_admin"), async (request, response) => {
    response.status(201).json(await resources.createSubject(request.body || {}, request.libraryStaff));
  });
  router.delete("/subjects/:id", auth("library_admin"), async (request, response) => {
    response.json(await resources.deleteSubject(request.params.id, request.libraryStaff));
  });
  router.post("/loans/:id/checkout", auth("librarian", "library_admin"), async (request, response) => {
    response.json(await library.updateLoanStatus(Number(request.params.id), "checked_out", request.libraryStaff));
  });
  router.post("/loans/:id/cancel", auth("librarian", "library_admin"), async (request, response) => {
    response.json(await library.cancelStaffReservation(Number(request.params.id), request.libraryStaff));
  });
  router.post("/loans/:id/return", auth("librarian", "library_admin"), async (request, response) => {
    response.json(await library.updateLoanStatus(Number(request.params.id), "returned", request.libraryStaff));
  });
  router.post("/books", auth("library_admin"), async (request, response) => {
    response.status(201).json(await library.createBook(request.body || {}, request.libraryStaff));
  });
  router.post("/books/:id/copies", auth("librarian", "library_admin"), async (request, response) => {
    response.status(201).json(await library.addCopies(Number(request.params.id), Number(request.body?.count), request.libraryStaff));
  });
  router.get("/librarians", auth("library_admin"), async (_request, response) => {
    response.json(await library.listLibrarians());
  });
  router.get("/audit", auth("library_admin"), async (_request, response) => {
    response.json(await library.listAuditLog());
  });
  router.post("/librarians", auth("library_admin"), async (request, response) => {
    response.status(201).json(await library.createLibrarian(request.body || {}, request.libraryStaff));
  });
  router.patch("/librarians/:id", auth("library_admin"), async (request, response) => {
    response.json(await library.setLibrarianDisabled(Number(request.params.id), request.body?.disabled, request.libraryStaff));
  });
  router.use((error, _request, response, next) => {
    if (error instanceof LibraryError) return response.status(error.status).json({ error: error.message });
    if (error instanceof multer.MulterError) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return response.status(status).json({ error: status === 413 ? "Files must be 25 MB or smaller." : "Check the uploaded file and try again." });
    }
    next(error);
  });
  return router;
}
