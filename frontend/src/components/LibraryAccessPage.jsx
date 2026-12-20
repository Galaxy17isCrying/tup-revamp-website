import { useEffect, useRef, useState } from "react";
import SiteLayout from "./SiteLayout";

export default function LibraryAccessPage() {
  const [content, setContent] = useState(null);
  const [values, setValues] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const usernameRef = useRef(null);

  useEffect(() => {
    fetch("/api/content")
      .then((response) => {
        if (!response.ok) throw new Error("Server is down. Please try again later.");
        return response.json();
      })
      .then(setContent)
      .catch((reason) => setError(reason.message));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!values.username.trim() || !values.password) {
      setError("Enter your library username and password.");
      usernameRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/library/staff/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to sign in.");
      window.location.href = "/library-staff.html";
    } catch (reason) {
      setError(reason.message);
      setBusy(false);
    }
  };

  if (!content) return <main className="wrap"><p role={error ? "alert" : "status"}>{error || "Loading..."}</p></main>;
  document.title = "Library staff access - Coding University";
  return (
    <SiteLayout data={content}>
      <div className="hero slim"><div className="wrap">
        <h1>Library staff access</h1>
        <p>Separate sign-in for library staff. Library accounts do not use university staff credentials.</p>
      </div></div>
      <div className="login"><div className="wrap login-grid">
        <form className="login-card" noValidate onSubmit={submit}>
          <h2>Sign in</h2>
          <div className="field"><label htmlFor="library-user">Username</label><input id="library-user" ref={usernameRef} autoComplete="username" value={values.username} onChange={(event) => setValues({ ...values, username: event.target.value })} /></div>
          <div className="field"><label htmlFor="library-password">Password</label><input id="library-password" type="password" autoComplete="current-password" value={values.password} onChange={(event) => setValues({ ...values, password: event.target.value })} /></div>
          {error && <p className="err" role="alert">{error}</p>}
          <div className="actions"><button className="primary" type="submit" disabled={busy}>{busy ? "Signing in..." : "Log in"}</button></div>
        </form>
        <aside className="login-help">
          <h2>Access levels</h2>
          <ul>
            <li><a href="#roles"><b>Librarian</b><span>Process reservations, check books in and out, and update copy counts.</span></a></li>
            <li><a href="#roles"><b>Library administrator</b><span>Manage the catalog and library staff accounts.</span></a></li>
            <li><a href="/student-access.html"><b>Student?</b><span>Sign in to browse the library and reserve a copy.</span></a></li>
          </ul>
          <p id="roles" className="muted">Need access? Ask a library administrator to create your separate library account.</p>
        </aside>
      </div></div>
    </SiteLayout>
  );
}
