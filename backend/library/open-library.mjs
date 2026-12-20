import { LibraryError } from "./errors.mjs";

const cache = new Map();
const pending = new Map();
const detailCache = new Map();
const detailPending = new Map();
const cacheTtlMs = 10 * 60 * 1000;
const cacheLimit = 50;
let upstreamQueue = Promise.resolve();
let lastRequestAt = 0;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function fetchOpenLibrary(url, fetchImpl) {
  const operation = upstreamQueue.then(async () => {
    const delay = Math.max(0, 1000 - (Date.now() - lastRequestAt));
    if (delay) await wait(delay);
    lastRequestAt = Date.now();

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const contact = process.env.OPEN_LIBRARY_CONTACT_EMAIL?.trim();
      const userAgent = contact
        ? `Chupi University Library (contact: ${contact})`
        : "Chupi University Library";
      return await fetchImpl(url, {
        headers: { Accept: "application/json", "User-Agent": userAgent },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
  });
  upstreamQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

function mapBook(document) {
  if (typeof document.key !== "string" || !/^\/works\/OL\d+W$/.test(document.key)
    || typeof document.title !== "string" || !document.title.trim()) return null;

  const author = Array.isArray(document.author_name)
    ? document.author_name.filter((name) => typeof name === "string").slice(0, 3).join(", ").slice(0, 160)
    : "";
  const subjects = Array.isArray(document.subject)
    ? document.subject.filter((subject) => typeof subject === "string")
    : [];
  const publicationYear = Number.isInteger(document.first_publish_year)
    && document.first_publish_year >= 1000
    && document.first_publish_year <= new Date().getFullYear()
    ? document.first_publish_year
    : null;
  const coverId = Number.isSafeInteger(document.cover_i) && document.cover_i > 0 ? document.cover_i : null;

  return {
    id: `openlibrary:${document.key}`,
    title: document.title.trim().slice(0, 200),
    author: author || "Author not listed",
    genre: (subjects[0] || "Uncategorized").slice(0, 60),
    publicationYear,
    isbn: Array.isArray(document.isbn) ? document.isbn.find((isbn) => typeof isbn === "string") || null : null,
    onlineUrl: null,
    externalUrl: `https://openlibrary.org${document.key}`,
    coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null,
    totalCopies: 0,
    availableCopies: 0,
    source: "openlibrary",
  };
}

export async function searchOpenLibraryBooks(search = "", fetchImpl = fetch) {
  const query = typeof search === "string" ? search.trim().replace(/\s+/g, " ").slice(0, 100) : "";
  const cacheKey = query.toLocaleLowerCase();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.books;
  if (pending.has(cacheKey)) return pending.get(cacheKey);

  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", query || "subject:fiction");
  url.searchParams.set("fields", "key,title,author_name,first_publish_year,cover_i,subject,isbn");
  url.searchParams.set("limit", "24");

  const operation = (async () => {
    let response;
    try {
      response = await fetchOpenLibrary(url, fetchImpl);
    } catch {
      throw new LibraryError(502, "Open Library book discovery is temporarily unavailable.");
    }
    if (!response.ok) throw new LibraryError(502, "Open Library book discovery is temporarily unavailable.");
    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new LibraryError(502, "Open Library returned an invalid book catalog response.");
    }
    if (!Array.isArray(payload?.docs)) {
      throw new LibraryError(502, "Open Library returned an invalid book catalog response.");
    }

    const books = payload.docs.map(mapBook).filter(Boolean);
    if (cache.size >= cacheLimit) cache.delete(cache.keys().next().value);
    cache.set(cacheKey, { books, expiresAt: Date.now() + cacheTtlMs });
    return books;
  })().finally(() => pending.delete(cacheKey));

  pending.set(cacheKey, operation);
  return operation;
}

export async function getOpenLibraryBookDetails(workId, fetchImpl = fetch) {
  if (typeof workId !== "string" || !/^OL\d+W$/.test(workId)) {
    throw new LibraryError(400, "Choose a valid Open Library book.");
  }
  const cached = detailCache.get(workId);
  if (cached && cached.expiresAt > Date.now()) return cached.book;
  if (detailPending.has(workId)) return detailPending.get(workId);

  const operation = (async () => {
    let response;
    try {
      response = await fetchOpenLibrary(new URL(`https://openlibrary.org/works/${workId}.json`), fetchImpl);
    } catch {
      throw new LibraryError(502, "Open Library book details are temporarily unavailable.");
    }
    if (response.status === 404) throw new LibraryError(404, "This Open Library book record was not found.");
    if (!response.ok) throw new LibraryError(502, "Open Library book details are temporarily unavailable.");

    let record;
    try {
      record = await response.json();
    } catch {
      throw new LibraryError(502, "Open Library returned invalid book details.");
    }
    if (record?.key !== `/works/${workId}` || typeof record.title !== "string" || !record.title.trim()) {
      throw new LibraryError(502, "Open Library returned invalid book details.");
    }

    const description = typeof record.description === "string"
      ? record.description
      : typeof record.description?.value === "string"
        ? record.description.value
        : "";
    const subject = Array.isArray(record.subjects)
      ? record.subjects.find((item) => typeof item === "string")
      : null;
    const publicationYear = typeof record.first_publish_date === "string"
      ? Number(record.first_publish_date.match(/\b\d{4}\b/)?.[0])
      : null;
    const coverId = Array.isArray(record.covers)
      ? record.covers.find((id) => Number.isSafeInteger(id) && id > 0) || null
      : null;
    const book = {
      id: `openlibrary:/works/${workId}`,
      sourceId: workId,
      source: "openlibrary",
      title: record.title.trim().slice(0, 200),
      author: "Author details are listed in the source catalog.",
      genre: (subject || "Uncategorized").slice(0, 120),
      publicationYear: Number.isInteger(publicationYear) && publicationYear >= 1000 && publicationYear <= new Date().getFullYear()
        ? publicationYear
        : null,
      isbn: null,
      description: description.trim().slice(0, 4000),
      coverId,
      coverUrl: coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : null,
      externalUrl: `https://openlibrary.org/works/${workId}`,
      totalCopies: null,
      availableCopies: null,
    };
    if (detailCache.size >= cacheLimit) detailCache.delete(detailCache.keys().next().value);
    detailCache.set(workId, { book, expiresAt: Date.now() + cacheTtlMs });
    return book;
  })().finally(() => detailPending.delete(workId));

  detailPending.set(workId, operation);
  return operation;
}
