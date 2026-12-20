import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import express from "express";
import test from "node:test";
import { LibraryError } from "../backend/library/errors.mjs";
import { getOpenLibraryBookDetails, searchOpenLibraryBooks } from "../backend/library/open-library.mjs";
import { LibraryResourceRepository } from "../backend/library/resource-repository.mjs";
import { LibraryResourceService } from "../backend/library/resource-service.mjs";
import { libraryCatalogRouter, libraryStaffRouter } from "../backend/library/routes.mjs";
import { LibraryFileStorage } from "../backend/library/storage.mjs";
import { projectRoot } from "../backend/services/content-service.mjs";

test("resource filters reject invalid sort and file types before database access", async () => {
  const service = new LibraryResourceService({
    execute: async () => { throw new Error("Database should not be called for invalid filters."); },
  }, {});
  assert.throws(
    () => service.listResources({ sort: "title; DROP TABLE library_resources" }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
  assert.throws(
    () => service.listResources({ fileType: "exe" }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
});

test("resource uploads validate file signatures and keep stored files outside the public directory", async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cu-library-test-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const storage = new LibraryFileStorage(directory);
  const validTemp = path.join(directory, "incoming.upload");
  await writeFile(validTemp, Buffer.from("%PDF-1.7\nsample"));
  const stored = await storage.accept({
    path: validTemp,
    size: 15,
    originalname: "..\\study-guide.pdf",
    mimetype: "application/pdf",
  });
  assert.equal(stored.fileName, "study-guide.pdf");
  assert.equal((await readFile(storage.resolve(stored.storageKey))).toString("ascii", 0, 5), "%PDF-");
  await storage.remove(stored.storageKey);

  const invalidTemp = path.join(directory, "invalid.upload");
  await writeFile(invalidTemp, "not a PDF");
  await assert.rejects(
    storage.accept({
      path: invalidTemp,
      size: 9,
      originalname: "notes.pdf",
      mimetype: "application/pdf",
    }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
  await storage.discardTemporary({ path: invalidTemp });

  assert.throws(
    () => new LibraryFileStorage(path.join(projectRoot, "dist", "public-uploads")),
    /outside the application and public directories/,
  );
  assert.throws(
    () => new LibraryFileStorage(path.join(projectRoot, "frontend", "public", "uploads")),
    /outside the application and public directories/,
  );
});

test("public resource listings do not expose private storage keys", async () => {
  const pool = {
    execute: async (sql) => {
      if (sql.includes("COUNT(*)")) return [[{ total: 1 }], []];
      return [[{
        id: 8, title: "Study guide", description: "A useful study guide.",
        categoryId: 2, category: "Study Guides", subjectId: null, subjectCode: null,
        subject: null, author: "Library staff", tags: ["review"], fileName: "guide.pdf",
        storageKey: "11111111-1111-4111-8111-111111111111", mimeType: "application/pdf",
        fileSizeBytes: 1200, status: "published", viewCount: 0, downloadCount: 0,
      }], []];
    },
  };
  const result = await new LibraryResourceRepository(pool).listResources({});
  assert.equal(result.items[0].title, "Study guide");
  assert.equal("storageKey" in result.items[0], false);
  assert.deepEqual(result.items[0].tags, ["review"]);
});

test("librarian edits return published resources to review", async () => {
  const updates = [];
  const connection = {
    beginTransaction: async () => {},
    execute: async (sql, values) => {
      updates.push({ sql, values });
      if (sql.includes("SELECT id, status")) return [[{ id: 8, status: "published" }], []];
      return [{ affectedRows: 1 }, []];
    },
    commit: async () => {},
    rollback: async () => {},
    release: () => {},
  };
  const repository = new LibraryResourceRepository({ getConnection: async () => connection });
  const fields = {
    title: "Revised study guide",
    description: "An updated guide for course review.",
    categoryId: 2,
    subjectId: null,
    author: null,
    tags: [],
  };
  const result = await repository.updateResource(8, fields, { id: 3, username: "LIBRARIAN", role: "librarian" });
  assert.deepEqual(result, { updated: true, status: "pending_review" });
  const update = updates.find(({ sql }) => sql.includes("SET title ="));
  assert.equal(update.values[6], "pending_review");
});

test("librarians cannot publish resources or manage taxonomy", async (context) => {
  const pool = {
    execute: async () => [[{
      id: 3, username: "LIB-STAFF", name: "Library Staff", role: "librarian",
    }], []],
  };
  const app = express();
  app.use(express.json());
  app.use(libraryStaffRouter(pool));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  const headers = { Cookie: "cu_library_staff=opaque-session", "Content-Type": "application/json" };

  const publish = await fetch(`${url}/resources/1/status`, {
    method: "PATCH", headers, body: JSON.stringify({ status: "published" }),
  });
  assert.equal(publish.status, 403);
  const taxonomy = await fetch(`${url}/categories`, {
    method: "POST", headers, body: JSON.stringify({ name: "New category" }),
  });
  assert.equal(taxonomy.status, 403);
});

test("public catalog reports an unconfigured library database instead of returning sample data", async (context) => {
  const app = express();
  app.use(libraryCatalogRouter(null));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/resources`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "The library service is not configured. Contact the library." });
});

test("Open Library discovery returns safe external listings without claiming campus copies", async () => {
  const query = `open-library-test-${Date.now()}`;
  let requestUrl;
  const books = await searchOpenLibraryBooks(query, async (url, options) => {
    requestUrl = new URL(url);
    assert.match(options.headers["User-Agent"], /^Chupi University Library/);
    return {
      ok: true,
      json: async () => ({
        docs: [
          {
            key: "/works/OL123W",
            title: "Test Book",
            author_name: ["Test Author"],
            first_publish_year: 2001,
            cover_i: 12345,
            subject: ["Education"],
          },
          { key: "https://example.com/book", title: "Invalid record" },
        ],
      }),
    };
  });
  assert.equal(requestUrl.hostname, "openlibrary.org");
  assert.equal(requestUrl.searchParams.get("limit"), "24");
  assert.equal(books.length, 1);
  assert.deepEqual(books[0], {
    id: "openlibrary:/works/OL123W",
    title: "Test Book",
    author: "Test Author",
    genre: "Education",
    publicationYear: 2001,
    isbn: null,
    onlineUrl: null,
    externalUrl: "https://openlibrary.org/works/OL123W",
    coverUrl: "https://covers.openlibrary.org/b/id/12345-M.jpg",
    totalCopies: 0,
    availableCopies: 0,
    source: "openlibrary",
  });
});

test("Open Library detail records include descriptions without claiming campus availability", async () => {
  const workId = `OL${Date.now()}W`;
  const book = await getOpenLibraryBookDetails(workId, async (url) => {
    assert.equal(new URL(url).pathname, `/works/${workId}.json`);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        key: `/works/${workId}`,
        title: "Test research book",
        description: { value: "A useful description." },
        subjects: ["Education"],
        covers: [12345],
        first_publish_date: "Published in 2005",
      }),
    };
  });
  assert.equal(book.description, "A useful description.");
  assert.equal(book.genre, "Education");
  assert.equal(book.availableCopies, null);
  assert.equal(book.totalCopies, null);
  await assert.rejects(
    getOpenLibraryBookDetails("not-a-work-id", async () => { throw new Error("Fetch should not run."); }),
    (error) => error instanceof LibraryError && error.status === 400,
  );
});

test("book discovery endpoint remains available without the campus database", async (context) => {
  const app = express();
  app.use("/api/library", libraryCatalogRouter(null, async (search) => [{
    title: "Public Catalog Book",
    query: search,
  }]));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/library/discovery/books?search=public+catalog`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [{ title: "Public Catalog Book", query: "public catalog" }]);
});

test("the public books API returns its full unfiltered catalog", async (context) => {
  const app = express();
  app.use("/api/library", libraryCatalogRouter({
    execute: async (sql) => {
      assert.match(sql, /FROM library_books/);
      assert.doesNotMatch(sql, /\bWHERE\b/i);
      return [[{
        id: 1,
        title: "The Hobbit",
        author: "J. R. R. Tolkien",
        genre: "Fantasy",
        publicationYear: 1937,
        isbn: null,
        onlineUrl: null,
        description: null,
        totalCopies: 2,
        availableCopies: 2,
      }], []];
    },
  }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/library/books`);
  assert.equal(response.status, 200);
  const books = await response.json();
  assert.equal(books.length, 1);
  assert.equal(books[0].title, "The Hobbit");
  assert.equal(books[0].availableCopies, 2);
});
