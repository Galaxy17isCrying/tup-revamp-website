import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SiteLayout from "./SiteLayout";

class BookPageError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(path, method = "GET", body) {
  const response = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new BookPageError(response.status, data.error || "Unable to load this book.");
  return data;
}

function signInUrl(source, sourceId, action) {
  const next = new URLSearchParams({ source, id: sourceId, [action]: "1" });
  return `/student-access.html?next=${encodeURIComponent(`/library-book.html?${next}`)}`;
}

function clearActionQuery() {
  const url = new URL(window.location.href);
  url.searchParams.delete("save");
  url.searchParams.delete("rent");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

export default function LibraryBookDetailsPage({ content }) {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const source = params.get("source");
  const sourceId = params.get("id") || "";
  const intent = params.get("save") === "1" ? "save" : params.get("rent") === "1" ? "rent" : "";
  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rentFormOpen, setRentFormOpen] = useState(false);
  const [agreement, setAgreement] = useState(false);
  const [renting, setRenting] = useState(false);
  const [notice, setNotice] = useState("");
  const actionHandled = useRef(false);

  const loadSavedBooks = useCallback(async (active = () => true) => {
    try {
      const savedBooks = await request("/api/student/library/saved-books");
      if (!active()) return;
      setSignedIn(true);
      setSaved(savedBooks.some((item) => item.bookSource === source && String(item.sourceId) === sourceId));
    } catch (reason) {
      if (reason instanceof BookPageError && reason.status === 401) {
        setSignedIn(false);
        return;
      }
      if (active()) setError(reason.message);
    }
  }, [source, sourceId]);

  useEffect(() => {
    let active = true;
    if ((source !== "campus" && source !== "openlibrary")
      || (source === "campus" && !/^\d+$/.test(sourceId))
      || (source === "openlibrary" && !/^OL\d+W$/.test(sourceId))) {
      setError("This book link is invalid.");
      setLoading(false);
      return () => { active = false; };
    }

    const detailPath = source === "campus"
      ? `/api/library/books/${sourceId}`
      : `/api/library/discovery/books/${sourceId}`;
    request(detailPath).then((result) => {
      if (!active) return;
      const authorFromCatalog = params.get("author");
      setBook({
        ...result,
        author: result.author === "Author details are listed in the source catalog." && authorFromCatalog
          ? authorFromCatalog
          : result.author,
      });
    }).catch((reason) => {
      if (active) setError(reason.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    loadSavedBooks(() => active);
    return () => { active = false; };
  }, [loadSavedBooks, params, source, sourceId]);

  useEffect(() => {
    if (!signedIn || !book || !intent || actionHandled.current) return;
    actionHandled.current = true;
    clearActionQuery();
    if (intent === "rent" && source === "campus") {
      if (book.availableCopies > 0) setRentFormOpen(true);
      else setError("There are no available campus copies to reserve.");
      return;
    }
    if (intent === "save") saveBook();
  }, [book, intent, signedIn, source]);

  async function saveBook() {
    if (!book) return;
    if (!signedIn) {
      window.location.href = signInUrl(source, sourceId, "save");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await request("/api/student/library/saved-books", "POST", {
        source,
        sourceId,
        author: book.author,
      });
      setSaved(true);
      setNotice("Added to your saved books.");
    } catch (reason) {
      if (reason instanceof BookPageError && reason.status === 401) {
        window.location.href = signInUrl(source, sourceId, "save");
        return;
      }
      setError(reason.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeBook() {
    if (!book) return;
    setSaving(true);
    setError("");
    try {
      await request(`/api/student/library/saved-books/${source}/${encodeURIComponent(sourceId)}`, "DELETE");
      setSaved(false);
      setNotice("Removed from your saved books.");
    } catch (reason) {
      setError(reason.message);
    } finally {
      setSaving(false);
    }
  }

  async function rentBook(event) {
    event.preventDefault();
    if (!book || !agreement) return;
    setRenting(true);
    setError("");
    try {
      const loan = await request("/api/student/library/loans", "POST", { bookId: book.id });
      setRentFormOpen(false);
      setAgreement(false);
      setNotice(`Reservation ${loan.loanNumber} confirmed. Pick up by ${String(loan.dueDate).slice(0, 10)}.`);
    } catch (reason) {
      if (reason instanceof BookPageError && reason.status === 401) {
        window.location.href = signInUrl(source, sourceId, "rent");
        return;
      }
      setError(reason.message);
    } finally {
      setRenting(false);
    }
  }

  const external = source === "openlibrary";
  const coverUrl = book?.coverUrl || (book?.coverId
    ? `https://covers.openlibrary.org/b/id/${book.coverId}-L.jpg`
    : null);

  return (
    <SiteLayout data={content}>
      <main className="wrap library-book-detail-page">
        <a className="library-back-link" href="/library.html">← Back to the bookshelf</a>
        {loading && <p className="panel soon" role="status">Loading book details...</p>}
        {!loading && error && !book && <p className="err" role="alert">{error}</p>}
        {!loading && book && (
          <>
            <header className="library-detail-heading">
              <p className="library-kicker">{external ? "OPEN LIBRARY DISCOVERY" : "CAMPUS LIBRARY CATALOG"}</p>
              <h1>{book.title}</h1>
              <p>{book.author}</p>
            </header>
            <section className="library-detail-card" aria-labelledby="book-details-title">
              <div className="library-detail-cover">
                {coverUrl
                  ? <img src={coverUrl} alt={`Cover of ${book.title}`} />
                  : <div aria-hidden="true"><span>{book.title.slice(0, 1).toUpperCase()}</span><small>{book.genre}</small></div>}
              </div>
              <div className="library-detail-content">
                <h2 id="book-details-title">Book details</h2>
                <dl className="library-detail-facts">
                  <div><dt>Author</dt><dd>{book.author}</dd></div>
                  <div><dt>Genre / subject</dt><dd>{book.genre || "Not listed"}</dd></div>
                  <div><dt>Publication year</dt><dd>{book.publicationYear || "Not listed"}</dd></div>
                  {book.isbn && <div><dt>ISBN</dt><dd>{book.isbn}</dd></div>}
                  <div><dt>Availability</dt><dd>{external
                    ? "External catalog listing; campus availability is not provided."
                    : `${book.availableCopies} of ${book.totalCopies} campus copies available`}</dd></div>
                </dl>
                <section className="library-detail-description" aria-labelledby="book-description-title">
                  <h3 id="book-description-title">Description</h3>
                  <p>{book.description || "A description is not available for this catalog record."}</p>
                </section>
                {error && <p className="err" role="alert">{error}</p>}
                {notice && <p className="snote ok" role="status">{notice}</p>}
                <div className="library-detail-actions">
                  {saved
                    ? <button className="ghost mini" type="button" disabled={saving} onClick={removeBook}>{saving ? "Updating..." : "Remove from my list"}</button>
                    : <button className="primary" type="button" disabled={saving} onClick={saveBook}>{saving ? "Saving..." : signedIn ? "Save to my list" : "Sign in to save to my list"}</button>}
                  {!external && (book.availableCopies > 0
                    ? <button className="primary library-rent-button" type="button" onClick={() => signedIn ? setRentFormOpen(true) : window.location.assign(signInUrl(source, sourceId, "rent"))}>
                      {signedIn ? "Rent / reserve this book" : "Sign in to rent"}
                    </button>
                    : <span className="library-stock unavailable">No campus copies are currently available.</span>)}
                  {!external && book.onlineUrl && /^https:\/\//i.test(book.onlineUrl)
                    && <a className="library-source-link" href={book.onlineUrl} target="_blank" rel="noopener noreferrer">Open online copy ↗</a>}
                  {external && <p className="library-discovery-note">External listings cannot be rented through the campus library. Check the source catalog for its access options.</p>}
                  {external && <a className="library-source-link" href={book.externalUrl} target="_blank" rel="noopener noreferrer">Open source catalog ↗</a>}
                  {signedIn && <a className="library-my-books-link" href="/library.html?view=saved-books">My saved books</a>}
                </div>
              </div>
            </section>
            {rentFormOpen && (
              <form className="library-rent-confirmation panel" onSubmit={rentBook}>
                <h2>Confirm your 14-day loan</h2>
                <p>Your student account will be attached to this reservation. The loan number and due date will be available in My Library.</p>
                <div className="library-late-return-notice" role="note">
                  <strong>Late returns may have penalties</strong>
                  <p>Late returns may result in penalties or temporary borrowing restrictions under university library policy. Contact a librarian for the applicable policy details.</p>
                </div>
                <label className="library-reservation-agreement">
                  <input type="checkbox" required checked={agreement} onChange={(event) => setAgreement(event.target.checked)} />
                  <span>I agree to return this book by its due date and understand the late-return notice.</span>
                </label>
                <div className="library-reservation-actions">
                  <button className="primary" type="submit" disabled={!agreement || renting}>{renting ? "Submitting..." : "Confirm rent / reservation"}</button>
                  <button className="ghost mini" type="button" disabled={renting} onClick={() => setRentFormOpen(false)}>Cancel</button>
                </div>
              </form>
            )}
          </>
        )}
      </main>
    </SiteLayout>
  );
}
