import { useEffect, useRef, useState } from "react";
import SiteLayout from "./SiteLayout";

export default function ApplicantAccessPage() {
  const [content, setContent] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/content")
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Server is down")))
      .then(setContent)
      .catch((reason) => setError(reason.message));
  }, []);

  if (error) return <main className="wrap"><h1>Server is down</h1><p role="alert">{error}</p></main>;
  if (!content) return <main className="wrap"><p role="status">Loading...</p></main>;

  return (
    <SiteLayout data={content}>
      <div className="hero slim"><div className="wrap">
        <h1>Applicants access module</h1>
        <p>Sign in to track your application or begin a new admission application.</p>
      </div></div>
      <ApplicantLogin colleges={content.colleges} />
    </SiteLayout>
  );
}

const RULES = [
  ["12 or more characters", (p) => p.length >= 12],
  ["Upper and lower case", (p) => /[a-z]/.test(p) && /[A-Z]/.test(p)],
  ["A number", (p) => /\d/.test(p)],
  ["A symbol", (p) => /[^A-Za-z0-9]/.test(p)],
];

function ApplicantLogin({ colleges }) {
  const [values, setValues] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showApply, setShowApply] = useState(location.hash === "#apply");
  const [applyError, setApplyError] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [applicationSubmitted, setApplicationSubmitted] = useState(false);
  const [reference, setReference] = useState("");
  const usernameRef = useRef(null);
  const passwordRef = useRef(null);

  const clear = () => {
    setValues({ username: "", password: "" });
    setError("");
    setNotice("");
    usernameRef.current?.focus();
  };

  const submit = (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!values.username.trim()) {
      setError("Enter your username.");
      usernameRef.current?.focus();
      return;
    }
    if (!values.password) {
      setError("Enter your password.");
      passwordRef.current?.focus();
      return;
    }
    setBusy(true);
    fetch("/api/applicant/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    })
      .then(async (response) => ({ response, result: await response.json() }))
      .then(({ response, result }) => {
        if (!response.ok) throw new Error(result.error || "Unable to sign in.");
        window.location.href = "/applicant.html";
      })
      .catch((reason) => {
        setError(reason.message || "Unable to sign in right now.");
        setBusy(false);
      });
  };

  const apply = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setApplyError("");
    if (RULES.some(([, ok]) => !ok(form.get("password")))) return setApplyError("Your password does not meet all the rules below.");
    if (form.get("password") !== form.get("confirm")) return setApplyError("The two passwords do not match.");
    setBusy(true);
    try {
      const response = await fetch("/api/applicant/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: form.get("firstName"),
          lastName: form.get("lastName"),
          email: form.get("email"),
          password: form.get("password"),
          program: form.get("program"),
          applicationType: form.get("applicationType"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to create application.");
      setNotice(`Application created. Your username is ${result.username}.`);
      setValues({ username: result.username, password: "" });
      setReference(result.referenceNumber);
      setApplicationSubmitted(true);
    } catch (reason) {
      setApplyError(reason.message || "Unable to create application.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login"><div className="wrap login-grid">
      <form className="login-card" noValidate onSubmit={submit}>
        <h2>User authentication</h2>
        <div className="field">
          <label htmlFor="applicant-username">Username</label>
          <input
            id="applicant-username"
            ref={usernameRef}
            autoComplete="username"
            value={values.username}
            placeholder="Username"
            onChange={(event) => setValues({ ...values, username: event.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="applicant-password">Password</label>
          <input
            id="applicant-password"
            ref={passwordRef}
            type="password"
            autoComplete="current-password"
            value={values.password}
            placeholder="Password"
            onChange={(event) => setValues({ ...values, password: event.target.value })}
          />
        </div>
        {error && <p className="err" role="alert">{error}</p>}
        {notice && <p className="done" role="status">{notice}</p>}
        <div className="actions">
          <button className="ghost" type="button" onClick={clear}>Clear entries</button>
          <button className="primary" type="submit" disabled={busy}>{busy ? "Signing in..." : "Login"}</button>
        </div>
        <p className="forgot">For new applicants who have not completed the requirements, click Apply. The application form is available during the official application period.</p>
        <p className="forgot">Demo: <b>AP-2026-0148</b> / <b>Applicant123</b></p>
        <button className="applicant-apply-button" type="button" aria-expanded={showApply} onClick={() => setShowApply((value) => !value)}>Apply</button>
      </form>

      {showApply && (
        <section className="applicant-application" aria-labelledby="application-heading">
          <h2 id="application-heading">Start an application</h2>
          {applicationSubmitted ? (
            <div className="applicant-success" role="status">
              <strong>Application submitted</strong>
              <p>Your application reference is <b>{reference}</b> and your username is <b>{values.username}</b>. Sign in on the left with the password you just chose to upload your documents and track your status.</p>
              <button type="button" className="ghost" onClick={() => { setNewPassword(""); setApplicationSubmitted(false); }}>Start another application</button>
            </div>
          ) : (
            <form onSubmit={apply}>
              <div className="applicant-form-grid">
                <div className="field"><label htmlFor="apply-first">First name</label><input id="apply-first" name="firstName" autoComplete="given-name" autoFocus required /></div>
                <div className="field"><label htmlFor="apply-last">Last name</label><input id="apply-last" name="lastName" autoComplete="family-name" required /></div>
                <div className="field"><label htmlFor="apply-email">Email address</label><input id="apply-email" name="email" type="email" autoComplete="email" required /></div>
                <div className="field"><label htmlFor="apply-password">Password</label><input id="apply-password" name="password" type="password" autoComplete="new-password" maxLength="128" aria-describedby="apply-rules" onChange={(event) => setNewPassword(event.target.value)} required /><ul id="apply-rules" className="pw-rules">{RULES.map(([label, ok]) => <li key={label} className={ok(newPassword) ? "met" : ""}>{label}<span className="sr-only">{ok(newPassword) ? " (met)" : " (not met)"}</span></li>)}</ul></div>
                <div className="field"><label htmlFor="apply-confirm">Confirm password</label><input id="apply-confirm" name="confirm" type="password" autoComplete="new-password" maxLength="128" required /></div>
                <div className="field"><label htmlFor="apply-type">Application type</label><select id="apply-type" name="applicationType" defaultValue="freshman"><option value="freshman">Freshman (senior high school graduate)</option><option value="transfer">Transfer (from another college)</option></select></div>
                <div className="field"><label htmlFor="apply-program">Preferred program</label><select id="apply-program" name="program" required defaultValue=""><option value="" disabled>Select a program</option>{colleges.map((c) => <optgroup key={c.code} label={c.name}>{c.programs.map((p) => <option key={p}>{p}</option>)}</optgroup>)}</select></div>
              </div>
              {applyError && <p className="err" role="alert">{applyError}</p>}
              <button className="primary" type="submit" disabled={busy}>{busy ? "Creating..." : "Create application"}</button>
            </form>
          )}
        </section>
      )}

      <aside className="login-help" aria-labelledby="applicant-help">
        <h2 id="applicant-help">Applicant help</h2>
        <ul>
          <li><a href="#"><b>Admission requirements</b><span>Documents and application steps</span></a></li>
          <li><a href="#"><b>Programs offered</b><span>Explore courses by college</span></a></li>
          <li><a href="#"><b>Entrance examination</b><span>Schedules and permitted items</span></a></li>
          <li><a href="#"><b>Forgot your password?</b><span>Ask the UITC help desk to reset it</span></a></li>
          <li><a href="/student-access.html"><b>Already a student?</b><span>Go to Students access</span></a></li>
        </ul>
      </aside>
    </div></div>
  );
}
