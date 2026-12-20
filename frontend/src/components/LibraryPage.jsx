import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ResourceCard } from "./library/ResourceCard";

const TABS = [
  ["discover", "Discover"],
  ["resources", "Learning resources"],
  ["books", "Books"],
  ["web", "Search the web"],
  ["mine", "My library"],
];
const MODES = [["physical", "Physical copies"], ["online", "Online copies"], ["discovery", "Open Library"]];
const WEB_SOURCES = [
  ["scholar", "Google Scholar", (query) => `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`],
  ["books", "Google Books", (query) => `https://www.google.com/search?tbm=bks&q=${encodeURIComponent(query)}`],
  ["worldcat", "WorldCat", (query) => `https://search.worldcat.org/search?q=${encodeURIComponent(query)}`],
];
const day = (value) => value ? String(value).slice(0, 10) : "—";

class LibraryRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(base, path, method = "GET", body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new LibraryRequestError(response.status, data.error || "The library request failed.");
  return data;
}

function resourcePath(query) {
  const params = new URLSearchParams(query);
  return `/resources?${params}`;
}

function bookDetailsUrl(book) {
  const source = book.source || book.bookSource || "campus";
  const sourceId = book.sourceId || (source === "openlibrary" ? String(book.id).split("/").pop() : book.id);
  const params = new URLSearchParams({ source, id: String(sourceId) });
  if (book.author) params.set("author", book.author);
  return `/library-book.html?${params}`;
}

export default function LibraryPage({ showEntryIntro = false }) {
  const savedBooksRequested = new URLSearchParams(window.location.search).get("view") === "saved-books";
  const [tab, setTab] = useState(savedBooksRequested ? "mine" : "discover");
  const [books, setBooks] = useState([]);
  const [discoveryBooks, setDiscoveryBooks] = useState([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [discoveryError, setDiscoveryError] = useState("");
  const [categories, setCategories] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [newest, setNewest] = useState([]);
  const [recommendations, setRecommendations] = useState([]);
  const [recent, setRecent] = useState([]);
  const [favorites, setFavorites] = useState([]);
  const [progressItems, setProgressItems] = useState([]);
  const [collections, setCollections] = useState([]);
  const [loans, setLoans] = useState([]);
  const [savedBooks, setSavedBooks] = useState([]);
  const [resourceRows, setResourceRows] = useState([]);
  const [resourceTotal, setResourceTotal] = useState(0);
  const [resourcePage, setResourcePage] = useState(1);
  const [resourceSearch, setResourceSearch] = useState("");
  const [bookSearch, setBookSearch] = useState("");
  const [webSearch, setWebSearch] = useState("");
  const [genre, setGenre] = useState("");
  const [year, setYear] = useState("");
  const [letter, setLetter] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [fileType, setFileType] = useState("");
  const [sort, setSort] = useState("newest");
  const [bookMode, setBookMode] = useState("physical");
  const [webSource, setWebSource] = useState("scholar");
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [resourceLoading, setResourceLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyBook, setBusyBook] = useState(null);
  const [myView, setMyView] = useState(savedBooksRequested ? "books" : "favorites");
  const [selectedCollection, setSelectedCollection] = useState("");
  const [collectionItems, setCollectionItems] = useState([]);
  const [collectionName, setCollectionName] = useState("");
  const [preview, setPreview] = useState(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [savingProgress, setSavingProgress] = useState(false);
  const previewRef = useRef(null);
  const reservationRef = useRef(null);
  const [reservationBook, setReservationBook] = useState(null);
  const [reservationAgreed, setReservationAgreed] = useState(false);
  const [pendingReservationId, setPendingReservationId] = useState(() => new URLSearchParams(window.location.search).get("reserve") || "");
  const [submittingReservation, setSubmittingReservation] = useState(false);

  const loadStudentData = useCallback(async () => {
    try {
      const studentLoans = await request("/api/student/library", "/loans");
      setSignedIn(true);
      setLoans(studentLoans);
      const [studentRecommendations, studentRecent, studentFavorites, studentProgress, studentCollections, studentSavedBooks] = await Promise.all([
        request("/api/student/library", "/recommendations"),
        request("/api/student/library", "/resources/recent"),
        request("/api/student/library", "/resources/favorites"),
        request("/api/student/library", "/resources/progress"),
        request("/api/student/library", "/collections"),
        request("/api/student/library", "/saved-books"),
      ]);
      setRecommendations(studentRecommendations);
      setRecent(studentRecent);
      setFavorites(studentFavorites);
      setProgressItems(studentProgress);
      setCollections(studentCollections);
      setSavedBooks(studentSavedBooks);
      setSelectedCollection((current) => current || String(studentCollections[0]?.id || ""));
    } catch (reason) {
      if (reason instanceof LibraryRequestError && reason.status === 401) {
        setSignedIn(false);
        setLoans([]);
        setSavedBooks([]);
        setRecommendations([]);
        setRecent([]);
        setFavorites([]);
        setProgressItems([]);
        setCollections([]);
        setSelectedCollection("");
        return;
      }
      throw reason;
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.allSettled([
        request("/api/library", "/books"),
        request("/api/library", "/categories"),
        request("/api/library", "/subjects"),
        request("/api/library", resourcePath({ sort: "newest", page: "1", pageSize: "6" })),
        request("/api/library", resourcePath({ sort: "popular", page: "1", pageSize: "6" })),
      ]);
      const [catalog, categoryList, subjectList, latest, trending] = results;
      if (catalog.status === "fulfilled") {
        setBooks(catalog.value);
      } else {
        setBooks([]);
        setBookMode("discovery");
      }
      setCategories(categoryList.status === "fulfilled" ? categoryList.value : []);
      setSubjects(subjectList.status === "fulfilled" ? subjectList.value : []);
      setNewest(latest.status === "fulfilled" ? latest.value.items : []);
      setResourceTotal(latest.status === "fulfilled" ? latest.value.total : 0);
      setRecommendations(trending.status === "fulfilled" ? trending.value.items : []);
      const failedRequest = results.find((result) => result.status === "rejected");
      if (failedRequest) setError(failedRequest.reason.message);
      await loadStudentData();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setLoading(false);
    }
  }, [loadStudentData]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setDiscoveryLoading(true);
      setDiscoveryError("");
      const params = new URLSearchParams();
      if (bookSearch.trim()) params.set("search", bookSearch.trim());
      request("/api/library", `/discovery/books?${params}`).then((result) => {
        if (active) setDiscoveryBooks(result);
      }).catch((reason) => {
        if (active) setDiscoveryError(reason.message);
      }).finally(() => {
        if (active) setDiscoveryLoading(false);
      });
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [bookSearch]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setResourceLoading(true);
      const query = {
        search: resourceSearch,
        categoryId,
        subjectId,
        fileType,
        sort,
        page: String(resourcePage),
        pageSize: "24",
      };
      request("/api/library", resourcePath(query)).then((result) => {
        if (!active) return;
        setResourceRows((previous) => resourcePage === 1 ? result.items : [...previous, ...result.items]);
        setResourceTotal(result.total);
      }).catch((reason) => {
        if (active) setError(reason.message);
      }).finally(() => {
        if (active) setResourceLoading(false);
      });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [resourceSearch, categoryId, subjectId, fileType, sort, resourcePage]);

  useEffect(() => {
    const dialog = previewRef.current;
    if (!dialog) return;
    if (preview && !dialog.open) dialog.showModal();
    if (!preview && dialog.open) dialog.close();
  }, [preview]);

  useEffect(() => {
    const dialog = reservationRef.current;
    if (!dialog) return;
    if (reservationBook && !dialog.open) dialog.showModal();
    if (!reservationBook && dialog.open) dialog.close();
  }, [reservationBook]);

  useEffect(() => {
    if (!pendingReservationId || !signedIn) return;
    if (!books.length) {
      if (!loading) {
        setError("The campus book catalog is unavailable. You can still browse Open Library, but external books cannot be reserved.");
        setPendingReservationId("");
      }
      return;
    }
    const book = books.find((item) => String(item.id) === pendingReservationId);
    setPendingReservationId("");
    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.delete("reserve");
    window.history.replaceState(null, "", `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`);
    if (!book) {
      setError("That book could not be found in the campus catalog.");
      return;
    }
    if (!book.availableCopies) {
      setError(`No physical copies of "${book.title}" are currently available.`);
      return;
    }
    setReservationAgreed(false);
    setReservationBook(book);
  }, [books, loading, pendingReservationId, signedIn]);

  useEffect(() => {
    if (!selectedCollection) {
      setCollectionItems([]);
      return;
    }
    let active = true;
    request("/api/student/library", `/collections/${selectedCollection}`).then((collection) => {
      if (active) setCollectionItems(collection.items);
    }).catch((reason) => {
      if (active && !(reason instanceof LibraryRequestError && reason.status === 401)) setError(reason.message);
    });
    return () => { active = false; };
  }, [selectedCollection, collections]);

  const booksForMode = bookMode === "discovery" ? discoveryBooks : books;
  const genres = useMemo(() => [...new Set(booksForMode.map((book) => book.genre))].sort(), [booksForMode]);
  const years = useMemo(() => [...new Set(booksForMode.map((book) => book.publicationYear).filter(Boolean))].sort((a, b) => b - a), [booksForMode]);
  const letters = useMemo(() => [...new Set(booksForMode.map((book) => book.title.trim().charAt(0).toUpperCase()))]
    .filter((value) => /^[A-Z]$/.test(value)).sort(), [booksForMode]);
  const visibleBooks = useMemo(() => {
    const filtered = booksForMode.filter((book) => {
    const query = bookSearch.trim().toLocaleLowerCase();
    const hasOnlineCopy = book.onlineUrl && /^https:\/\//i.test(book.onlineUrl);
    const matchesSearch = bookMode === "discovery" || !query || `${book.title} ${book.author} ${book.isbn || ""}`.toLocaleLowerCase().includes(query);
    return (bookMode === "discovery" || bookMode === "physical" || hasOnlineCopy) && matchesSearch
      && (!genre || book.genre === genre)
      && (!year || String(book.publicationYear) === year)
      && (!letter || book.title.trim().charAt(0).toUpperCase() === letter);
    });
    return bookMode === "discovery" ? filtered.sort((first, second) => first.title.localeCompare(second.title)) : filtered;
  }, [booksForMode, bookMode, genre, letter, bookSearch, year]);
  const dashboardBooks = books.length ? books : discoveryBooks;
  const dashboardUsesDiscovery = books.length === 0;
  const shelfGroups = useMemo(() => {
    const groups = new Map();
    for (const book of visibleBooks) {
      const initial = book.title.trim().charAt(0).toUpperCase() || "#";
      if (!groups.has(initial)) groups.set(initial, []);
      groups.get(initial).push(book);
    }
    return [...groups].map(([initial, titles]) => ({ initial, titles }));
  }, [visibleBooks]);
  const favoriteIds = useMemo(() => new Set(favorites.map((resource) => resource.id)), [favorites]);
  const progressById = useMemo(() => new Map(progressItems.map((resource) => [resource.id, resource.progress])), [progressItems]);
  const personalItems = myView === "recent" ? recent
    : myView === "progress" ? progressItems
      : myView === "collection" ? collectionItems
        : myView === "books" ? savedBooks
        : favorites;

  const resetResourcePage = (change) => {
    setResourcePage(1);
    change();
  };
  const refreshPersonal = async () => {
    await loadStudentData();
  };
  const saveFavorite = async (resource) => {
    const nextFavorite = !favoriteIds.has(resource.id);
    setError("");
    try {
      await request("/api/student/library", `/resources/${resource.id}/favorite`, "PATCH", { favorite: nextFavorite });
      await refreshPersonal();
      setNotice(nextFavorite ? "Resource saved to your library." : "Resource removed from saved items.");
    } catch (reason) {
      setError(reason.message);
    }
  };
  const removeSavedBook = async (book) => {
    const source = book.bookSource;
    const sourceId = book.sourceId;
    try {
      await request("/api/student/library", `/saved-books/${source}/${encodeURIComponent(sourceId)}`, "DELETE");
      setSavedBooks((current) => current.filter((item) => item.bookSource !== source || String(item.sourceId) !== String(sourceId)));
      setNotice("Book removed from your list.");
    } catch (reason) {
      setError(reason.message);
    }
  };
  const downloadResource = async (resource) => {
    setError("");
    try {
      const response = await fetch(`/api/library/resources/${resource.id}/download`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new LibraryRequestError(response.status, data.error || "Unable to download this resource.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = resource.fileName;
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Download started.");
      if (signedIn) await refreshPersonal();
    } catch (reason) {
      setError(reason.message);
    }
  };
  const addToCollection = async (resource) => {
    if (!selectedCollection) return;
    setError("");
    try {
      await request("/api/student/library", `/collections/${selectedCollection}/resources`, "POST", { resourceId: resource.id });
      const collection = await request("/api/student/library", `/collections/${selectedCollection}`);
      setCollectionItems(collection.items);
      setNotice(`Added to ${collection.name}.`);
    } catch (reason) {
      setError(reason.message);
    }
  };
  const reserve = async (book) => {
    if (!book.availableCopies) return;
    if (!signedIn) {
      window.location.href = `/student-access.html?next=${encodeURIComponent(`/library.html?reserve=${book.id}`)}`;
      return;
    }
    setReservationAgreed(false);
    setReservationBook(book);
  };
  const confirmReservation = async (event) => {
    event.preventDefault();
    if (!reservationBook || !reservationAgreed) return;
    setBusyBook(reservationBook.id);
    setError("");
    setNotice("");
    setSubmittingReservation(true);
    try {
      const loan = await request("/api/student/library", "/loans", "POST", { bookId: reservationBook.id });
      setNotice(`Reservation ${loan.loanNumber} confirmed. Pick it up from the library by ${day(loan.dueDate)}.`);
      setReservationBook(null);
      await loadOverview();
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusyBook(null);
      setSubmittingReservation(false);
    }
  };
  const cancel = async (loan) => {
    setError("");
    try {
      await request("/api/student/library", `/loans/${loan.id}`, "DELETE");
      setNotice(`Reservation ${loan.loanNumber} cancelled.`);
      await loadOverview();
    } catch (reason) {
      setError(reason.message);
    }
  };
  const createCollection = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const result = await request("/api/student/library", "/collections", "POST", { name: collectionName });
      setCollectionName("");
      await refreshPersonal();
      setSelectedCollection(String(result.id));
      setMyView("collection");
      setNotice("Your collection was created.");
    } catch (reason) {
      setError(reason.message);
    }
  };
  const deleteCollection = async () => {
    if (!selectedCollection) return;
    const current = collections.find((collection) => String(collection.id) === selectedCollection);
    if (!current || !window.confirm(`Delete the "${current.name}" collection?`)) return;
    try {
      await request("/api/student/library", `/collections/${selectedCollection}`, "DELETE");
      await refreshPersonal();
      setSelectedCollection("");
      setNotice("Collection deleted.");
    } catch (reason) {
      setError(reason.message);
    }
  };
  const removeFromCollection = async (resource) => {
    try {
      await request("/api/student/library", `/collections/${selectedCollection}/resources/${resource.id}`, "DELETE");
      setCollectionItems((items) => items.filter((item) => item.id !== resource.id));
      setNotice("Resource removed from the collection.");
    } catch (reason) {
      setError(reason.message);
    }
  };
  const openPreview = (resource) => {
    setPreview(resource);
    setPreviewProgress(progressById.get(resource.id) || 0);
  };
  const saveProgress = async () => {
    if (!preview) return;
    setSavingProgress(true);
    setError("");
    try {
      await request("/api/student/library", `/resources/${preview.id}/progress`, "PATCH", { progress: Number(previewProgress) });
      await refreshPersonal();
      setNotice("Reading progress saved.");
    } catch (reason) {
      setError(reason.message);
    } finally {
      setSavingProgress(false);
    }
  };
  const searchTag = (tag) => {
    setResourceSearch(tag);
    setCategoryId("");
    setSubjectId("");
    setFileType("");
    setResourcePage(1);
    setTab("resources");
  };
  const webSearchUrl = webSearch.trim()
    ? WEB_SOURCES.find(([key]) => key === webSource)?.[2](webSearch.trim())
    : "";
  const reservationSignInUrl = (book) => `/student-access.html?next=${encodeURIComponent(`/library.html?reserve=${book.id}`)}`;
  const resourceCard = (resource, extra = {}) => (
    <ResourceCard
      key={resource.id}
      resource={resource}
      signedIn={signedIn}
      favorite={favoriteIds.has(resource.id)}
      progress={progressById.get(resource.id) || resource.progress || 0}
      collections={collections}
      selectedCollection={selectedCollection}
      onCollectionChange={setSelectedCollection}
      onFavorite={saveFavorite}
      onDownload={downloadResource}
      onAddToCollection={addToCollection}
      onPreview={openPreview}
      onTagClick={searchTag}
      {...extra}
    />
  );
  const resourceGrid = (items, emptyMessage) => items.length
    ? <div className="library-resource-grid">{items.map((resource) => resourceCard(resource))}</div>
    : <p className="panel soon">{emptyMessage}</p>;

  return (
    <section className="library-page" aria-labelledby="library-title">
      {showEntryIntro ? (
        <header className="library-entry-intro">
          <div className="library-entry-copy">
            <p className="library-kicker">CODING UNIVERSITY · MANILA</p>
            <h1 id="library-title"><span>Welcome to the</span> Library</h1>
            <p>A quiet place to discover books, explore course materials, and follow your curiosity.</p>
          </div>
          <div className="library-entry-actions">
            <button className="primary" type="button" onClick={() => setTab("books")}>Explore the books</button>
            <button className="ghost mini" type="button" onClick={() => setTab("resources")}>Browse learning resources</button>
            {!signedIn && <a href="/student-access.html?next=/library.html">Student sign in</a>}
          </div>
        </header>
      ) : (
        <header className="library-welcome">
          <div>
            <p className="library-kicker">YOUR CAMPUS LEARNING HUB</p>
            <h2 id="library-title">A good place to start learning.</h2>
            <p>Browse course materials, discover books, and keep your study resources together.</p>
            <div className="library-welcome-actions">
              <button type="button" className="primary" onClick={() => setTab("resources")}>Explore resources</button>
              <button type="button" className="ghost mini" onClick={() => setTab("books")}>Browse books</button>
            </div>
          </div>
          <div className="library-welcome-stat" aria-label={`${resourceTotal} published resources`}>
            <span>{resourceTotal}</span><small>published resources</small>
          </div>
        </header>
      )}

      <nav className="library-tabs" aria-label="Library sections">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>
      {error && <p className="err" role="alert">{error}</p>}
      {notice && <p className="snote ok" role="status">{notice}</p>}
      {loading && <p className="panel soon" role="status">Loading the library collection...</p>}

      {!loading && tab === "discover" && (
        <div className="library-dashboard">
          <section aria-labelledby="library-featured-books">
            <div className="sec-head">
              <div>
                <h2 id="library-featured-books">{dashboardUsesDiscovery ? "Books to discover" : "Books in the collection"}</h2>
                <p className="muted">{dashboardUsesDiscovery
                  ? `${dashboardBooks.length} titles from Open Library · external listings`
                  : `${books.length} titles from the campus catalog`}</p>
              </div>
              <button className="linkbtn" type="button" onClick={() => setTab("books")}>Browse the bookshelf</button>
            </div>
            {dashboardBooks.length === 0
              ? <p className="panel soon">{dashboardUsesDiscovery
                ? discoveryLoading ? "Loading books from Open Library..." : discoveryError || "No books are available to show right now."
                : "There are no books in the campus catalog yet."}</p>
              : (
              <div className="library-featured-books">
                {dashboardBooks.slice(0, 8).map((book) => (
                  <article className="library-featured-book" key={book.id}>
                    <p className="library-book-meta">{dashboardUsesDiscovery ? "OPEN LIBRARY · EXTERNAL" : `${book.genre} · ${book.publicationYear || "Year unavailable"}`}</p>
                    <h3><a href={bookDetailsUrl(book)}>{book.title}</a></h3>
                    <p className="muted">{book.author}</p>
                    {dashboardUsesDiscovery
                      ? <span className="library-discovery-note">Campus availability is not provided.</span>
                      : <span className={book.availableCopies ? "library-stock" : "library-stock unavailable"}>
                        {book.availableCopies} of {book.totalCopies} physical copies available
                      </span>}
                    <div className="library-featured-book-actions">
                      <a href={bookDetailsUrl(book)}>View details</a>
                      {!dashboardUsesDiscovery && book.onlineUrl && /^https:\/\//i.test(book.onlineUrl) && <a href={book.onlineUrl} target="_blank" rel="noopener noreferrer">Open online copy ↗</a>}
                      {!dashboardUsesDiscovery && (book.availableCopies === 0
                        ? <span className="muted">Currently unavailable</span>
                        : signedIn
                          ? <button className="primary library-reserve" type="button" disabled={busyBook === book.id} onClick={() => reserve(book)}>
                            {busyBook === book.id ? "Reserving..." : "Reserve a copy"}
                          </button>
                          : <a className="library-featured-signin" href={reservationSignInUrl(book)}>Sign in to reserve</a>)}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          <section aria-labelledby="library-categories-title">
            <div className="sec-head"><h2 id="library-categories-title">Browse by category</h2><button className="linkbtn" type="button" onClick={() => setTab("resources")}>All resources</button></div>
            {categories.length === 0
              ? <p className="panel soon">Categories will appear when the library team adds learning materials.</p>
              : <div className="library-category-grid">{categories.map((category) => (
                <button className="library-category-card" key={category.id} type="button" onClick={() => {
                  setResourceSearch("");
                  setCategoryId(String(category.id));
                  setSubjectId("");
                  setFileType("");
                  setSort("newest");
                  setTab("resources");
                  setResourcePage(1);
                }}>
                  <span aria-hidden="true">▤</span><b>{category.name}</b>
                  {category.description && <small>{category.description}</small>}
                  <span className="library-category-link">Explore category</span>
                </button>
              ))}</div>}
          </section>
          <section aria-labelledby="library-recently-added">
            <div className="sec-head"><h2 id="library-recently-added">Recently added</h2><button className="linkbtn" type="button" onClick={() => { setSort("newest"); setResourcePage(1); setTab("resources"); }}>View all</button></div>
            {resourceGrid(newest, "New learning resources will appear here when published.")}
          </section>
          <section aria-labelledby="library-recommended">
            <div className="sec-head"><h2 id="library-recommended">{signedIn ? "Recommended for you" : "Popular resources"}</h2><button className="linkbtn" type="button" onClick={() => { setSort("popular"); setResourcePage(1); setTab("resources"); }}>Explore more</button></div>
            {resourceGrid(recommendations, "Recommendations appear as the library grows.")}
          </section>
          {signedIn && recent.length > 0 && (
            <section aria-labelledby="library-recently-viewed">
              <div className="sec-head"><h2 id="library-recently-viewed">Recently accessed</h2><button className="linkbtn" type="button" onClick={() => { setMyView("recent"); setTab("mine"); }}>See your history</button></div>
              {resourceGrid(recent.slice(0, 3), "Your recent resources will appear here.")}
            </section>
          )}
          {signedIn && favorites.length > 0 && (
            <section aria-labelledby="library-saved">
              <div className="sec-head"><h2 id="library-saved">Saved for later</h2><button className="linkbtn" type="button" onClick={() => { setMyView("favorites"); setTab("mine"); }}>Open saved items</button></div>
              {resourceGrid(favorites.slice(0, 3), "Save a resource to find it quickly later.")}
            </section>
          )}
        </div>
      )}

      {!loading && tab === "resources" && (
        <section className="library-browse" aria-labelledby="library-resources-title">
          <div className="sec-head"><div><h2 id="library-resources-title">Learning resources</h2><p className="muted">{resourceTotal} published {resourceTotal === 1 ? "resource" : "resources"}</p></div></div>
          <div className="library-controls">
            <label className="library-search">Search materials
              <input type="search" value={resourceSearch} onChange={(event) => resetResourcePage(() => setResourceSearch(event.target.value))} placeholder="Title, subject, author, or keyword" />
            </label>
            <label>Category
              <select value={categoryId} onChange={(event) => resetResourcePage(() => setCategoryId(event.target.value))}>
                <option value="">All categories</option>
                {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Subject
              <select value={subjectId} onChange={(event) => resetResourcePage(() => setSubjectId(event.target.value))}>
                <option value="">All subjects</option>
                {subjects.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
              </select>
            </label>
            <label>File type
              <select value={fileType} onChange={(event) => resetResourcePage(() => setFileType(event.target.value))}>
                <option value="">All file types</option>
                {["pdf", "txt", "docx", "pptx", "xlsx", "png", "jpg", "webp"].map((type) => <option key={type} value={type}>{type.toUpperCase()}</option>)}
              </select>
            </label>
            <label>Sort by
              <select value={sort} onChange={(event) => resetResourcePage(() => setSort(event.target.value))}>
                <option value="newest">Newest</option>
                <option value="alphabetical">Alphabetical</option>
                <option value="popular">Most accessed</option>
              </select>
            </label>
            <button className="linkbtn library-clear" type="button" onClick={() => {
              setResourceSearch(""); setCategoryId(""); setSubjectId(""); setFileType(""); setSort("newest"); setResourcePage(1);
            }}>Clear filters</button>
          </div>
          {resourceLoading && <p role="status" className="muted">Updating results...</p>}
          {!resourceLoading && resourceRows.length === 0
            ? <div className="panel library-empty"><h3>No resources found</h3><p>Try a different search or clear some filters.</p><button className="ghost mini" type="button" onClick={() => {
              setResourceSearch(""); setCategoryId(""); setSubjectId(""); setFileType(""); setSort("newest"); setResourcePage(1);
            }}>Clear filters</button></div>
            : <div className="library-resource-grid">{resourceRows.map((resource) => resourceCard(resource))}</div>}
          {resourceRows.length < resourceTotal && <button className="ghost mini library-load-more" type="button" disabled={resourceLoading} onClick={() => setResourcePage((page) => page + 1)}>Load more resources</button>}
        </section>
      )}

      {!loading && tab === "books" && (
        <section className="library-books-section" aria-labelledby="library-books-title">
          <div className="sec-head"><div><h2 id="library-books-title">Bookshelf</h2><p className="muted">Browse campus copies, online editions, or discover titles in a public book catalog.</p></div></div>
          <div className="library-modes" role="group" aria-label="Choose a book format">
            {MODES.map(([key, label]) => <button key={key} type="button" aria-pressed={bookMode === key} onClick={() => { setBookMode(key); setLetter(""); }}>{label}</button>)}
          </div>
          <div className="library-controls">
            <label className="library-search">Search books
              <input type="search" value={bookSearch} onChange={(event) => { setBookSearch(event.target.value); setLetter(""); }} placeholder="Title, author, or ISBN" />
            </label>
            <label>Genre
              <select value={genre} onChange={(event) => setGenre(event.target.value)}>
                <option value="">All genres</option>{genres.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label>Publication year
              <select value={year} onChange={(event) => setYear(event.target.value)}>
                <option value="">Any year</option>{years.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          </div>
          {bookMode === "discovery" && <p className="library-discovery-note">Open Library records are external listings, not campus holdings. They cannot be reserved here.</p>}
          {bookMode === "physical" && (
            <nav className="library-letters" aria-label="Browse books alphabetically">
              <button type="button" aria-pressed={!letter} onClick={() => setLetter("")}>All</button>
              {letters.map((value) => <button key={value} type="button" aria-pressed={letter === value} onClick={() => setLetter(letter === value ? "" : value)}>{value}</button>)}
            </nav>
          )}
          {visibleBooks.length === 0
            ? <div className="panel library-empty">
              <h3>{bookMode === "discovery"
                ? discoveryLoading ? "Searching Open Library..." : discoveryError ? "Book discovery unavailable" : "No matching titles found"
                : error && books.length === 0 ? "Campus book catalog unavailable" : books.length === 0 ? "No books in the catalog yet" : "No titles match these filters"}</h3>
              <p>{bookMode === "discovery"
                ? discoveryError || (discoveryLoading ? "Fetching public book records." : "Try another title or author.")
                : error && books.length === 0
                  ? "The campus catalog is unavailable. Switch to Open Library to discover external titles."
                  : books.length === 0
                    ? "Books will appear here when the campus catalog is populated."
                    : "Try changing the search, genre, publication year, or alphabet filter."}</p>
              {booksForMode.length > 0 && <button className="ghost mini" type="button" onClick={() => { setBookSearch(""); setGenre(""); setYear(""); setLetter(""); }}>Clear book filters</button>}
            </div>
            : <div className={`library-shelf${bookMode === "discovery" ? " library-shelf-discovery" : ""}`} aria-label={bookMode === "discovery" ? "Open Library discovery results" : bookMode === "online" ? "Online books" : "Physical book collection"}>
              {(bookMode === "physical" ? shelfGroups : [{ initial: "", titles: visibleBooks }]).map(({ initial, titles }) => (
                <div className="library-shelf-group" key={initial || "online"}>
                  {initial && <h3 className="library-shelf-letter" aria-label={`Titles beginning with ${initial}`}>{initial}</h3>}
                  <div className="library-shelf-row">
                    {titles.map((book) => (
                      <article className="library-book" key={book.id}>
                        <a className="library-book-cover-link" href={bookDetailsUrl(book)} aria-label={`View details for ${book.title}`}>
                          <div className={`library-cover cover-${book.genre.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                            {book.coverUrl
                              ? <img className="library-cover-image" src={book.coverUrl} alt="" loading="lazy" />
                              : <span>{book.title.slice(0, 1).toUpperCase()}</span>}
                            {!book.coverUrl && <small>{book.genre}</small>}
                          </div>
                        </a>
                        <div className="library-book-info">
                          <p className="library-book-meta">{book.genre} · {book.publicationYear || "Year unavailable"}</p>
                          <h3><a href={bookDetailsUrl(book)}>{book.title}</a></h3><p className="muted">{book.author}</p>
                          {book.description && <p className="library-description">{book.description}</p>}
                          <div className="library-book-actions">
                            {bookMode === "discovery"
                              ? <a href={bookDetailsUrl(book)}>View details</a>
                              : book.onlineUrl && /^https:\/\//i.test(book.onlineUrl) && <a href={book.onlineUrl} target="_blank" rel="noopener noreferrer">Open online copy ↗</a>}
                            {bookMode === "physical" && <a href={bookDetailsUrl(book)}>View details</a>}
                            {bookMode === "physical" && (
                              <>
                                <span className={book.availableCopies ? "library-stock" : "library-stock unavailable"}>
                                  {book.availableCopies} of {book.totalCopies} available
                                </span>
                                {book.availableCopies === 0
                                  ? <span className="muted">No copies available to reserve.</span>
                                  : signedIn
                                    ? <button className="primary library-reserve" type="button" disabled={busyBook === book.id} onClick={() => reserve(book)}>
                                      {busyBook === book.id ? "Reserving..." : "Reserve for pickup"}
                                    </button>
                                    : <a className="primary library-reserve" href={reservationSignInUrl(book)}>Sign in to reserve</a>}
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                  <div className="library-shelf-edge" aria-hidden="true" />
                </div>
              ))}
            </div>}
          {signedIn && loans.length > 0 && (
            <section className="library-activity" aria-labelledby="library-loans-title">
              <div className="sec-head"><h2 id="library-loans-title">My reservations and loans</h2><p className="muted">Track pickup and due dates.</p></div>
              <ul className="library-loans">{loans.map((loan) => (
                <li key={loan.id}>
                  <div><b>{loan.title}</b><span>{loan.loanNumber} · Requested {day(loan.requestedAt)} · Due {day(loan.dueDate)}</span></div>
                  <span className={`library-status status-${loan.displayStatus}`}>{loan.displayStatus.replace("_", " ")}</span>
                  {loan.status === "reserved" && <button className="linkbtn" type="button" onClick={() => cancel(loan)}>Cancel reservation</button>}
                </li>
              ))}</ul>
            </section>
          )}
        </section>
      )}

      {!loading && tab === "web" && (
        <section className="library-web panel" aria-labelledby="library-web-title">
          <span className="library-web-icon" aria-hidden="true">⌕</span>
          <div>
            <h2 id="library-web-title">Search books across the web</h2>
            <p>Search scholarly articles, books, and library catalogs. Results open in a new tab.</p>
            <label className="library-web-search">Book or author
              <input type="search" value={webSearch} onChange={(event) => setWebSearch(event.target.value)} placeholder="Try a title or author name" />
            </label>
            <label className="library-web-search">Search source
              <select value={webSource} onChange={(event) => setWebSource(event.target.value)}>
                {WEB_SOURCES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            {webSearchUrl
              ? <a className="primary library-search-link" href={webSearchUrl} target="_blank" rel="noopener noreferrer">Search {WEB_SOURCES.find(([key]) => key === webSource)?.[1]}</a>
              : <p className="muted">Enter a title or author to search Google Scholar, Google Books, or WorldCat.</p>}
          </div>
        </section>
      )}

      {!loading && tab === "mine" && (
        <section className="library-my-page" aria-labelledby="library-my-title">
          <div className="sec-head"><div><h2 id="library-my-title">My library</h2><p className="muted">Your saved books and resources, history, reading progress, and collections.</p></div></div>
          {!signedIn ? (
            <div className="panel library-sign-in"><h3>Sign in to organize your learning</h3><p>Save favorites, follow reading progress, and create personal collections.</p><a className="primary" href="/student-access.html?next=/library.html">Student sign in</a></div>
          ) : (
            <>
              <div className="library-personal-tabs" role="group" aria-label="Personal library view">
                {[["books", "Saved books"], ["favorites", "Saved resources"], ["recent", "Recently viewed"], ["progress", "Reading progress"], ["collection", "Collections"]].map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={myView === key} onClick={() => setMyView(key)}>{label}</button>
                ))}
              </div>
              {myView === "collection" && (
                <div className="library-collections-panel">
                  <form className="library-create-collection" onSubmit={createCollection}>
                    <label htmlFor="library-collection-name">Create a collection</label>
                    <input id="library-collection-name" required minLength="2" maxLength="80" value={collectionName} onChange={(event) => setCollectionName(event.target.value)} placeholder="e.g. Midterm review" />
                    <button className="primary" type="submit">Create collection</button>
                  </form>
                  <div className="library-collection-controls">
                    <label htmlFor="library-collection-select">Your collections</label>
                    <select id="library-collection-select" value={selectedCollection} onChange={(event) => setSelectedCollection(event.target.value)}>
                      <option value="">Choose a collection</option>
                      {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name} ({collection.itemCount})</option>)}
                    </select>
                    {selectedCollection && <button className="linkbtn" type="button" onClick={deleteCollection}>Delete collection</button>}
                  </div>
                </div>
              )}
              {personalItems.length === 0
                ? <p className="panel soon">{myView === "books" ? "Books you save from a details page will appear here." : myView === "recent" ? "Resources you preview will appear here." : myView === "progress" ? "Reading progress you save will appear here." : myView === "collection" ? "Choose a collection and add resources from the catalogue." : "Save resources to keep them close at hand."}</p>
                : myView === "books"
                  ? <div className="library-resource-grid">{savedBooks.map((book) => (
                    <article className="library-saved-book" key={`${book.bookSource}:${book.sourceId}`}>
                      <div className="library-saved-book-cover">
                        {book.coverUrl
                          ? <img src={book.coverUrl} alt="" loading="lazy" />
                          : <span>{book.title.slice(0, 1).toUpperCase()}</span>}
                      </div>
                      <div><p className="library-book-meta">{book.bookSource === "openlibrary" ? "Open Library" : "Campus collection"}</p>
                        <h3><a href={bookDetailsUrl(book)}>{book.title}</a></h3><p className="muted">{book.author}</p>
                        <a href={bookDetailsUrl(book)}>View details</a>
                        <button className="linkbtn" type="button" onClick={() => removeSavedBook(book)}>Remove from list</button>
                      </div>
                    </article>
                  ))}</div>
                  : <div className="library-resource-grid">{personalItems.map((resource) => (
                  <div className="library-personal-card" key={resource.id}>
                    {resourceCard(resource)}
                    {myView === "collection" && selectedCollection && <button className="linkbtn library-remove-collection" type="button" onClick={() => removeFromCollection(resource)}>Remove from collection</button>}
                    {myView === "progress" && <p className="library-progress-label">Saved progress: {resource.progress}%</p>}
                  </div>
                ))}</div>}
            </>
          )}
        </section>
      )}

      <dialog className="library-preview" ref={previewRef} onClose={() => setPreview(null)} aria-labelledby="library-preview-title">
        {preview && (
          <>
            <header><div><p className="library-kicker">{preview.category}{preview.subject ? ` · ${preview.subject}` : ""}</p><h2 id="library-preview-title">{preview.title}</h2></div>
              <button className="icon-btn" type="button" onClick={() => setPreview(null)} aria-label="Close preview">Close</button></header>
            <iframe title={`Preview of ${preview.title}`} src={`/api/library/resources/${preview.id}/preview`} />
            {signedIn && (
              <div className="library-preview-progress">
                <label htmlFor="library-reading-progress">Reading progress: {previewProgress}%</label>
                <input id="library-reading-progress" type="range" min="0" max="100" step="5" value={previewProgress} onChange={(event) => setPreviewProgress(Number(event.target.value))} />
                <button className="primary" type="button" disabled={savingProgress} onClick={saveProgress}>{savingProgress ? "Saving..." : "Save progress"}</button>
              </div>
            )}
          </>
        )}
      </dialog>

      <dialog className="library-reservation-dialog" ref={reservationRef} onClose={() => setReservationBook(null)} aria-labelledby="library-reservation-title">
        {reservationBook && (
          <form onSubmit={confirmReservation}>
            <header>
              <div><p className="library-kicker">PHYSICAL BOOK RESERVATION</p><h2 id="library-reservation-title">Confirm your book</h2></div>
              <button className="icon-btn" type="button" onClick={() => setReservationBook(null)} aria-label="Close reservation form">Close</button>
            </header>
            <div className="library-reservation-content">
              <div className="library-reservation-book">
                <span>Selected title</span><strong>{reservationBook.title}</strong>
                <span>Author</span><strong>{reservationBook.author}</strong>
                <span>Loan period</span><strong>14 days from reservation</strong>
              </div>
              <p>Your student portal sign-in verifies your identity. The reservation and loan number will be linked to your student account, and the due date will appear under <b>My reservations and loans</b>.</p>
              <div className="library-late-return-notice" role="note">
                <strong>Return books on time</strong>
                <p>Late returns may result in penalties or temporary borrowing restrictions under university library policy. Contact a librarian for the applicable policy details.</p>
              </div>
              <label className="library-reservation-agreement">
                <input type="checkbox" required checked={reservationAgreed} onChange={(event) => setReservationAgreed(event.target.checked)} />
                <span>I confirm this reservation and understand the loan period and late-return policy notice.</span>
              </label>
              <div className="library-reservation-actions">
                <button className="primary" type="submit" disabled={!reservationAgreed || submittingReservation}>
                  {submittingReservation ? "Reserving..." : "Confirm reservation"}
                </button>
                <button className="ghost mini" type="button" disabled={submittingReservation} onClick={() => setReservationBook(null)}>Cancel</button>
              </div>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
