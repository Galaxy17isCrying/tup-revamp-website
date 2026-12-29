import { useEffect, useState } from "react";
import SiteLayout from "./SiteLayout";
import { Badge, Form, Meter, StatusBadge } from "./staff/shared";

const TABS = ["Overview", "Application", "Entrance Exam", "Requirements", "Messages", "Password"];
const day = (v) => String(v || "").slice(0, 10);
const longDate = (v) => new Date(`${day(v)}T00:00:00`).toLocaleDateString("en-PH", { dateStyle: "long" });
const daysUntil = (v) => Math.ceil((new Date(`${day(v)}T00:00:00`) - new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }) + "T00:00:00")) / 86400000);
const TYPE = { freshman: "Freshman", transfer: "Transfer", graduate: "Graduate" };

async function call(path, method = "GET", body, headers) {
  const response = await fetch(`/api/applicant${path}`, { method, headers: body && !(body instanceof Blob) ? { "Content-Type": "application/json", ...headers } : headers, body: body instanceof Blob ? body : body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { window.location.href = "/applicant-access.html"; throw new Error("Signed out"); }
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

// Where the applicant is, in words, and the one thing to do next.
function nextStep(portal) {
  const { application: a, exam, requirements } = portal;
  const open = requirements.filter((r) => ["missing", "rejected"].includes(r.status)).length;
  const examPassed = exam?.status === "completed" && Number(exam.overall_score) >= Number(exam.passing_score);
  switch (a.status) {
    case "enrolled": return ["Welcome to Coding University", `You are admitted. Your student number is ${a.student_number || "in your messages"}. The Registrar will give you your temporary password and enrollment instructions.`, "Messages", "Read your messages"];
    case "qualified": return ["You are qualified for admission", "You passed the entrance examination and every document is verified. The Registrar will complete your admission and send you your student number.", "Messages", "Check messages"];
    case "exam_failed": return ["You did not reach the passing score", `You scored ${Number(exam.overall_score).toFixed(1)}%, below the ${Number(exam.passing_score)}% minimum. Ask the Admissions Office about retake schedules.`, "Messages", "Message Admissions"];
    case "exam_scheduled": return [`Your exam is on ${longDate(exam.exam_date)}`, `${daysUntil(exam.exam_date) > 0 ? `That is in ${daysUntil(exam.exam_date)} day${daysUntil(exam.exam_date) > 1 ? "s" : ""}. ` : ""}Print your exam permit and bring a valid ID.`, "Entrance Exam", "View exam permit"];
    case "requirements_review":
    case "exam_passed": return [open ? `${open} document${open > 1 ? "s" : ""} still needed` : "Documents are being reviewed", examPassed ? "You passed the exam. Upload every requirement so the Admissions Office can verify them." : "Keep your documents ready.", "Requirements", "Open checklist"];
    default: return ["Application received", "Complete your details and upload your documents. The Admissions Office will schedule your entrance examination.", "Application", "Complete your details"];
  }
}

export default function ApplicantPortalPage() {
  const [content, setContent] = useState(null);
  const [portal, setPortal] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState(() => decodeURIComponent(location.hash.slice(1)) || "Overview");
  const load = () => call("/portal").then(setPortal).catch((reason) => setError(reason.message));

  useEffect(() => {
    fetch("/api/content").then((r) => r.json()).then(setContent).catch((reason) => setError(reason.message));
    load();
    const onHash = () => setTab(decodeURIComponent(location.hash.slice(1)) || "Overview");
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  if (error) return <main className="wrap"><h1>Applicant portal unavailable</h1><p role="alert">{error}</p></main>;
  if (!content || !portal) return <main className="wrap"><p role="status">Loading applicant portal...</p></main>;
  const { applicant, application } = portal;
  const unread = portal.messages.filter((m) => m.sender === "admissions" && !m.is_read).length;
  const signOut = async () => { await fetch("/api/applicant/logout", { method: "POST" }); window.location.href = "/applicant-access.html"; };
  const views = {
    Application: <Application portal={portal} reload={load} />, "Entrance Exam": <EntranceExam portal={portal} />, Requirements: <Requirements portal={portal} reload={load} />,
    Messages: <ApplicantMessages portal={portal} reload={load} />, Password: <PasswordForm />, Overview: <ApplicantOverview portal={portal} />,
  };
  document.title = `${tab} - Applicant portal - Coding University`;
  return (
    <SiteLayout data={content}>
      <div className="portal-head"><div className="wrap">
        <div>
          <p className="eyebrow">Applicant portal</p>
          <h1>Welcome, {applicant.name}</h1>
          <p className="meta">Application {application.reference_number} · {TYPE[application.application_type]} · SY {application.academic_year}</p>
        </div>
        <div className="portal-actions">
          <a className="btn portal-home" href="/">Back to home</a>
          <button className="btn gold" type="button" onClick={signOut}>Sign out</button>
        </div>
      </div></div>
      <div className="wrap applicant-portal">
        <nav className="ptabs" aria-label="Applicant portal">
          <ul>{TABS.map((item) => (
            <li key={item}><a href={`#${encodeURIComponent(item)}`} aria-current={tab === item ? "page" : undefined}>{item}{item === "Messages" && unread > 0 && <span className="tab-badge" aria-label={`${unread} unread`}>{unread}</span>}</a></li>
          ))}</ul>
        </nav>
        {views[tab] || views.Overview}
      </div>
    </SiteLayout>
  );
}

function ApplicantOverview({ portal }) {
  const { application: a, exam, requirements } = portal;
  const verified = requirements.filter((r) => r.status === "verified").length;
  const examPassed = exam?.status === "completed" && Number(exam.overall_score) >= Number(exam.passing_score);
  const examFailed = exam?.status === "completed" && !examPassed;
  const [title, text, tab, action] = nextStep(portal);
  const details = a.details || {};
  const profileDone = Boolean(portal.applicant.birthdate && details.mobile && details.address && details.school);
  const steps = [
    ["Applied", "Complete", `Filed ${day(a.submitted_at)}`],
    ["Entrance exam", examPassed ? "Complete" : examFailed ? "Failed" : exam?.status === "scheduled" && exam.exam_date ? "Active" : "Upcoming", examPassed ? `Passed · ${Number(exam.overall_score).toFixed(1)}%` : examFailed ? "Below passing score" : exam?.exam_date ? longDate(exam.exam_date) : "Not scheduled yet"],
    ["Documents", verified === requirements.length && requirements.length ? "Complete" : examPassed || requirements.some((r) => r.status !== "missing") ? "Active" : "Upcoming", `${verified} of ${requirements.length} verified`],
    ["Enrollment", a.status === "enrolled" ? "Complete" : a.status === "qualified" ? "Active" : "Upcoming", a.status === "enrolled" ? a.student_number : "After admission"],
  ];
  const todo = [
    !profileDone && ["Complete your personal details", "Application"],
    requirements.some((r) => r.status === "missing") && [`Upload ${requirements.filter((r) => r.status === "missing").length} missing document(s)`, "Requirements"],
    requirements.some((r) => r.status === "rejected") && ["Replace a rejected document", "Requirements"],
    portal.messages.some((m) => m.sender === "admissions" && !m.is_read) && ["Read new notices from Admissions", "Messages"],
  ].filter(Boolean);
  return (
    <section className="applicant-overview">
      <div className="applicant-status-card">
        <p className="applicant-kicker">ADMISSION STATUS</p>
        <div className="applicant-status-main">
          <StatusBadge status={a.status} />
          <div><h2>{title}</h2><p>{text}</p></div>
          <a className="primary applicant-cta" href={`#${encodeURIComponent(tab)}`}>{action}</a>
        </div>
        <ol className="applicant-status-steps" aria-label="Application progress">{steps.map(([label, state, detail], i) => (
          <li key={label} className={state === "Complete" ? "complete" : state === "Active" ? "active" : state === "Failed" ? "failed" : ""}>
            <span>{state === "Complete" ? "✓" : state === "Failed" ? "✕" : i + 1}</span><b>{label}</b><small>{detail}</small>
          </li>
        ))}</ol>
      </div>
      <div className="applicant-summary-grid">
        <article><p>Preferred program</p><h3>{a.preferred_program}</h3><span>{a.campus}</span></article>
        <article><p>Entrance exam</p><h3>{exam?.overall_score ? `${Number(exam.overall_score).toFixed(1)}%` : exam?.exam_date ? longDate(exam.exam_date) : "Not scheduled"}</h3><span>Minimum {Number(exam?.passing_score || 75)}%</span></article>
        <article><p>Documents</p><h3>{verified}/{requirements.length} verified</h3><Meter value={verified} max={requirements.length} label="Documents verified" /></article>
      </div>
      {["qualified", "enrolled"].includes(a.status) && (
        <section className="applicant-section">
          <div className="applicant-section-heading"><p>ENROLLMENT</p><h2>From admission to your first class</h2></div>
          <ol className="enroll-steps">
            <li><b>Get your student number</b><span>{a.student_number || "The Registrar will send it to you."}</span></li>
            <li><b>Get your temporary password</b><span>The Registrar gives it to you with enrollment instructions.</span></li>
            <li><b>Sign in as a student</b><span><a href="/student-access.html">Students access</a></span></li>
            <li><b>Check your registration</b><span>Open the Enrollment tab to see your subjects.</span></li>
          </ol>
        </section>
      )}
      <section className="applicant-section">
        <div className="applicant-section-heading"><p>NEXT STEPS</p><h2>What to do now</h2></div>
        {todo.length === 0 ? <p className="panel soon">Nothing else is needed from you right now. We will message you when something changes.</p> : <ul className="attention">{todo.map(([label, t]) => <li key={label}><a href={`#${encodeURIComponent(t)}`}><span>{label}</span><i aria-hidden="true">→</i></a></li>)}</ul>}
      </section>
    </section>
  );
}

function Application({ portal, reload }) {
  const { application: a, applicant } = portal;
  const d = a.details || {};
  const closed = ["enrolled", "cancelled"].includes(a.status);
  return (
    <section className="applicant-section">
      <div className="applicant-section-heading"><p>APPLICATION / 01</p><h2>Application details</h2></div>
      <dl className="applicant-details">
        <div><dt>Full name</dt><dd>{applicant.name}</dd></div><div><dt>Email</dt><dd>{applicant.email}</dd></div>
        <div><dt>Application type</dt><dd>{TYPE[a.application_type]}</dd></div><div><dt>Preferred program</dt><dd>{a.preferred_program}</dd></div>
        <div><dt>Campus</dt><dd>{a.campus}</dd></div><div><dt>Academic year</dt><dd>{a.academic_year}</dd></div>
      </dl>
      {closed ? <p className="panel soon">Your application is closed, so your details can no longer be changed.</p> : (
        <Form title="Personal and school details" submitLabel="Save details" id="applicant-details" fields={[
          { key: "birthdate", label: "Birthdate", type: "date", hint: "Needed to create your student account." },
          { key: "mobile", label: "Mobile number" }, { key: "address", label: "Home address" },
          { key: "school", label: "Last school attended" }, { key: "strand", label: "Strand or track", required: false },
          { key: "average", label: "General average (60 to 100)", type: "number", min: 60, max: 100, required: false },
        ]} initial={{ birthdate: day(applicant.birthdate), mobile: d.mobile || "", address: d.address || "", school: d.school || "", strand: d.strand || "", average: d.average || "" }}
        action={(v) => call("/application", "PUT", v)} onDone={reload} />
      )}
    </section>
  );
}

const SECTIONS = [["general_ability_score", "General ability"], ["mathematics_score", "Mathematics"], ["science_score", "Science"], ["english_score", "English"]];

function EntranceExam({ portal }) {
  const { exam } = portal;
  const head = <div className="applicant-section-heading"><p>ENTRANCE EXAMINATION / 02</p><h2>Schedule and result</h2></div>;
  if (!exam) return <section className="applicant-section">{head}<p>No entrance exam has been set up yet.</p></section>;
  const done = exam.status === "completed";
  const passed = done && Number(exam.overall_score) >= Number(exam.passing_score);
  const left = exam.exam_date ? daysUntil(exam.exam_date) : null;
  return (
    <section className="applicant-section">
      {head}
      {exam.status === "scheduled" && exam.exam_date && (
        <div className="permit" aria-labelledby="permit-h">
          <div><p className="applicant-kicker flat">EXAM PERMIT</p><h3 id="permit-h">{portal.applicant.name}</h3><p className="muted">{portal.application.reference_number} · {portal.application.preferred_program}</p></div>
          <dl><div><dt>Date</dt><dd>{longDate(exam.exam_date)}</dd></div><div><dt>Venue</dt><dd>{exam.venue}</dd></div><div><dt>Countdown</dt><dd>{left > 0 ? `${left} day${left > 1 ? "s" : ""} to go` : left === 0 ? "Today" : "Date has passed"}</dd></div></dl>
          <button className="ghost mini" type="button" onClick={() => window.print()}>Print permit</button>
        </div>
      )}
      {exam.status === "no_show" && <p className="callout"><Badge kind="bad">Missed</Badge> You did not take the exam. Message Admissions to reschedule.</p>}
      {exam.status === "scheduled" && !exam.exam_date && <p className="panel soon">Your exam has not been scheduled yet. Admissions will message you the date.</p>}
      {done && (
        <div className="applicant-exam-grid">
          <div className={`applicant-score${passed ? "" : " failed"}`}><span>OVERALL SCORE</span><strong>{Number(exam.overall_score).toFixed(1)}%</strong><b>{passed ? "PASSED" : "BELOW PASSING"}</b></div>
          <ul className="score-bars">{SECTIONS.map(([k, label]) => <li key={k}><span>{label}</span><div className="meter"><span style={{ width: `${Number(exam[k])}%` }} /><i style={{ left: `${Number(exam.passing_score)}%` }} title="Passing score" /></div><b>{Number(exam[k])}%</b></li>)}</ul>
        </div>
      )}
      <div className="callout"><b>What to bring</b><ul><li>A valid government or school ID</li><li>Your printed exam permit</li><li>Two pencils (no. 2) and a black pen</li><li>A scientific calculator (no phones)</li></ul><p className="muted">Arrive 30 minutes early. The passing score is {Number(exam.passing_score)}%.</p></div>
    </section>
  );
}

const HELP = { photo: "Recent 2x2 photo, white background.", birth_certificate: "PSA copy, clear scan.", report_card: "Latest report card with all quarters.", good_moral: "Issued within the last 6 months.", other: "Official transcript and honorable dismissal." };

function Requirements({ portal, reload }) {
  const items = portal.requirements;
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  const verified = items.filter((i) => i.status === "verified").length;
  const upload = async (item, file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setNote({ id: item.id, text: "That file is over 2 MB. Compress it and try again." }); return; }
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) { setNote({ id: item.id, text: "Upload a PDF, JPEG or PNG file." }); return; }
    setBusy(item.id); setNote(null);
    try { await call(`/requirements/${item.id}/file`, "PUT", file, { "Content-Type": file.type, "X-File-Name": file.name }); reload(); }
    catch (reason) { setNote({ id: item.id, text: reason.message }); } finally { setBusy(null); }
  };
  return (
    <section className="applicant-section">
      <div className="applicant-section-heading"><p>REQUIREMENTS / 03</p><h2>Document checklist</h2></div>
      <p className="muted">{verified} of {items.length} verified. PDF, JPEG or PNG, up to 2 MB each.</p>
      <Meter value={verified} max={items.length} label="Documents verified" />
      <ul className="req-list applicant-reqs">{items.map((item) => (
        <li key={item.id} className={item.status === "rejected" ? "rejected" : ""}>
          <div>
            <b>{item.label}</b> <StatusBadge status={item.status} />
            <p className="muted">{HELP[item.requirement_type]}{item.file_name ? ` · ${item.file_name} (${Math.max(1, Math.round(item.file_size_bytes / 1024))} KB)` : ""}</p>
            {item.status === "rejected" && item.review_note && <p className="err">Admissions says: {item.review_note}</p>}
            {note?.id === item.id && <p className="err" role="alert">{note.text}</p>}
          </div>
          {item.status !== "verified" && (
            <label className="mini file-btn">{busy === item.id ? "Uploading..." : item.file_name ? "Replace file" : "Upload file"}
              <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" disabled={busy === item.id} onChange={(e) => { upload(item, e.target.files[0]); e.target.value = ""; }} />
            </label>
          )}
        </li>
      ))}</ul>
    </section>
  );
}

function ApplicantMessages({ portal, reload }) {
  useEffect(() => { if (portal.messages.some((m) => m.sender === "admissions" && !m.is_read)) call("/messages/read", "POST").catch(() => {}); }, []);
  return (
    <section className="applicant-section">
      <div className="applicant-section-heading"><p>MESSAGES / 04</p><h2>Admission notices</h2></div>
      <Form title="Ask the Admissions Office" submitLabel="Send question" id="applicant-message" fields={[{ key: "subject", label: "Subject" }, { key: "body", label: "Your question", type: "textarea" }]}
        initial={{ subject: "", body: "" }} action={(v) => call("/messages", "POST", v)} onDone={reload} />
      {portal.messages.length ? <ul className="thread">{portal.messages.map((m) => (
        <li key={m.id} className={m.sender}><span className="muted">{m.sender === "applicant" ? "You" : "Admissions Office"} · {day(m.sent_at)}</span>{m.sender === "admissions" && !m.is_read && <Badge kind="info">new</Badge>}<b>{m.subject}</b><p>{m.body}</p></li>
      ))}</ul> : <p>No messages yet.</p>}
    </section>
  );
}

function PasswordForm() {
  return (
    <section className="applicant-section">
      <div className="applicant-section-heading"><p>ACCOUNT / 05</p><h2>Change password</h2></div>
      <Form title="Change your password" submitLabel="Update password" id="applicant-password" fields={[
        { key: "oldPassword", label: "Current password", type: "password" },
        { key: "newPassword", label: "New password", type: "password", hint: "12+ characters, upper and lower case, a number and a symbol." },
      ]} initial={{ oldPassword: "", newPassword: "" }} action={(v) => call("/password", "POST", v)} />
    </section>
  );
}
