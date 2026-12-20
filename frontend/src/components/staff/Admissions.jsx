import { useState } from "react";
import { api, Badge, day, Filters, Form, Meter, Secret, StatusBadge, useList } from "./shared";

const TYPE = { freshman: "Freshman", transfer: "Transfer", graduate: "Graduate" };

export default function AdmissionsPanel({ me }) {
  const [rows, reload, error] = useList("/registrar/applicants");
  const [filter, setFilter] = useState("todo");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const needs = (r) => r.to_review > 0 || r.unread > 0 || ["qualified", "submitted"].includes(r.status);
  const count = (f) => (rows || []).filter(f).length;
  const shown = (rows || []).filter((r) => (filter === "todo" ? needs(r) : filter === "all" ? true : r.status === filter) && `${r.name} ${r.reference_number}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <section className="psec">
        <div className="sec-head"><h2>Admissions desk</h2><p className="muted">Applicants for SY 2026-2027</p></div>
        <Filters value={filter} onChange={setFilter} search={q} onSearch={setQ} placeholder="Search by name or reference"
          options={[["todo", "Needs action", count(needs)], ["qualified", "Qualified", count((r) => r.status === "qualified")], ["exam_failed", "Failed exam", count((r) => r.status === "exam_failed")], ["enrolled", "Admitted", count((r) => r.status === "enrolled")], ["all", "All", (rows || []).length]]} />
        {error ? <p className="err" role="alert">{error}</p> : (
          <div className="tablewrap"><table className="subjects">
            <thead><tr><th>Applicant</th><th>Program</th><th>Exam</th><th>Documents</th><th>Status</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id}>
                <td data-label="Applicant"><b>{r.name}</b><br /><span className="muted">{r.reference_number} · {TYPE[r.application_type]}</span></td>
                <td data-label="Program">{r.preferred_program}</td>
                <td data-label="Exam">{r.overall_score ? `${Number(r.overall_score).toFixed(1)}%` : r.exam_date ? `On ${day(r.exam_date)}` : r.exam_status}</td>
                <td data-label="Documents">{r.verified}/{r.total} verified{r.to_review > 0 && <><br /><Badge kind="warn">{r.to_review} to review</Badge></>}</td>
                <td data-label="Status"><StatusBadge status={r.status} />{r.unread > 0 && <><br /><Badge kind="info">new message</Badge></>}</td>
                <td className="row-actions"><button className="mini ghost" type="button" aria-pressed={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? "Close" : "Open"}</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {rows && !shown.length && <p className="muted">No applicants in this view.</p>}
      </section>
      {open && <ApplicantDetail key={open} id={open} me={me} onChanged={reload} />}
    </>
  );
}

function ApplicantDetail({ id, me, onChanged }) {
  const [data, load, error] = useList(`/registrar/applicants/${id}`);
  const [note, setNote] = useState("");
  const [secret, setSecret] = useState(null);
  const reload = () => { load(); onChanged(); };
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading applicant...</p>;
  const { application: a, exam, requirements, messages } = data;
  const closed = ["enrolled", "cancelled"].includes(a.status);
  const verified = requirements.filter((r) => r.status === "verified").length;
  const review = async (r, decision) => {
    let text = "";
    if (decision === "rejected") { text = window.prompt(`What is wrong with "${r.label}"? The applicant will see this.`); if (!text) return; }
    try { await api(`/registrar/requirements/${r.id}/review`, "POST", { decision, note: text }); setNote(""); reload(); } catch (reason) { setNote(reason.message); }
  };
  const d = a.details || {};
  return (
    <section className="psec record" aria-labelledby="applicant-h">
      <div className="sec-head"><h2 id="applicant-h">{a.first_name} {a.last_name}</h2><p className="muted">{a.reference_number} · {TYPE[a.application_type]} · {a.preferred_program}</p></div>
      <div className="applicant-grid">
        <dl className="kv">
          <div><dt>Status</dt><dd><StatusBadge status={a.status} /></dd></div>
          <div><dt>Email</dt><dd>{a.email}</dd></div><div><dt>Mobile</dt><dd>{d.mobile || "—"}</dd></div>
          <div><dt>Birthdate</dt><dd>{a.birthdate ? day(a.birthdate) : "Not provided"}</dd></div>
          <div><dt>Address</dt><dd>{d.address || "—"}</dd></div>
          <div><dt>Last school</dt><dd>{d.school || "—"}{d.strand ? ` (${d.strand})` : ""}{d.average ? ` · avg ${d.average}` : ""}</dd></div>
        </dl>
        <div>
          <h3>Entrance examination</h3>
          {exam?.status === "completed" && <p>Overall <b>{Number(exam.overall_score).toFixed(1)}%</b> (passing {Number(exam.passing_score)}%): general {Number(exam.general_ability_score)}, math {Number(exam.mathematics_score)}, science {Number(exam.science_score)}, English {Number(exam.english_score)}.</p>}
          {exam?.status === "scheduled" && exam.exam_date && <p>Scheduled <b>{day(exam.exam_date)}</b> at {exam.venue}.</p>}
          {exam?.status === "no_show" && <p><Badge kind="bad">No show</Badge> Reschedule below.</p>}
          {!closed && (
            <>
              <Form title={exam?.exam_date ? "Reschedule exam" : "Schedule exam"} submitLabel="Save schedule" id={`sch-${id}`} fields={[{ key: "exam_date", label: "Date", type: "date" }, { key: "venue", label: "Venue" }]}
                initial={{ exam_date: "", venue: exam?.venue || "Coding University Testing Center" }} action={(v) => api(`/registrar/applicants/${id}/exam`, "PUT", v)} onDone={reload} />
              {exam?.status !== "completed" && (
                <>
                  <Form title="Record scores" submitLabel="Record result" id={`score-${id}`} fields={["general", "mathematics", "science", "english"].map((k) => ({ key: k, label: `${k[0].toUpperCase()}${k.slice(1)} (0-100)`, type: "number", min: 0, max: 100 }))}
                    initial={{ general: "", mathematics: "", science: "", english: "" }} action={(v) => api(`/registrar/applicants/${id}/exam`, "PUT", { scores: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x)])) })} onDone={reload} />
                  <button className="linkbtn" type="button" onClick={() => api(`/registrar/applicants/${id}/exam`, "PUT", { no_show: true }).then(reload).catch((e) => setNote(e.message))}>Mark as no show</button>
                </>
              )}
            </>
          )}
        </div>
      </div>
      <h3 className="eval-term">Documents ({verified}/{requirements.length} verified)</h3>
      <Meter value={verified} max={requirements.length} label="Documents verified" />
      {note && <p className="err" role="alert">{note}</p>}
      <ul className="req-list">{requirements.map((r) => (
        <li key={r.id}>
          <div><b>{r.label}</b> <StatusBadge status={r.status} />{r.file_name && <span className="muted"> · {r.file_name} ({Math.max(1, Math.round(r.file_size_bytes / 1024))} KB)</span>}
            {r.review_note && <p className="muted">Note: {r.review_note}</p>}</div>
          <div className="row-actions">
            {r.file_name && <a className="mini ghost" href={`/api/staff/registrar/requirements/${r.id}/file`} target="_blank" rel="noopener noreferrer">View file</a>}
            {!closed && r.status === "under_review" && <><button className="mini" type="button" onClick={() => review(r, "verified")}>Verify</button><button className="mini ghost" type="button" onClick={() => review(r, "rejected")}>Reject</button></>}
          </div>
        </li>
      ))}</ul>
      {a.status === "qualified" && (secret ? <Secret title={`Admitted as ${secret.student_number}`} lines={[["Student number", secret.student_number], ["Temporary password", secret.temporary_password], ["Birthdate (sign-in)", secret.birthdate]]} onClose={() => { setSecret(null); reload(); }} /> : (
        <Form title="Admit as a student" submitLabel="Admit and create student record" id={`admit-${id}`} fields={[
          { key: "college_code", label: "College", options: me.colleges.map((c) => [c.code, `${c.code} - ${c.name}`]), placeholder: "Choose..." },
          ...(a.birthdate ? [] : [{ key: "birthdate", label: "Birthdate", type: "date", hint: "The applicant did not provide one." }]),
        ]} initial={{ college_code: a.suggested_college || "", birthdate: "" }} action={async (v) => setSecret(await api(`/registrar/applicants/${id}/admit`, "POST", { college_code: v.college_code, birthdate: v.birthdate || undefined }))} />
      ))}
      <h3 className="eval-term">Messages</h3>
      <ul className="thread">{messages.map((m) => (
        <li key={m.id} className={m.sender}><span className="muted">{m.sender === "applicant" ? "Applicant" : "Admissions"} · {day(m.sent_at)}</span><b>{m.subject}</b><p>{m.body}</p></li>
      ))}</ul>
      <Form title="Send a message" submitLabel="Send" id={`msg-${id}`} fields={[{ key: "subject", label: "Subject" }, { key: "body", label: "Message", type: "textarea" }]}
        initial={{ subject: "", body: "" }} action={(v) => api(`/registrar/applicants/${id}/message`, "POST", v)} onDone={reload} />
    </section>
  );
}

const DOC = { certificate_of_enrollment: "Certificate of enrollment", certificate_of_grades: "Certificate of grades", transcript_of_records: "Transcript of records", good_moral: "Good moral certificate", diploma_copy: "Copy of diploma" };
export const DOC_LABEL = DOC;
const NEXT = { pending: [["processing", "Start processing"], ["rejected", "Reject"]], processing: [["ready", "Mark ready"], ["rejected", "Reject"]], ready: [["released", "Mark released"]], released: [], rejected: [] };

export function RequestsPanel() {
  const [rows, reload, error] = useList("/registrar/documents");
  const [filter, setFilter] = useState("todo");
  const [note, setNote] = useState("");
  const count = (f) => (rows || []).filter(f).length;
  const todo = (r) => ["pending", "processing", "ready"].includes(r.status);
  const shown = (rows || []).filter((r) => (filter === "todo" ? todo(r) : true));
  const move = async (r, status) => {
    let text = "";
    if (status === "rejected") { text = window.prompt("Why is this request rejected? The student will see this."); if (!text) return; }
    try { await api(`/registrar/documents/${r.id}`, "PATCH", { status, note: text }); setNote(""); reload(); } catch (reason) { setNote(reason.message); reload(); }
  };
  return (
    <section className="psec">
      <div className="sec-head"><h2>Document requests</h2><p className="muted">Certificates and records students asked for</p></div>
      <Filters value={filter} onChange={setFilter} options={[["todo", "In progress", count(todo)], ["all", "All", (rows || []).length]]} />
      {note && <p className="err" role="alert">{note}</p>}
      {error ? <p className="err" role="alert">{error}</p> : (
        <div className="tablewrap"><table className="subjects">
          <thead><tr><th>Student</th><th>Document</th><th>Purpose</th><th>Requested</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id}>
              <td data-label="Student"><b>{r.name}</b><br /><span className="muted">{r.student_id}</span></td>
              <td data-label="Document">{DOC[r.doc_type]} × {r.copies}</td><td data-label="Purpose">{r.purpose}</td><td data-label="Requested">{day(r.created_at)}</td>
              <td data-label="Status"><StatusBadge status={r.status} />{r.note && <><br /><span className="muted">{r.note}</span></>}</td>
              <td className="row-actions">{NEXT[r.status].map(([s, l]) => <button key={s} className={`mini${s === "rejected" ? " ghost" : ""}`} type="button" onClick={() => move(r, s)}>{l}</button>)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {rows && !shown.length && <p className="panel soon">No requests to process.</p>}
    </section>
  );
}
