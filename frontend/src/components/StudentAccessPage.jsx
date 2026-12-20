import { useEffect, useRef, useState } from "react";
import SiteLayout from "./SiteLayout";
import { resolveStudentLoginDestination } from "../student-login-redirect.mjs";

export default function StudentAccessPage() {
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
      <StudentLogin />
    </SiteLayout>
  );
}

function StudentLogin() {
  const empty = { username: "", password: "", birthdate: "" };
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const refs = {
    username: useRef(null),
    password: useRef(null),
    birthdate: useRef(null),
  };
  const fields = [
    { key: "username", label: "Username", type: "text", autoComplete: "username", message: "Enter your username." },
    { key: "password", label: "Password", type: showPassword ? "text" : "password", autoComplete: "current-password", message: "Enter your password." },
    { key: "birthdate", label: "Birthdate", type: "date", autoComplete: "bday", message: "Enter your birthdate.", hint: "We use this to confirm it's you." },
  ];
  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    fields.forEach((field) => {
      if (!values[field.key].trim()) nextErrors[field.key] = field.message;
    });
    setErrors(nextErrors);
    setNotice("");
    const firstError = Object.keys(nextErrors)[0];
    if (firstError) refs[firstError].current?.focus();
    else {
      setSubmitting(true);
      try {
        const response = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to sign in.");
        window.location.href = resolveStudentLoginDestination(window.location.search);
      } catch (reason) {
        setNotice(reason.message || "Unable to sign in right now.");
      } finally {
        setSubmitting(false);
      }
    }
  };
  const clear = () => {
    setValues(empty);
    setErrors({});
    setNotice("");
    refs.username.current?.focus();
  };

  return (
    <>
      <div className="hero slim"><div className="wrap">
        <h1>Students access</h1><p>Sign in to see your grades, enrollment, class schedule and assessment.</p>
      </div></div>
      <div className="login"><div className="wrap login-grid">
        <form className="login-card" noValidate onSubmit={submit}>
          <h2>Sign in</h2>
          {fields.map((field) => {
            const input = (
              <input id={field.key} name={field.key} ref={refs[field.key]} type={field.type} value={values[field.key]} autoComplete={field.autoComplete}
                aria-invalid={errors[field.key] ? "true" : undefined}
                aria-describedby={[field.hint && `${field.key}-hint`, errors[field.key] && `${field.key}-err`].filter(Boolean).join(" ") || undefined}
                onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} />
            );
            return (
              <div className="field" key={field.key}>
                <label htmlFor={field.key}>{field.label}</label>
                {field.key === "password" ? (
                  <div className="pw">{input}<button type="button" aria-pressed={showPassword} aria-label="Show password" onClick={() => setShowPassword((value) => !value)}>{showPassword ? "Hide" : "Show"}</button></div>
                ) : input}
                {field.hint && <p className="hint" id={`${field.key}-hint`}>{field.hint}</p>}
                {errors[field.key] && <p className="err" id={`${field.key}-err`}>{errors[field.key]}</p>}
              </div>
            );
          })}
          <div className="actions"><button className="primary" type="submit" disabled={submitting}>{submitting ? "Signing in..." : "Log in"}</button><button className="ghost" type="button" onClick={clear}>Clear entries</button></div>
          <p className="forgot">Forgot your password? <a href="#">Reset it</a></p>
          {notice && <p className="err" role="alert">{notice}</p>}
        </form>
        <aside className="login-help" aria-labelledby="helpH">
          <h2 id="helpH">Not a student, or stuck?</h2>
          <ul>
            <li><a href="/applicant-access.html"><b>Applying to Coding University</b><span>Student applicant access</span></a></li>
            <li><a href="/staff-access.html"><b>Faculty and staff</b><span>Teachers, deans, registrar</span></a></li>
            <li><a href="#"><b>Staff</b><span>Email and helpdesk</span></a></li>
            <li><a href="#"><b>Can't sign in</b><span>Contact the registrar</span></a></li>
          </ul>
        </aside>
      </div></div>
    </>
  );
}
