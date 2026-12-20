import { useEffect, useRef, useState } from "react";
import SiteLayout from "./SiteLayout";

export default function StaffAccessPage() {
  const [content, setContent] = useState(null);
  const [values, setValues] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const userRef = useRef(null);

  useEffect(() => {
    fetch("/api/content").then((r) => r.json()).then(setContent).catch(() => setError("Server is down. Please try again later."));
  }, []);
  if (!content) return <main className="wrap"><p role="status">{error || "Loading..."}</p></main>;

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    if (!values.username.trim() || !values.password) { setError("Enter your username and password."); userRef.current?.focus(); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/staff/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to sign in.");
      window.location.href = "/staff.html";
    } catch (reason) {
      setError(reason.message);
      setBusy(false);
    }
  };
  const set = (key) => (event) => setValues({ ...values, [key]: event.target.value });

  return (
    <SiteLayout data={content}>
      <div className="hero slim"><div className="wrap">
        <h1>Faculty and staff access</h1><p>Registrar, college deans and teachers sign in here to manage subjects, sections and grades.</p>
      </div></div>
      <div className="login"><div className="wrap login-grid">
        <form className="login-card" noValidate onSubmit={submit}>
          <h2>Sign in</h2>
          <div className="field"><label htmlFor="su">Username</label><input id="su" ref={userRef} autoComplete="username" value={values.username} onChange={set("username")} /></div>
          <div className="field"><label htmlFor="sp">Password</label><input id="sp" type="password" autoComplete="current-password" value={values.password} onChange={set("password")} /></div>
          {error && <p className="err" role="alert">{error}</p>}
          <div className="actions"><button className="primary" type="submit" disabled={busy}>{busy ? "Signing in..." : "Log in"}</button></div>
        </form>
        <aside className="login-help" aria-labelledby="sh">
          <h2 id="sh">Who uses this?</h2>
          <ul>
            <li><a href="#"><b>Registrar</b><span>Subjects, deans, teachers, students and enrollment</span></a></li>
            <li><a href="#"><b>College deans</b><span>Subjects and sections for their own college</span></a></li>
            <li><a href="#"><b>Teachers</b><span>Class lists and grade entry</span></a></li>
            <li><a href="/library-access.html"><b>Library staff</b><span>Separate sign-in for librarians and library administrators</span></a></li>
            <li><a href="/student-access.html"><b>Student?</b><span>Go to Students access</span></a></li>
          </ul>
        </aside>
      </div></div>
    </SiteLayout>
  );
}
