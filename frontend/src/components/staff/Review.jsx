import { useState } from "react";
import { api, day, Filters, ORD, StatusBadge, useList } from "./shared";
import { EvaluationResults } from "./Teaching";

const ask = (message) => { const note = window.prompt(message); return note === null ? null : note.trim(); };

export function GradeSheetsPanel({ me }) {
  const [rows, reload, error] = useList("/teaching/sheets");
  const [filter, setFilter] = useState("todo");
  const [note, setNote] = useState("");
  const registrar = me.role === "registrar";
  const waiting = registrar ? ["submitted", "approved"] : ["submitted"];
  const count = (f) => (rows || []).filter(f).length;
  const shown = (rows || []).filter((r) => (filter === "todo" ? waiting.includes(r.status) : filter === "all" ? true : r.status === filter));
  const review = async (row, action) => {
    let text = "";
    if (["return", "reopen"].includes(action)) { text = ask(`What should ${row.teacher || "the teacher"} fix in ${row.code} ${row.section}?`); if (!text) return; }
    try { await api(`/teaching/sheets/${row.id}/review`, "POST", { action, note: text }); setNote(""); reload(); } catch (reason) { setNote(reason.message); reload(); }
  };
  return (
    <section className="psec">
      <div className="sec-head"><h2>Grade sheets</h2><p className="muted">{registrar ? "Teacher submits, dean approves, you finalize." : "Review sheets from teachers in your college."}</p></div>
      <Filters value={filter} onChange={setFilter} options={[["todo", "Needs action", count((r) => waiting.includes(r.status))], ["returned", "Returned", count((r) => r.status === "returned")], ["final", "Final", count((r) => r.status === "final")], ["all", "All", (rows || []).length]]} />
      {note && <p className="err" role="alert">{note}</p>}
      {error ? <p className="err" role="alert">{error}</p> : (
        <div className="tablewrap"><table className="subjects">
          <thead><tr><th>Subject</th><th>Teacher</th><th className="num">Graded</th><th className="num">Average</th><th className="num">5.00 / INC</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id}>
              <td data-label="Subject"><b>{r.code}</b> {r.section}<br /><span className="muted">{r.title}</span></td>
              <td data-label="Teacher">{r.teacher || "Unassigned"}</td>
              <td data-label="Graded" className="num">{r.graded}/{r.enrolled}</td>
              <td data-label="Average" className="num">{r.average ?? "—"}</td>
              <td data-label="5.00 / INC" className="num">{r.failed} / {r.inc}</td>
              <td data-label="Status"><StatusBadge status={r.status} />{r.note && <><br /><span className="muted">{r.note}</span></>}</td>
              <td className="row-actions">
                {r.status === "submitted" && <><button className="mini" type="button" onClick={() => review(r, "approve")}>Approve</button><button className="mini ghost" type="button" onClick={() => review(r, "return")}>Return</button></>}
                {r.status === "approved" && registrar && <><button className="mini" type="button" onClick={() => review(r, "finalize")}>Finalize</button><button className="mini ghost" type="button" onClick={() => review(r, "return")}>Return</button></>}
                {r.status === "approved" && !registrar && <button className="mini ghost" type="button" onClick={() => review(r, "return")}>Return</button>}
                {r.status === "final" && registrar && <button className="mini ghost" type="button" onClick={() => review(r, "reopen")}>Reopen</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {rows && !shown.length && <p className="muted">Nothing in this view.</p>}
    </section>
  );
}

export function FacultyEvaluationsPanel() {
  const [data, , error] = useList("/teaching/evaluations");
  const [open, setOpen] = useState(null);
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading evaluations...</p>;
  const chosen = data.teachers.find((t) => t.id === open);
  return (
    <section className="psec">
      <div className="sec-head"><h2>Faculty evaluations</h2><p className="muted">SY {data.sy}, {ORD[data.term - 1]} semester. Results show once {data.minimum} students respond.</p></div>
      <div className="tablewrap"><table className="subjects">
        <thead><tr><th>Teacher</th><th>College</th><th className="num">Responses</th><th className="num">Overall</th><th><span className="sr-only">Details</span></th></tr></thead>
        <tbody>{data.teachers.map((t) => (
          <tr key={t.id}>
            <td data-label="Teacher"><b>{t.name}</b></td><td data-label="College">{t.college_code}</td>
            <td data-label="Responses" className="num">{t.responses}</td><td data-label="Overall" className="num">{t.overall === null ? "—" : t.overall.toFixed(2)}</td>
            <td className="row-actions">{t.responses > 0 && <button className="mini ghost" type="button" aria-pressed={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? "Hide" : "Details"}</button>}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {chosen && <><h3 className="eval-term">{chosen.name}</h3><EvaluationResults result={chosen} /></>}
    </section>
  );
}

export function GraduationPanel({ me }) {
  const [rows, reload, error] = useList("/registrar/graduation");
  const [note, setNote] = useState("");
  const dean = me.role === "dean";
  const decide = async (row, decision) => {
    let text = "";
    if (decision === "reject") { text = ask(`Why is ${row.name}'s application being rejected?`); if (!text) return; }
    else if (decision === "endorse" || decision === "approve") text = ask("Add a note for the student (optional).") ?? "";
    try { await api(`/registrar/graduation/${row.id}/decide`, "POST", { decision, note: text }); setNote(""); reload(); } catch (reason) { setNote(reason.message); reload(); }
  };
  return (
    <section className="psec">
      <div className="sec-head"><h2>Applications for graduation</h2><p className="muted">{dean ? "Endorse students from your college to the registrar." : "Approve applications the deans have endorsed."}</p></div>
      {note && <p className="err" role="alert">{note}</p>}
      {error ? <p className="err" role="alert">{error}</p> : (
        <div className="tablewrap"><table className="subjects">
          <thead><tr><th>Student</th><th>College</th><th className="num">GWA</th><th>Honors</th><th className="num">Units left</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{(rows || []).map((r) => (
            <tr key={r.id}>
              <td data-label="Student"><b>{r.name}</b><br /><span className="muted">{r.student_id} · filed {day(r.created_at)}</span></td>
              <td data-label="College">{r.college_code}</td>
              <td data-label="GWA" className="num">{r.gwa ?? "—"}</td>
              <td data-label="Honors">{r.honors || "—"}</td>
              <td data-label="Units left" className="num">{r.remaining_units}</td>
              <td data-label="Status"><StatusBadge status={r.status} />
                {r.unmet.length > 0 && <><br /><span className="err">Unmet: {r.unmet.join(", ")}</span></>}
                {(r.dean_note || r.registrar_note) && <><br /><span className="muted">{[r.dean_note && `Dean: ${r.dean_note}`, r.registrar_note && `Registrar: ${r.registrar_note}`].filter(Boolean).join(" · ")}</span></>}
              </td>
              <td className="row-actions">
                {dean && r.status === "submitted" && <><button className="mini" type="button" onClick={() => decide(r, "endorse")}>Endorse</button><button className="mini ghost" type="button" onClick={() => decide(r, "reject")}>Reject</button></>}
                {!dean && r.status === "endorsed" && <button className="mini" type="button" onClick={() => decide(r, "approve")}>Approve</button>}
                {!dean && ["submitted", "endorsed"].includes(r.status) && <button className="mini ghost" type="button" onClick={() => decide(r, "reject")}>Reject</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {rows && !rows.length && <p className="panel soon">No applications for graduation yet.</p>}
      <p className="muted">Honors are projected from the weighted average (Cum Laude 1.75 or better, Magna 1.45, Summa 1.20) and are verified by the registrar.</p>
    </section>
  );
}
