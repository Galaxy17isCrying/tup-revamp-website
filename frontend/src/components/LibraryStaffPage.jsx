import { useCallback, useEffect, useState } from "react";
import SiteLayout from "./SiteLayout";
import ResourceManagement from "./library/ResourceManagement";

const EMPTY_BOOK = { title: "", author: "", genre: "", publicationYear: new Date().getFullYear(), initialCopies: 1, isbn: "", onlineUrl: "", description: "" };
const EMPTY_ACCOUNT = { username: "", name: "", role: "librarian", password: "" };
const date = (value) => value ? String(value).slice(0, 10) : "—";

async function request(path, method = "GET", body) {
  const response = await fetch(`/api/library/staff${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    window.location.href = "/library-access.html";
    throw new Error("Your library session has ended.");
  }
  if (!response.ok) throw new Error(data.error || "The library request failed.");
  return data;
}

export default function LibraryStaffPage() {
  const [content, setContent] = useState(null);
  const [staff, setStaff] = useState(null);
  const [loans, setLoans] = useState([]);
  const [books, setBooks] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [audit, setAudit] = useState([]);
  const [bookForm, setBookForm] = useState(EMPTY_BOOK);
  const [accountForm, setAccountForm] = useState(EMPTY_ACCOUNT);
  const [passwordForm, setPasswordForm] = useState({ oldPassword: "", newPassword: "" });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const isAdmin = staff?.role === "library_admin";

  const load = useCallback(async (user) => {
    const [activeLoans, catalog, librarians, recentAudit] = await Promise.all([
      request("/loans"),
      request("/books"),
      user.role === "library_admin" ? request("/librarians") : Promise.resolve([]),
      user.role === "library_admin" ? request("/audit") : Promise.resolve([]),
    ]);
    setLoans(activeLoans);
    setBooks(catalog);
    setAccounts(librarians);
    setAudit(recentAudit);
  }, []);

  useEffect(() => {
    Promise.all([
      fetch("/api/content").then((response) => {
        if (!response.ok) throw new Error("Server is down. Please try again later.");
        return response.json();
      }),
      request("/me"),
    ]).then(async ([site, user]) => {
      setContent(site);
      setStaff(user);
      await load(user);
    }).then(() => setError("")).catch((reason) => setError(reason.message));
  }, [load]);

  const run = async (key, action, success) => {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      await load(staff);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy("");
    }
  };

  const changeLoan = (loan, action) => run(
    `loan-${loan.id}`,
    () => request(`/loans/${loan.id}/${action}`, "POST"),
    action === "checkout" ? `${loan.loanNumber} checked out.` : action === "return" ? `${loan.loanNumber} marked returned.` : `${loan.loanNumber} reservation cancelled.`,
  );
  const addCopies = (book) => run(
    `copies-${book.id}`,
    () => request(`/books/${book.id}/copies`, "POST", { count: 1 }),
    `One copy added to ${book.title}.`,
  );
  const submitBook = async (event) => {
    event.preventDefault();
    await run("book", async () => {
      await request("/books", "POST", { ...bookForm, publicationYear: Number(bookForm.publicationYear), initialCopies: Number(bookForm.initialCopies) });
      setBookForm(EMPTY_BOOK);
    }, "Book added to the catalog.");
  };
  const submitAccount = async (event) => {
    event.preventDefault();
    await run("account", async () => {
      await request("/librarians", "POST", accountForm);
      setAccountForm(EMPTY_ACCOUNT);
    }, "Library staff account created.");
  };
  const changeAccount = (account) => run(
    `account-${account.id}`,
    () => request(`/librarians/${account.id}`, "PATCH", { disabled: !account.disabledAt }),
    account.disabledAt ? "Library account re-enabled." : "Library account disabled.",
  );
  const changePassword = async (event) => {
    event.preventDefault();
    await run("password", async () => {
      await request("/password", "POST", passwordForm);
      setPasswordForm({ oldPassword: "", newPassword: "" });
    }, "Password changed. Other library sessions have been signed out.");
  };
  const signOut = async () => {
    try {
      await request("/logout", "POST");
      window.location.href = "/library-access.html";
    } catch (reason) {
      setError(reason.message);
    }
  };

  if (!content || !staff) return <main className="wrap"><p role={error ? "alert" : "status"}>{error || "Loading library workspace..."}</p></main>;
  document.title = "Library staff - Coding University";
  return (
    <SiteLayout data={content}>
      <div className="portal-head"><div className="wrap">
        <div><p className="eyebrow">Library staff workspace</p><h1>{staff.name}</h1><p className="meta">{staff.username} · {isAdmin ? "Library administrator" : "Librarian"}</p></div>
        <div className="portal-actions"><a className="btn portal-home" href="/portal.html">Student portal</a><button className="btn gold" type="button" onClick={signOut}>Sign out</button></div>
      </div></div>
      <div className="wrap library-staff-page">
        <section className="library-stats" aria-label="Library status">
          <div><b>{loans.filter((loan) => loan.status === "reserved").length}</b><span>Awaiting pickup</span></div>
          <div><b>{loans.filter((loan) => loan.displayStatus === "overdue").length}</b><span>Overdue</span></div>
          <div><b>{books.length}</b><span>Catalog titles</span></div>
        </section>
        {error && <p className="err" role="alert">{error}</p>}
        {notice && <p className="snote ok" role="status">{notice}</p>}

        <section className="psec" aria-labelledby="library-queue-heading">
          <div className="sec-head"><h2 id="library-queue-heading">Reservations and loans</h2><p className="muted">Pickup and return actions are recorded in the separate library audit log.</p></div>
          {loans.length === 0 ? <p className="panel soon">There are no active reservations or loans.</p> : (
            <div className="tablewrap"><table className="subjects library-table">
              <thead><tr><th>Loan</th><th>Student</th><th>Book</th><th>Requested</th><th>Due</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>{loans.map((loan) => (
                <tr key={loan.id}>
                  <td data-label="Loan"><b>{loan.loanNumber}</b><br /><span className="muted">{loan.barcode}</span></td>
                  <td data-label="Student">{loan.studentName}<br /><span className="muted">{loan.studentId}</span></td>
                  <td data-label="Book">{loan.title}<br /><span className="muted">{loan.author}</span></td>
                  <td data-label="Requested">{date(loan.requestedAt)}</td>
                  <td data-label="Due">{date(loan.dueDate)}</td>
                  <td data-label="Status"><span className={`library-status status-${loan.displayStatus}`}>{loan.displayStatus.replace("_", " ")}</span></td>
                  <td data-label="Action">
                    {loan.status === "reserved"
                      ? <><button className="primary library-action" type="button" disabled={busy === `loan-${loan.id}`} onClick={() => changeLoan(loan, "checkout")}>Check out</button><button className="linkbtn" type="button" disabled={busy === `loan-${loan.id}`} onClick={() => changeLoan(loan, "cancel")}>Cancel reservation</button></>
                      : <button className="ghost mini" type="button" disabled={busy === `loan-${loan.id}`} onClick={() => changeLoan(loan, "return")}>Mark returned</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>

        <ResourceManagement isAdmin={isAdmin} onError={setError} onNotice={setNotice} />

        <section className="psec" aria-labelledby="library-catalog-heading">
          <div className="sec-head"><h2 id="library-catalog-heading">Catalog and copies</h2><p className="muted">Physical counts update immediately when reserved, checked out, or returned.</p></div>
          <div className="tablewrap"><table className="subjects library-table">
            <thead><tr><th>Title</th><th>Genre / year</th><th>Copies available</th><th>Inventory</th><th></th></tr></thead>
            <tbody>{books.map((book) => (
              <tr key={book.id}>
                <td data-label="Title"><b>{book.title}</b><br /><span className="muted">{book.author}</span></td>
                <td data-label="Genre / year">{book.genre} · {book.publicationYear}</td>
                <td data-label="Copies available">{book.availableCopies}</td>
                <td data-label="Inventory">{book.totalCopies}</td>
                <td><button className="ghost mini" type="button" disabled={busy === `copies-${book.id}`} onClick={() => addCopies(book)}>Add 1 copy</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>

        {isAdmin && (
          <>
            <section className="psec" aria-labelledby="library-add-book-heading">
              <div className="sec-head"><h2 id="library-add-book-heading">Add a catalog title</h2><p className="muted">Only administrators can change catalog records.</p></div>
              <form className="panel sform library-form" onSubmit={submitBook}>
                <div className="sgrid">
                  <div className="field"><label htmlFor="book-title">Title</label><input id="book-title" required maxLength="160" value={bookForm.title} onChange={(event) => setBookForm({ ...bookForm, title: event.target.value })} /></div>
                  <div className="field"><label htmlFor="book-author">Author</label><input id="book-author" required maxLength="120" value={bookForm.author} onChange={(event) => setBookForm({ ...bookForm, author: event.target.value })} /></div>
                  <div className="field"><label htmlFor="book-genre">Genre</label><input id="book-genre" required maxLength="60" value={bookForm.genre} onChange={(event) => setBookForm({ ...bookForm, genre: event.target.value })} /></div>
                  <div className="field"><label htmlFor="book-year">Publication year</label><input id="book-year" type="number" min="1000" max={new Date().getFullYear()} required value={bookForm.publicationYear} onChange={(event) => setBookForm({ ...bookForm, publicationYear: event.target.value })} /></div>
                  <div className="field"><label htmlFor="book-copies">Initial copies</label><input id="book-copies" type="number" min="0" max="100" required value={bookForm.initialCopies} onChange={(event) => setBookForm({ ...bookForm, initialCopies: event.target.value })} /></div>
                  <div className="field"><label htmlFor="book-isbn">ISBN (optional)</label><input id="book-isbn" maxLength="20" value={bookForm.isbn || ""} onChange={(event) => setBookForm({ ...bookForm, isbn: event.target.value })} /></div>
                  <div className="field"><label htmlFor="book-online">Licensed/open online copy (HTTPS URL)</label><input id="book-online" type="url" maxLength="500" value={bookForm.onlineUrl} onChange={(event) => setBookForm({ ...bookForm, onlineUrl: event.target.value })} /></div>
                  <div className="field"><label htmlFor="book-description">Description (optional)</label><input id="book-description" maxLength="1000" value={bookForm.description} onChange={(event) => setBookForm({ ...bookForm, description: event.target.value })} /></div>
                </div>
                <button className="primary sbtn" type="submit" disabled={busy === "book"}>{busy === "book" ? "Saving..." : "Add book"}</button>
              </form>
            </section>

            <section className="psec" aria-labelledby="library-accounts-heading">
              <div className="sec-head"><h2 id="library-accounts-heading">Library staff accounts</h2><p className="muted">Separate from university staff accounts.</p></div>
              <form className="panel sform library-form" onSubmit={submitAccount}>
                <h3>Create an account</h3>
                <div className="sgrid">
                  <div className="field"><label htmlFor="librarian-name">Full name</label><input id="librarian-name" required maxLength="120" value={accountForm.name} onChange={(event) => setAccountForm({ ...accountForm, name: event.target.value })} /></div>
                  <div className="field"><label htmlFor="librarian-username">Username</label><input id="librarian-username" required maxLength="32" value={accountForm.username} onChange={(event) => setAccountForm({ ...accountForm, username: event.target.value })} /></div>
                  <div className="field"><label htmlFor="librarian-role">Security level</label><select id="librarian-role" value={accountForm.role} onChange={(event) => setAccountForm({ ...accountForm, role: event.target.value })}><option value="librarian">Librarian</option><option value="library_admin">Library administrator</option></select></div>
                  <div className="field"><label htmlFor="librarian-password">Temporary password</label><input id="librarian-password" type="password" autoComplete="new-password" minLength="12" maxLength="128" required value={accountForm.password} onChange={(event) => setAccountForm({ ...accountForm, password: event.target.value })} /><p className="hint">12+ characters with uppercase, lowercase, a number, and a symbol.</p></div>
                </div>
                <button className="primary sbtn" type="submit" disabled={busy === "account"}>{busy === "account" ? "Creating..." : "Create account"}</button>
              </form>
              <ul className="library-accounts">
                {accounts.map((account) => (
                  <li key={account.id}>
                    <span><b>{account.name}</b><small>{account.username} · {account.role.replace("_", " ")}</small></span>
                    <span className={account.disabledAt ? "library-status status-cancelled" : "library-status status-checked_out"}>{account.disabledAt ? "disabled" : "active"}</span>
                    <button className="ghost mini" type="button" disabled={busy === `account-${account.id}`} onClick={() => changeAccount(account)}>{account.disabledAt ? "Enable" : "Disable"}</button>
                  </li>
                ))}
              </ul>
              <section className="library-audit" aria-labelledby="library-audit-heading">
                <div className="sec-head"><h3 id="library-audit-heading">Recent audit activity</h3><p className="muted">Latest 100 recorded library actions</p></div>
                {audit.length === 0 ? <p className="muted">No audit activity recorded yet.</p> : (
                  <ul className="library-audit-list">
                    {audit.map((entry, index) => (
                      <li key={`${entry.actorType}-${entry.action}-${entry.createdAt}-${index}`}>
                        <span><b>{entry.action.replaceAll("_", " ")}</b><small>{entry.actor} · {entry.actorType}</small></span>
                        <span>{entry.detail}</span>
                        <time>{date(entry.createdAt)}</time>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </section>
          </>
        )}

        <section className="psec" aria-labelledby="library-password-heading">
          <div className="sec-head"><h2 id="library-password-heading">Account security</h2><p className="muted">Use a unique password for your library account.</p></div>
          <form className="panel sform library-form" onSubmit={changePassword}>
            <div className="sgrid">
              <div className="field"><label htmlFor="library-old-password">Current password</label><input id="library-old-password" type="password" autoComplete="current-password" required value={passwordForm.oldPassword} onChange={(event) => setPasswordForm({ ...passwordForm, oldPassword: event.target.value })} /></div>
              <div className="field"><label htmlFor="library-new-password">New password</label><input id="library-new-password" type="password" autoComplete="new-password" minLength="12" maxLength="128" required value={passwordForm.newPassword} onChange={(event) => setPasswordForm({ ...passwordForm, newPassword: event.target.value })} /></div>
            </div>
            <button className="primary sbtn" type="submit" disabled={busy === "password"}>{busy === "password" ? "Updating..." : "Change password"}</button>
          </form>
        </section>
      </div>
    </SiteLayout>
  );
}
