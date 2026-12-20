import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import test from "node:test";
import { createLibraryPool } from "../backend/library/database.mjs";
import { LibraryError } from "../backend/library/errors.mjs";
import { LibraryRepository } from "../backend/library/repository.mjs";
import { libraryStaffRouter, libraryStudentRouter } from "../backend/library/routes.mjs";
import { LibraryService } from "../backend/library/service.mjs";

test("library database never falls back to the university database credentials", async () => {
  const keys = [
    "LIBRARY_DB_USER", "LIBRARY_DB_PASSWORD", "LIBRARY_DB_NAME",
    "LIBRARY_MIGRATION_DB_USER", "LIBRARY_MIGRATION_DB_PASSWORD",
    "DB_USER", "DB_PASSWORD", "DB_NAME",
  ];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  process.env.DB_USER = "university-app";
  process.env.DB_PASSWORD = "university-secret";
  process.env.DB_NAME = "chupi_uni";
  try {
    assert.equal(createLibraryPool(), null);
    process.env.LIBRARY_DB_USER = "library-app";
    assert.throws(() => createLibraryPool(), /Configure LIBRARY_DB_USER, LIBRARY_DB_PASSWORD, LIBRARY_DB_NAME/);
    process.env.LIBRARY_DB_PASSWORD = "library-secret";
    process.env.LIBRARY_DB_NAME = "chupi_library";
    process.env.LIBRARY_DB_USER = process.env.DB_USER;
    assert.throws(() => createLibraryPool(), /dedicated library runtime database user/);
    process.env.LIBRARY_DB_USER = "library-app";
    process.env.LIBRARY_DB_NAME = process.env.DB_NAME;
    assert.throws(() => createLibraryPool(), /must be different from DB_NAME/);
    process.env.LIBRARY_DB_NAME = "chupi_library";
    const libraryPool = createLibraryPool();
    assert.ok(libraryPool);
    await libraryPool.end();
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("library service rejects insecure online links and invalid copy counts before database access", async () => {
  const pool = { execute: async () => { throw new Error("Database should not be called for invalid input."); } };
  const library = new LibraryService(pool);
  await assert.rejects(
    library.createBook({
      title: "Test title", author: "Test author", genre: "Reference",
      publicationYear: 2020, initialCopies: 1, onlineUrl: "http://example.test/book",
    }, { id: 1, username: "ADMIN" }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
  assert.throws(
    () => library.addCopies(1, 0, { id: 1, username: "ADMIN" }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
});

test("saved books validate catalog records and remain scoped to the student", async () => {
  const statements = [];
  const pool = {
    execute: async (sql, values = []) => {
      statements.push({ sql, values });
      if (sql.includes("FROM library_books")) {
        return [[{
          id: 8, title: "Test Book", author: "Test Author", genre: "Reference",
          publicationYear: 2020, totalCopies: 2, availableCopies: 1,
        }], []];
      }
      if (sql.includes("INSERT INTO library_saved_books")) return [{ affectedRows: 1 }, []];
      if (sql.startsWith("DELETE FROM library_saved_books")) return [{ affectedRows: 1 }, []];
      if (sql.includes("FROM library_saved_books")) {
        return [[{
          bookSource: "campus", sourceId: "8", title: "Test Book", author: "Test Author",
          genre: "Reference", publicationYear: 2020, coverId: null,
        }], []];
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const library = new LibraryService(pool);
  assert.deepEqual(await library.saveBook("CUT-26-1234", { source: "campus", sourceId: "8" }), { saved: true });
  assert.equal((await library.listSavedBooks("CUT-26-1234"))[0].id, 8);
  assert.deepEqual(await library.removeSavedBook("CUT-26-1234", "campus", "8"), { removed: true });
  const savedStatements = statements.filter(({ sql }) => sql.includes("library_saved_books"));
  assert.ok(savedStatements.every(({ values }) => values[0] === "CUT-26-1234"));
  assert.ok(savedStatements.some(({ sql }) => sql.includes("WHERE student_id = ? AND source = ? AND source_id = ?")));
  await assert.rejects(
    library.saveBook("CUT-26-1234", { source: "openlibrary", sourceId: "not-a-work-id" }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
});

test("student saved-book route requires the student session and uses its student ID", async (context) => {
  let savedBookStudentId;
  const studentPool = {
    execute: async (_sql, values) => {
      assert.equal(values[0].length, 64);
      return [[{ id: 1, student_id: "CUT-26-1234", name: "Alex Reyes" }], []];
    },
  };
  const libraryPool = {
    execute: async (_sql, values) => {
      savedBookStudentId = values[0];
      return [[], []];
    },
  };
  const app = express();
  app.use(libraryStudentRouter(studentPool, libraryPool));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/saved-books`, {
    headers: { Cookie: "cu_session=opaque-session" },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), []);
  assert.equal(savedBookStudentId, "CUT-26-1234");
});

test("physical reservations lock a free copy and atomically mark it unavailable", async () => {
  const statements = [];
  const connection = {
    beginTransaction: async () => statements.push("BEGIN"),
    execute: async (sql, values) => {
      statements.push(sql);
      if (sql.includes("FROM library_copies WHERE book_id")) return [[{ id: 8, barcode: "CU-8-TEST" }], []];
      if (sql.startsWith("INSERT INTO library_loans")) return [{ insertId: 21 }, []];
      if (sql.includes("WHERE l.id = ?")) {
        return [[{ id: 21, loanNumber: "LIB-2026-TEST", dueDate: "2027-01-01" }], []];
      }
      return [{ affectedRows: 1 }, []];
    },
    commit: async () => statements.push("COMMIT"),
    rollback: async () => statements.push("ROLLBACK"),
    release: () => statements.push("RELEASE"),
  };
  const repository = new LibraryRepository({ getConnection: async () => connection });
  const loan = await repository.reserveBook(8, { student_id: "CUT-26-1234", name: "Alex Reyes" });

  assert.equal(loan.loanNumber, "LIB-2026-TEST");
  assert.ok(statements.some((sql) => sql.includes("ORDER BY id LIMIT 1 FOR UPDATE")));
  assert.ok(statements.some((sql) => sql.includes("SET status = 'reserved'")));
  assert.ok(statements.includes("COMMIT"));
  assert.ok(!statements.includes("ROLLBACK"));
});

test("library account creation rejects invalid role or password input", async () => {
  const library = new LibraryService({ execute: async () => { throw new Error("Database should not be called for invalid input."); } });
  await assert.rejects(
    library.createLibrarian({
      username: "NEWLIB", name: "Library Staff", role: "registrar", password: "Weak",
    }, { id: 1, username: "ADMIN" }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
  await assert.rejects(
    library.createLibrarian({
      username: "NEWLIB", name: "Library Staff", role: "librarian",
    }, { id: 1, username: "ADMIN" }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
  await assert.rejects(
    library.createLibrarian({
      username: "NEWLIB", name: "Library Staff", role: "librarian", password: "Weak",
    }, { id: 1, username: "ADMIN" }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
});

test("librarian role cannot access administrator-only account management", async (context) => {
  const pool = {
    execute: async (query) => {
      assert.match(query, /FROM library_staff_sessions/);
      return [[{ id: 3, username: "LIB-STAFF", name: "Library Staff", role: "librarian" }], []];
    },
  };
  const app = express();
  app.use(libraryStaffRouter(pool));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/librarians`, {
    headers: { Cookie: "cu_library_staff=opaque-session" },
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Your library role cannot do this." });
});

test("library endpoints remain explicitly unavailable until a separate database is configured", async (context) => {
  const app = express();
  app.use(libraryStaffRouter(null));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/login`, { method: "POST" });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "The library service is not configured. Contact the library." });
});
