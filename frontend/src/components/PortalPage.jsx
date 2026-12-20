import { useEffect, useState } from "react";
import SiteLayout from "./SiteLayout";
import Messages from "./Messages";
import StudentProfile from "./StudentProfile";
import AcademicCalendarPage from "./AcademicCalendarPage";
import HelpDesk from "./HelpDesk";
import { Enrollment, Graduation, Overview, Requests } from "./StudentExtras";
import LibraryPage from "./LibraryPage";
import { fmt, mins } from "./time";

const TABS = ["Overview", "Message", "Profile", "Enrollment", "Schedule", "Grades", "Calendar", "Library", "Requests", "Faculty Evaluation", "Application for Graduation", "IT Help", "Password"];
const ALL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const FULL = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
const FIRST = 7, LAST = 20, ROW = 52; // grid runs 7 AM to 8 PM, 52px per hour
const ORD = ["1st", "2nd", "3rd", "4th"];
// Sunday only appears when the student has a Sunday class (e.g. 1st-year NSTP).
const daysFor = (subs) => ALL_DAYS.filter((d) => d !== "Sun" || subs.some((x) => x.day === "Sun"));

const slug = (t) => t.toLowerCase().replace(/\s+/g, "-");
const today = () => new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: "Asia/Manila" });

export default function PortalPage() {
  const [content, setContent] = useState(null);
  const [student, setStudent] = useState(null);
  const [records, setRecords] = useState(null);
  const [gradesLocked, setGradesLocked] = useState(false);
  const [evaluations, setEvaluations] = useState(null);
  const [error, setError] = useState("");
  const [signOutError, setSignOutError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [tab, setTab] = useState(() => decodeURIComponent(location.hash.slice(1)) || "Overview");

  useEffect(() => {
    Promise.all([fetch("/api/content"), fetch("/api/student"), fetch("/api/student/grades"), fetch("/api/student/evaluations")])
      .then((rs) => {
        if (rs[1].status === 401) { window.location.href = "/student-access.html"; return null; }
        if (rs.some((r) => !r.ok)) throw new Error("Unable to load your portal");
        return Promise.all(rs.map((r) => r.json()));
      })
      .then((all) => { if (all) { setContent(all[0]); setStudent(all[1]); setRecords(all[2].records); setGradesLocked(all[2].gradesLocked); setEvaluations(all[3]); } })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    const onHash = () => setTab(decodeURIComponent(location.hash.slice(1)) || "Overview");
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  const signOut = async () => {
    setSigningOut(true);
    setSignOutError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Unable to sign out. Please try again.");
      window.location.href = "/student-access.html";
    } catch (reason) {
      setSignOutError(reason.message || "Unable to sign out. Please try again.");
      setSigningOut(false);
    }
  };

  if (error) return <main className="wrap"><h1>Portal unavailable</h1><p role="alert">{error}</p></main>;
  if (!content || !student || !records) return <main className="wrap"><p role="status">Loading...</p></main>;
  document.title = `${tab} - Student portal - Coding University`;

  return (
    <SiteLayout data={content}>
      <div className="portal-head"><div className="wrap">
        <div>
          <p className="eyebrow">Student portal</p>
          <h1>Welcome, {student.name}</h1>
          <p className="meta">{student.program} · {ORD[student.yearLevel - 1]} Year · {student.term} · SY {student.sy}</p>
        </div>
        <div className="portal-actions">
          <a className="btn portal-home" href="/">Back to home</a>
          <button className="btn gold" type="button" onClick={signOut} disabled={signingOut}>{signingOut ? "Signing out..." : "Sign out"}</button>
          {signOutError && <p role="alert">{signOutError}</p>}
        </div>
      </div></div>
      <div className="wrap">
        <nav className="ptabs" aria-label="Student portal">
          <ul>{TABS.map((t) => (
            <li key={t}><a href={`#${encodeURIComponent(t)}`} aria-current={t === tab ? "page" : undefined}>{t}</a></li>
          ))}</ul>
        </nav>
        {tab === "Message" ? <Messages studentMode /> : tab === "Profile" ? <StudentProfile colleges={content.colleges} /> : tab === "Calendar" ? <AcademicCalendarPage items={content.calendar} /> : tab === "Library" ? <LibraryPage /> : tab === "Schedule" ? <Schedule s={student} /> : tab === "Grades" ? <Grades s={student} records={records} locked={gradesLocked} /> : tab === "Faculty Evaluation" ? <FacultyEvaluationList evaluations={evaluations} /> : tab === "Password" ? <PasswordChange /> : tab === "Enrollment" ? <Enrollment /> : tab === "Requests" ? <Requests /> : tab === "Application for Graduation" ? <Graduation /> : tab === "IT Help" ? <HelpDesk url="/api/student/tickets" signInUrl="/student-access.html" /> : <Overview student={student} calendar={content.calendar} />}
      </div>
    </SiteLayout>
  );
}

function PasswordChange() {
  const empty = { newPassword: "", confirmPassword: "", oldPassword: "" };
  const [values, setValues] = useState(empty);
  const [showPasswords, setShowPasswords] = useState(false);
  const [notice, setNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const rules = [
    ["At least 12 characters", values.newPassword.length >= 12],
    ["One uppercase letter", /[A-Z]/.test(values.newPassword)],
    ["One lowercase letter", /[a-z]/.test(values.newPassword)],
    ["One number", /\d/.test(values.newPassword)],
    ["One symbol", /[^A-Za-z0-9]/.test(values.newPassword)],
  ];
  const strength = rules.filter(([, met]) => met).length;
  const fields = [
    { key: "newPassword", label: "New password", autocomplete: "new-password" },
    { key: "confirmPassword", label: "Confirm password", autocomplete: "new-password" },
    { key: "oldPassword", label: "Old password", autocomplete: "current-password" },
  ];

  const submit = async (event) => {
    event.preventDefault();
    setNotice(null);
    if (values.newPassword !== values.confirmPassword) {
      setNotice({ type: "error", text: "Your new password and confirmation do not match." });
      return;
    }
    if (strength < rules.length) {
      setNotice({ type: "error", text: "Meet all password requirements before saving." });
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          oldPassword: values.oldPassword,
          newPassword: values.newPassword,
          confirmPassword: values.confirmPassword,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update your password.");
      setValues(empty);
      setNotice({ type: "success", text: "Password updated. Your other signed-in sessions have been closed." });
    } catch (error) {
      setNotice({ type: "error", text: error.message || "Unable to update your password." });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="security-page" aria-labelledby="security-title">
      <div className="security-intro">
        <p className="security-kicker">ACCOUNT SECURITY <span> / 01</span></p>
        <h2 id="security-title">Make this space yours.</h2>
        <p>A strong, personal password helps keep your university life private.</p>
      </div>
      <div className="security-grid">
        <aside className="security-art">
          <div className="security-art-top"><span>Coding University</span><span className="security-live"><i /> PROTECTED</span></div>
          <div className="security-emblem" aria-hidden="true">
            <div className="security-emblem-ring">
              <svg viewBox="0 0 64 72" role="presentation">
                <path d="M32 4 56 13v18c0 17-10 29-24 37C18 60 8 48 8 31V13L32 4Z" />
                <path d="m22 35 7 7 14-16" />
              </svg>
            </div>
          </div>
          <p className="security-art-label">YOUR ACCOUNT.<br /><b>YOUR CONTROL.</b></p>
          <div className="security-art-foot"><span>PRIVATE BY DESIGN</span><span>●●●●●</span></div>
        </aside>
        <form className="security-form" onSubmit={submit}>
          <div className="security-form-heading">
            <div><p className="security-step">01 — UPDATE CREDENTIALS</p><h3>Change password</h3></div>
            <button className="security-visibility" type="button" onClick={() => setShowPasswords((show) => !show)}>{showPasswords ? "Hide all" : "Show all"}</button>
          </div>
          {fields.map((field) => (
            <div className="field security-field" key={field.key}>
              <label htmlFor={`security-${field.key}`}>{field.label}</label>
              <div className="pw">
                <input
                  id={`security-${field.key}`}
                  name={field.key}
                  type={showPasswords ? "text" : "password"}
                  autoComplete={field.autocomplete}
                  maxLength={128}
                  required
                  value={values[field.key]}
                  onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}
                />
              </div>
              {field.key === "newPassword" && (
                <div className="strength" aria-live="polite">
                  <div className="strength-meter" aria-label={`Password requirements met: ${strength} of ${rules.length}`}>
                    {rules.map(([label], index) => <span key={label} className={index < strength ? "met" : ""} />)}
                  </div>
                  <ul className="strength-rules">
                    {rules.map(([label, met]) => <li className={met ? "met" : ""} key={label}><span aria-hidden="true">{met ? "✓" : "·"}</span>{label}</li>)}
                  </ul>
                </div>
              )}
              {field.key === "confirmPassword" && values.confirmPassword && (
                <p className={`match-note${values.confirmPassword === values.newPassword ? " matched" : ""}`}>
                  {values.confirmPassword === values.newPassword ? "Passwords match" : "Passwords do not match"}
                </p>
              )}
            </div>
          ))}
          {notice && <p className={`security-notice ${notice.type}`} role={notice.type === "error" ? "alert" : "status"}>{notice.text}</p>}
          <button className="security-submit" type="submit" disabled={submitting}>{submitting ? "Updating..." : "Update password"}<span aria-hidden="true">→</span></button>
          <p className="security-footnote">Changing your password closes your other signed-in sessions.</p>
        </form>
      </div>
    </section>
  );
}

const remark = (g) => (g === null ? ["Awaiting grade", "wait"] : g === "INC" ? ["Incomplete", "wait"] : g === "DRP" ? ["Dropped", "fail"] : Number(g) <= 3 ? ["Passed", "pass"] : ["Failed", "fail"]);
const points = (g) => (g && /^\d/.test(g) ? Number(g) : null); // INC and DRP carry no weight
const average = (list) => {
  const rated = list.filter((r) => points(r.grade) !== null);
  const units = rated.reduce((n, r) => n + r.units, 0);
  return units ? (rated.reduce((n, r) => n + points(r.grade) * r.units, 0) / units).toFixed(2) : "—";
};

function Grades({ s, records, locked }) {
  const [year, setYear] = useState(s.yearLevel);
  if (locked) {
    return (
      <section className="grades-lock" aria-labelledby="grades-lock-title">
        <div className="grades-lock-icon" aria-hidden="true">★</div>
        <p className="grades-kicker">ACADEMIC RECORD PROTECTED</p>
        <h2 id="grades-lock-title">Complete your faculty evaluations first.</h2>
        <p>Your grades remain hidden until you evaluate every faculty member assigned to your current classes.</p>
        <a className="primary grades-lock-action" href="#Faculty%20Evaluation">Evaluate faculty</a>
      </section>
    );
  }
  const passed = records.filter((r) => remark(r.grade)[1] === "pass");
  const earned = passed.reduce((n, r) => n + r.units, 0);
  const total = records.reduce((n, r) => n + r.units, 0);

  return (
    <section className="grades-page" aria-labelledby="grades-title">
      <div className="grades-banner">
        <div>
          <p className="grades-kicker">ACADEMIC RECORD <span> / ALL SEMESTERS</span></p>
          <h2 id="grades-title">Your work, made visible.</h2>
          <p>Grades posted by your teachers, from first year to fourth year.</p>
        </div>
        <div className="gwa-orbit" aria-label={`Cumulative weighted average ${average(records)}`}>
          <span className="gwa-orbit-label">CUMULATIVE GWA</span><strong>{average(records)}</strong><span>OUT OF 5.00</span>
        </div>
      </div>
      <dl className="grade-stats">
        <div><dt>Subjects passed</dt><dd>{passed.length}<span> of {records.length}</span></dd></div>
        <div><dt>Units earned</dt><dd>{earned}<span> of {total}</span></dd></div>
        <div><dt>Current standing</dt><dd>{ORD[s.yearLevel - 1]}<span> year</span></dd></div>
      </dl>
      <div className="yeartabs" role="group" aria-label="School year">
        {ORD.map((label, i) => (
          <button key={label} type="button" aria-pressed={year === i + 1} onClick={() => setYear(i + 1)}>{label} Year</button>
        ))}
      </div>
      {[1, 2].map((term) => {
        const rows = records.filter((r) => r.year === year && r.term === term);
        return (
          <section className="psec grade-term-block" key={term} aria-label={`${ORD[year - 1]} year, ${ORD[term - 1]} semester`}>
            <div className="grade-section-head">
              <div><p className="grade-overline">{ORD[year - 1].toUpperCase()} YEAR</p><h3>{ORD[term - 1]} Semester</h3></div>
              <span className="grade-term">{rows.length ? `SY ${rows[0].sy} · GWA ${average(rows)}` : "Not yet taken"}</span>
            </div>
            {rows.length === 0 ? <p className="panel soon">No subjects for this semester yet.</p> : (
              <div className="tablewrap">
                <table className="subjects grade-table">
                  <caption className="sr-only">{ORD[year - 1]} year, {ORD[term - 1]} semester grades</caption>
                  <thead><tr><th>Course</th><th className="num">Units</th><th className="num">Grade</th><th>Standing</th></tr></thead>
                  <tbody>{rows.map((r) => {
                    const [label, kind] = remark(r.grade);
                    return (
                      <tr key={r.code}>
                        <td data-label="Course"><b>{r.code}</b><span>{r.title}</span></td>
                        <td data-label="Units" className="num">{r.units}</td>
                        <td data-label="Grade" className="num"><b>{r.grade ? (points(r.grade) !== null ? Number(r.grade).toFixed(2) : r.grade) : "—"}</b></td>
                        <td data-label="Standing"><span className={`grade-${kind}`}>{label}</span></td>
                      </tr>
                    );
                  })}</tbody>
                  <tfoot><tr><th scope="row">Semester total</th><td className="num"><b>{rows.reduce((n, r) => n + r.units, 0)}</b></td><td colSpan="2">Weighted average: <b>{average(rows)}</b></td></tr></tfoot>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </section>
  );
}

function FacultyEvaluationList({ evaluations }) {
  if (!evaluations) return <main className="wrap"><p role="status">Loading faculty evaluations...</p></main>;
  const completed = evaluations.faculties.filter((faculty) => faculty.submitted).length;
  return (
    <section className="evaluation-list-page" aria-labelledby="evaluation-list-title">
      <div className="evaluation-list-heading">
        <div>
          <p className="evaluation-kicker">FACULTY EVALUATION <span> / SY {evaluations.sy}</span></p>
          <h2 id="evaluation-list-title">Help improve your classroom experience.</h2>
          <p>Complete an evaluation for every faculty member in your current semester.</p>
        </div>
        <div className="evaluation-progress"><strong>{completed}/{evaluations.faculties.length}</strong><span>COMPLETED</span></div>
      </div>
      <div className="evaluation-faculty-grid">
        {evaluations.faculties.map((faculty) => (
          <a
            className={`evaluation-faculty-card${faculty.submitted ? " submitted" : ""}`}
            key={faculty.staffId}
            href={`/faculty-evaluation.html?staff=${faculty.staffId}`}
          >
            <div className="evaluation-avatar" aria-hidden="true">{faculty.faculty.split(" ").map((part) => part[0]).join("").slice(0, 2)}</div>
            <div>
              <p>{faculty.submitted ? "Evaluation submitted" : "Evaluation required"}</p>
              <h3>{faculty.faculty}</h3>
              <span>{faculty.subjects.map((subject) => subject.code).join(" · ")}</span>
            </div>
            <b aria-hidden="true">{faculty.submitted ? "✓" : "→"}</b>
          </a>
        ))}
      </div>
    </section>
  );
}

function Schedule({ s }) {
  const subs = s.subjects;
  const units = subs.reduce((n, x) => n + x.units, 0);
  const hours = subs.reduce((n, x) => n + (mins(x.end) - mins(x.start)) / 60, 0);
  const days = new Set(subs.map((x) => x.day)).size;
  const now = today();
  const shownDays = daysFor(subs);
  const stats = [["Subjects", subs.length], ["Total units", units], ["Class hours / week", hours], ["School days", days]];

  return (
    <>
      <dl className="pstats">{stats.map(([k, v]) => <div key={k}><dd>{v}</dd><dt>{k}</dt></div>)}</dl>

      <section className="psec" aria-labelledby="wk">
        <div className="sec-head"><h2 id="wk">Weekly timetable</h2><p className="muted">Section {s.section}</p></div>
        <Timetable subs={subs} now={now} days={shownDays} />
        <Agenda subs={subs} now={now} days={shownDays} />
      </section>

      <section className="psec" aria-labelledby="subj">
        <div className="sec-head"><h2 id="subj">Enrolled subjects</h2><p className="muted">{units} units</p></div>
        <div className="tablewrap">
          <table className="subjects">
            <caption className="sr-only">Enrolled subjects for {s.term}, SY {s.sy}</caption>
            <thead><tr><th>Code</th><th>Description</th><th className="num">Lec</th><th className="num">Lab</th><th className="num">Units</th><th>Faculty</th><th>Schedule</th></tr></thead>
            <tbody>{subs.map((x) => (
              <tr key={x.code}>
                <td data-label="Code"><b>{x.code}</b></td>
                <td data-label="Description">{x.title}</td>
                <td data-label="Lec" className="num">{x.lec}</td>
                <td data-label="Lab" className="num">{x.lab}</td>
                <td data-label="Units" className="num">{x.units}</td>
                <td data-label="Faculty">{x.faculty}</td>
                <td data-label="Schedule">{x.day} {fmt(x.start)} - {fmt(x.end)}<br /><span className="muted">{x.section || s.section} · {x.room}</span></td>
              </tr>
            ))}</tbody>
            <tfoot><tr><th colSpan="4" scope="row">Total units</th><td className="num"><b>{units}</b></td><td colSpan="2"></td></tr></tfoot>
          </table>
        </div>
      </section>
    </>
  );
}

export function Timetable({ subs, now, days }) {
  const hrs = Array.from({ length: LAST - FIRST }, (_, i) => FIRST + i);
  return (
    <div className="tt-scroll"><div className="tt" role="group" aria-label="Weekly timetable" style={{ "--cols": days.length }}>
      <div className="tt-corner" />
      {days.map((d) => <div key={d} className={`tt-day${d === now ? " today" : ""}`}>{FULL[d]}</div>)}
      <div className="tt-hours">{hrs.map((h) => <span key={h} style={{ height: ROW }}>{fmt(`${h}:00`)}</span>)}</div>
      {days.map((d) => (
        <div key={d} className={`tt-col${d === now ? " today" : ""}`} style={{ height: hrs.length * ROW }}>
          {subs.filter((x) => x.day === d).map((x) => (
            <div key={x.code} className={`tt-ev ${slug(x.kind)}`}
              style={{ top: ((mins(x.start) - FIRST * 60) / 60) * ROW, height: ((mins(x.end) - mins(x.start)) / 60) * ROW - 3 }}>
              <b>{x.code}</b><span>{x.title}</span><i>{fmt(x.start)} - {fmt(x.end)}</i>
            </div>
          ))}
        </div>
      ))}
    </div></div>
  );
}

// Phones get a day-by-day list instead of the grid (CSS swaps them).
function Agenda({ subs, now, days }) {
  return (
    <div className="agenda">
      {days.map((d) => {
        const list = subs.filter((x) => x.day === d).sort((a, b) => mins(a.start) - mins(b.start));
        if (!list.length) return null;
        return (
          <section key={d} aria-label={FULL[d]}>
            <h3>{FULL[d]}{d === now && <span className="tag adv">Today</span>}</h3>
            <ul>{list.map((x) => (
              <li key={x.code} className={slug(x.kind)}>
                <time>{fmt(x.start)} - {fmt(x.end)}</time>
                <div><b>{x.code}</b> <span className="tag">{x.kind === "Laboratory" ? "Lab" : "Lec"}</span><br />{x.title}<br /><span className="muted">{x.room}</span></div>
              </li>
            ))}</ul>
          </section>
        );
      })}
    </div>
  );
}
