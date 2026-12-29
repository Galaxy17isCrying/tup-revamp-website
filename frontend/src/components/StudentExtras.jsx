import { useCallback, useEffect, useState } from "react";
import { fmt } from "./time";
import { DOC_LABEL } from "./staff/Admissions";
import { Badge, Meter, StatusBadge } from "./staff/shared";

const ORD = ["1st", "2nd", "3rd", "4th"];
const day = (v) => String(v || "").slice(0, 10);
const STANDING = { passed: "ok", enrolled: "info", failed: "bad", inc: "warn", dropped: "bad", todo: "neutral", ungraded: "warn" };

async function call(path, method = "GET", body) {
  const response = await fetch(`/api/student${path}`, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { window.location.href = "/student-access.html"; throw new Error("Signed out"); }
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
function useStudent(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => call(path).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  return [data, load, error];
}

export function Overview({ student, calendar }) {
  const [data, , error] = useStudent("/overview");
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading your overview...</p>;
  const today = new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: "Asia/Manila" });
  const classes = student.subjects.filter((s) => s.day === today).sort((a, b) => a.start.localeCompare(b.start));
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const upcoming = (calendar || []).filter((e) => e.end >= todayKey).slice(0, 4);
  const todo = [
    data.pendingEvaluations > 0 && [`Evaluate ${data.pendingEvaluations} faculty member${data.pendingEvaluations > 1 ? "s" : ""}. Your grades stay hidden until you do.`, "Faculty Evaluation"],
    data.unreadMessages > 0 && [`${data.unreadMessages} unread message${data.unreadMessages > 1 ? "s" : ""}`, "Message"],
    data.openRequests > 0 && [`${data.openRequests} document request${data.openRequests > 1 ? "s" : ""} in progress`, "Requests"],
    data.graduation && [`Graduation application: ${data.graduation}`, "Application for Graduation"],
  ].filter(Boolean);
  const absences = data.attendance.reduce((n, a) => n + a.absent, 0);
  return (
    <>
      <dl className="pstats">
        <div><dd>{data.gwa ?? "—"}</dd><dt>Weighted average</dt></div>
        <div><dd>{data.unitsEarned}<span className="of"> / {data.unitsRequired}</span></dd><dt>Units earned</dt></div>
        <div><dd>{classes.length}</dd><dt>Classes today</dt></div>
        <div><dd>{absences}</dd><dt>Absences this semester</dt></div>
      </dl>
      <Meter value={data.unitsEarned} max={data.unitsRequired} label="Degree completed" />
      <div className="overview-grid">
        <section className="psec" aria-labelledby="todo-h">
          <div className="sec-head"><h2 id="todo-h">To do</h2></div>
          {todo.length === 0 ? <p className="panel soon">You are all caught up.</p> : <ul className="attention">{todo.map(([label, tab]) => <li key={tab}><a href={`#${encodeURIComponent(tab)}`}><span>{label}</span><i aria-hidden="true">→</i></a></li>)}</ul>}
        </section>
        <section className="psec" aria-labelledby="tc-h">
          <div className="sec-head"><h2 id="tc-h">Today's classes</h2><a href="#Schedule">Full schedule</a></div>
          {classes.length === 0 ? <p className="panel soon">No classes today.</p> : <ul className="agenda-list">{classes.map((c) => <li key={c.code}><time>{fmt(c.start)} - {fmt(c.end)}</time><div><b>{c.code}</b> {c.title}<br /><span className="muted">{c.room} · {c.faculty}</span></div></li>)}</ul>}
        </section>
      </div>
      <section className="psec" aria-labelledby="up-h">
        <div className="sec-head"><h2 id="up-h">Coming up</h2><a href="#Calendar">Academic calendar</a></div>
        <ul className="agenda-list">{upcoming.map((e) => <li key={e.title}><time>{e.dates}</time><div>{e.title}</div></li>)}</ul>
      </section>
      {data.attendance.length > 0 && (
        <section className="psec" aria-labelledby="att-h">
          <div className="sec-head"><h2 id="att-h">My attendance</h2><p className="muted">Recorded by your teachers this semester</p></div>
          <div className="tablewrap"><table className="subjects">
            <thead><tr><th>Subject</th><th className="num">Present</th><th className="num">Late</th><th className="num">Absent</th><th className="num">Excused</th></tr></thead>
            <tbody>{data.attendance.map((a) => <tr key={a.code}><td data-label="Subject"><b>{a.code}</b> {a.title}</td><td data-label="Present" className="num">{a.present}</td><td data-label="Late" className="num">{a.late}</td><td data-label="Absent" className={`num${a.absent >= 3 ? " over" : ""}`}>{a.absent}</td><td data-label="Excused" className="num">{a.excused}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </>
  );
}

export function Enrollment() {
  const [data, , error] = useStudent("/enrollment");
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading enrollment...</p>;
  const { student, subjects, curriculum } = data;
  const units = subjects.reduce((n, s) => n + s.units, 0);
  const t = curriculum.totals;
  const groups = [1, 2, 3, 4].flatMap((y) => [1, 2].map((term) => ({ y, term, rows: curriculum.subjects.filter((r) => r.year === y && r.term === term) }))).filter((g) => g.rows.length);
  return (
    <>
      <dl className="pstats">
        <div><dd>{subjects.length}</dd><dt>Subjects this term</dt></div>
        <div><dd>{units}</dd><dt>Units this term</dt></div>
        <div><dd>{t.earned}<span className="of"> / {t.required}</span></dd><dt>Units earned</dt></div>
        <div><dd>{t.failed + t.inc + t.dropped}</dd><dt>To retake or complete</dt></div>
      </dl>
      <section className="psec" aria-labelledby="cor-h">
        <div className="sec-head"><h2 id="cor-h">Certificate of registration</h2><button className="ghost mini" type="button" onClick={() => window.print()}>Print</button></div>
        <div className="cor">
          <div className="cor-head"><div><b>{student.name}</b><span>{student.id} · {student.program} · {ORD[student.yearLevel - 1]} year</span></div><div><Badge kind={subjects.length ? "ok" : "warn"}>{data.status}</Badge><span>SY {data.sy}, {ORD[data.term - 1]} semester</span></div></div>
          {subjects.length === 0 ? <p className="panel soon">You are not enrolled in any section yet. Visit the Registrar to complete your enrollment.</p> : (
            <div className="tablewrap"><table className="subjects">
              <thead><tr><th>Code</th><th>Description</th><th>Section</th><th>Schedule</th><th>Faculty</th><th className="num">Units</th></tr></thead>
              <tbody>{subjects.map((s) => <tr key={s.code}><td data-label="Code"><b>{s.code}</b></td><td data-label="Description">{s.title}</td><td data-label="Section">{s.section}</td><td data-label="Schedule">{s.day} {fmt(s.start)} - {fmt(s.end)}<br /><span className="muted">{s.room}</span></td><td data-label="Faculty">{s.faculty}</td><td data-label="Units" className="num">{s.units}</td></tr>)}</tbody>
              <tfoot><tr><th colSpan="5" scope="row">Total units</th><td className="num"><b>{units}</b></td></tr></tfoot>
            </table></div>
          )}
        </div>
      </section>
      <section className="psec" aria-labelledby="cur-h">
        <div className="sec-head"><h2 id="cur-h">Curriculum checklist</h2><p className="muted">{t.earned} of {t.required} units earned · {t.enrolled} in progress</p></div>
        <Meter value={t.earned} max={t.required} label="Curriculum completed" />
        {t.failed + t.inc + t.dropped > 0 && <p className="callout">You have {t.failed + t.inc + t.dropped} subject{t.failed + t.inc + t.dropped > 1 ? "s" : ""} to retake or complete. See the Registrar.</p>}
        <div className="curriculum">{groups.map((g) => (
          <details key={`${g.y}${g.term}`} open={g.rows.some((r) => ["failed", "inc", "dropped", "enrolled"].includes(r.status))}>
            <summary>{ORD[g.y - 1]} year, {ORD[g.term - 1]} semester <span className="muted">{g.rows.filter((r) => r.status === "passed").length}/{g.rows.length} passed</span></summary>
            <ul>{g.rows.map((r) => <li key={r.code}><b>{r.code}</b><span>{r.title}</span><i>{r.units}u</i><span>{r.grade || ""}</span><Badge kind={STANDING[r.status]}>{r.status === "todo" ? "not yet taken" : r.status}</Badge></li>)}</ul>
          </details>
        ))}</div>
      </section>
    </>
  );
}

export function Requests() {
  const [rows, reload, error] = useStudent("/documents");
  const [values, setValues] = useState({ doc_type: "", copies: 1, purpose: "" });
  const [note, setNote] = useState(null);
  const submit = async (event) => {
    event.preventDefault(); setNote(null);
    try { await call("/documents", "POST", { ...values, copies: Number(values.copies) }); setValues({ doc_type: "", copies: 1, purpose: "" }); setNote({ ok: true, text: "Request sent to the Registrar." }); reload(); }
    catch (reason) { setNote({ ok: false, text: reason.message }); }
  };
  return (
    <section className="psec" aria-labelledby="req-h">
      <div className="sec-head"><h2 id="req-h">Registrar requests</h2><p className="muted">Certificates and records</p></div>
      <div className="help-grid">
        <form className="panel sform" onSubmit={submit}>
          <h3>Request a document</h3>
          <div className="field"><label htmlFor="rq-type">Document</label><select id="rq-type" required value={values.doc_type} onChange={(e) => setValues({ ...values, doc_type: e.target.value })}><option value="">Choose...</option>{Object.entries(DOC_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div className="field"><label htmlFor="rq-copies">Copies</label><input id="rq-copies" type="number" min="1" max="5" required value={values.copies} onChange={(e) => setValues({ ...values, copies: e.target.value })} /></div>
          <div className="field"><label htmlFor="rq-purpose">What is it for?</label><input id="rq-purpose" required maxLength={160} value={values.purpose} onChange={(e) => setValues({ ...values, purpose: e.target.value })} /><p className="hint">Example: scholarship application.</p></div>
          {note && <p className={note.ok ? "snote ok" : "err"} role={note.ok ? "status" : "alert"}>{note.text}</p>}
          <button className="primary sbtn" type="submit">Send request</button>
        </form>
        <div>
          <h3>My requests</h3>
          {error && <p className="err" role="alert">{error}</p>}
          {rows && !rows.length && <p className="panel soon">You have not requested anything yet.</p>}
          <ul className="tickets">{(rows || []).map((r) => (
            <li key={r.id}><div><b>{DOC_LABEL[r.doc_type]} × {r.copies}</b><StatusBadge status={r.status} /></div>
              <p className="muted">{r.purpose} · requested {day(r.created_at)}</p>
              {r.status === "ready" && <p><b>Ready.</b> Claim it at the Registrar's window with your school ID.</p>}
              {r.note && <p><b>Registrar:</b> {r.note}</p>}</li>
          ))}</ul>
        </div>
      </div>
    </section>
  );
}

const STEPS = [["submitted", "Submitted"], ["endorsed", "Dean endorsed"], ["approved", "Registrar approved"]];

export function Graduation() {
  const [data, reload, error] = useStudent("/graduation");
  const [note, setNote] = useState("");
  const run = async (method) => { try { await call("/graduation", method); setNote(""); reload(); } catch (reason) { setNote(reason.message); } };
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Checking your requirements...</p>;
  const app = data.application;
  const rejected = app?.status === "rejected";
  const reached = app ? STEPS.findIndex(([k]) => k === app.status) : -1;
  return (
    <section className="psec" aria-labelledby="grad-h">
      <div className="sec-head"><h2 id="grad-h">Application for graduation</h2><p className="muted">{data.totals.earned} of {data.totals.required} units earned · {data.remainingUnits} to go</p></div>
      {app && (
        <div className="callout">
          {rejected ? <p><StatusBadge status="rejected" /> Your application was not accepted.</p> : (
            <ol className="tracker" aria-label="Application progress">{STEPS.map(([k, label], i) => <li key={k} className={i <= reached ? "done" : ""}><span>{i + 1}</span>{label}</li>)}</ol>
          )}
          {app.dean_note && <p><b>Dean:</b> {app.dean_note}</p>}{app.registrar_note && <p><b>Registrar:</b> {app.registrar_note}</p>}
          {app.status === "approved" && data.honors && <p>Projected honors: <b>{data.honors}</b> (verified by the Registrar).</p>}
        </div>
      )}
      <h3 className="eval-term">Requirements</h3>
      <ul className="checks">{data.checks.map((c) => <li key={c.label} className={c.met ? "met" : ""}><span aria-hidden="true">{c.met ? "✓" : "✕"}</span><div><b>{c.label}</b><p className="muted">{c.detail}</p></div></li>)}</ul>
      {note && <p className="err" role="alert">{note}</p>}
      <div className="btn-row">
        {(!app || rejected) && <button className="primary sbtn" type="button" disabled={!data.eligible} onClick={() => run("POST")}>{rejected ? "Apply again" : "Submit application"}</button>}
        {app?.status === "submitted" && <button className="ghost" type="button" onClick={() => window.confirm("Withdraw your application?") && run("DELETE")}>Withdraw application</button>}
      </div>
      {!data.eligible && !app && <p className="muted">Meet every requirement above to apply. Questions? Message the Registrar.</p>}
    </section>
  );
}
