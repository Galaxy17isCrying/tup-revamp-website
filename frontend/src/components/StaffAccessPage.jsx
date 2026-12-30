import { useEffect, useRef, useState } from "react";
import SiteLayout from "./SiteLayout";

export default function StaffAccessPage() {
  const [content, setContent] = useState(null);
  const [values, setValues] = useState({ username: "", password: "" });
  const [step, setStep] = useState("credentials");
  const [challenge, setChallenge] = useState("");
  const [mfaSecret, setMfaSecret] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState(null);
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
    if (step === "credentials" && (!values.username.trim() || !values.password)) {
      setError("Enter your username and password.");
      userRef.current?.focus();
      return;
    }
    if (step !== "credentials" && !code.trim()) { setError("Enter your authenticator or recovery code."); return; }
    setBusy(true);
    try {
      const response = await fetch(step === "credentials" ? "/api/staff/login" : "/api/staff/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(step === "credentials" ? values : { challenge, code: code.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to sign in.");
      if (step === "credentials") {
        setChallenge(result.challenge);
        setMfaSecret(result.setupRequired ? result.secret : "");
        setValues({ ...values, password: "" });
        setStep(result.setupRequired ? "setup" : "verify");
        setCode("");
      } else if (result.recoveryCodes) {
        setRecoveryCodes(result.recoveryCodes);
        setStep("recovery");
      } else {
        window.location.href = "/staff.html";
      }
    } catch (reason) {
      setError(reason.message);
    } finally {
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
        {step === "recovery" ? (
          <section className="login-card" aria-labelledby="recovery-title">
            <h2 id="recovery-title">Save your recovery codes</h2>
            <p>Each code works once if you lose access to your authenticator. Store these somewhere private; they will not be shown again.</p>
            <ul>{recoveryCodes.map((item) => <li key={item}><code>{item}</code></li>)}</ul>
            <button className="primary" type="button" onClick={() => { window.location.href = "/staff.html"; }}>I saved these codes</button>
          </section>
        ) : (
          <form className="login-card" noValidate onSubmit={submit}>
            {step === "credentials" ? (
              <>
                <h2>Sign in</h2>
                <div className="field"><label htmlFor="su">Username</label><input id="su" ref={userRef} autoComplete="username" maxLength="32" value={values.username} onChange={set("username")} /></div>
                <div className="field"><label htmlFor="sp">Password</label><input id="sp" type="password" autoComplete="current-password" maxLength="128" value={values.password} onChange={set("password")} /></div>
              </>
            ) : (
              <>
                <h2>{step === "setup" ? "Set up staff two-factor authentication" : "Verify your identity"}</h2>
                {step === "setup" && (
                  <>
                    <p>Add a time-based account to your authenticator app, then enter its six-digit code.</p>
                    <div className="field"><label htmlFor="staff-mfa-secret">Setup key</label><code id="staff-mfa-secret">{mfaSecret}</code></div>
                  </>
                )}
                <div className="field">
                  <label htmlFor="staff-mfa-code">Authenticator code or recovery code</label>
                  <input id="staff-mfa-code" autoComplete="one-time-code" maxLength="32" value={code} onChange={(event) => setCode(event.target.value)} />
                </div>
              </>
            )}
            {error && <p className="err" role="alert">{error}</p>}
            <div className="actions"><button className="primary" type="submit" disabled={busy}>{busy ? "Please wait..." : step === "credentials" ? "Continue" : "Verify and sign in"}</button></div>
          </form>
        )}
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
