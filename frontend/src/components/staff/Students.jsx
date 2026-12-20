import { useMemo, useState } from "react";
import { fmt } from "../time";
import { api, Badge, downloadCsv, Filters, Form, Meter, ORD, StatusBadge, useList, YEARS } from "./shared";

const STANDING = { passed: "ok", enrolled: "info", failed: "bad", inc: "warn", dropped: "bad", todo: "neutral", ungraded: "warn" };

export default function StudentsPanel({ me }) {
  const registrar = me.role === "registrar";
  const [students, reloadStudents, error] = useList("/students");
  const [sections, reloadSections] = useList("/offerings");
  const [year, setYear] = useState(0);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const [blockResult, setBlockResult] = useState(null);
  const collegeOptions = me.colleges.map((c) => [c.code, `${c.code} - ${c.name}`]);
  const blocks = registrar ? [...new Set((sections || []).map((o) => o.section))].sort() : [];
  const shown = useMemo(() => (students || []).filter((s) => (!year || s.year_level === year) && `${s.student_id} ${s.name}`.toLowerCase().includes(q.toLowerCase())), [students, year, q]);
  const exportCsv = () => downloadCsv("students.csv", [["Student number", "Name", "Year", "College", "GWA", "Units earned"], ...shown.map((s) => [s.student_id, s.name, s.year_level, s.college_code, s.gwa, s.units_earned])]);
  const studentOptions = (students || []).map((s) => [s.student_id, `${s.name} (${s.student_id})`]);

  return (
    <>
      {registrar && (
        <div className="two-forms">
          <Form title="Enroll a student in a section" submitLabel="Enroll" fields={[
            { key: "student_id", label: "Student", options: studentOptions, placeholder: "Choose..." },
            { key: "offering_id", label: "Section", options: (sections || []).map((o) => [o.id, `${o.code} ${o.section} - ${o.day} ${fmt(o.start)} (${o.enrolled}/${o.capacity})`]), placeholder: "Choose..." },
          ]} initial={{ student_id: "", offering_id: "" }} action={(v) => api("/enroll", "POST", { ...v, offering_id: +v.offering_id })} onDone={reloadSections} />
          <div>
            <Form title="Enroll a student in a whole block" submitLabel="Enroll in block" fields={[
              { key: "student_id", label: "Student", options: studentOptions, placeholder: "Choose..." },
              { key: "section", label: "Block", options: blocks.map((b) => [b, b]), placeholder: "Choose..." },
            ]} initial={{ student_id: "", section: "" }} action={async (v) => { setBlockResult(await api("/registrar/enroll-block", "POST", v)); }} onDone={reloadSections} />
            {blockResult && (
              <div className="callout" role="status">
                <b>{blockResult.enrolled.length} subject{blockResult.enrolled.length === 1 ? "" : "s"} added.</b>
                {blockResult.skipped.length > 0 && <ul>{blockResult.skipped.map((s) => <li key={s.code}>{s.code}: {s.reason}</li>)}</ul>}
              </div>
            )}
          </div>
          <Form title="Add a student" submitLabel="Create student" fields={[
            { key: "name", label: "Full name" }, { key: "student_id", label: "Student number", hint: "Format CUT-26-1234. Also the username." },
            { key: "birthdate", label: "Birthdate", type: "date" }, { key: "year_level", label: "Year level", options: YEARS },
            { key: "college_code", label: "College", options: collegeOptions, placeholder: "Choose..." },
            { key: "password", label: "Temporary password", type: "password", hint: "12+ characters, upper and lower case, a number and a symbol." },
          ]} initial={{ name: "", student_id: "", birthdate: "", year_level: 1, college_code: "", password: "" }}
          action={(v) => api("/students", "POST", { ...v, year_level: +v.year_level })} onDone={reloadStudents} />
        </div>
      )}
      <section className="psec">
        <div className="sec-head"><h2>Students</h2><p className="muted">{shown.length} of {(students || []).length} shown · {me.sy}</p></div>
        <Filters value={year} onChange={setYear} options={[[0, "All years"], ...YEARS.map(([v, l]) => [v, l])]} search={q} onSearch={setQ} placeholder="Search by name or number" />
        {error ? <p className="err" role="alert">{error}</p> : (
          <div className="tablewrap"><table className="subjects">
            <thead><tr><th>Number</th><th>Name</th><th>Year</th><th>College</th><th className="num">GWA</th><th className="num">Units</th><th>Standing</th><th><span className="sr-only">Record</span></th></tr></thead>
            <tbody>{shown.map((s) => (
              <tr key={s.student_id}>
                <td data-label="Number"><b>{s.student_id}</b></td><td data-label="Name">{s.name}</td><td data-label="Year">{ORD[s.year_level - 1]}</td><td data-label="College">{s.college_code || "—"}</td>
                <td data-label="GWA" className="num">{s.gwa ?? "—"}</td><td data-label="Units" className="num">{s.units_earned}</td>
                <td data-label="Standing">{s.disabled ? <Badge kind="bad">account disabled</Badge> : s.at_risk ? <Badge kind="warn">{s.at_risk} to resolve</Badge> : <Badge kind="ok">good</Badge>}</td>
                <td className="row-actions"><button className="mini ghost" type="button" aria-pressed={open === s.student_id} onClick={() => setOpen(open === s.student_id ? null : s.student_id)}>{open === s.student_id ? "Close" : "Record"}</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <div className="btn-row"><button className="ghost" type="button" onClick={exportCsv}>Export CSV</button></div>
      </section>
      {open && <StudentRecord key={open} id={open} me={me} onChanged={() => { reloadStudents(); reloadSections(); }} />}
    </>
  );
}

function StudentRecord({ id, me, onChanged }) {
  const registrar = me.role === "registrar";
  const [data, reload, error] = useList(`/registrar/students/${id}/record`);
  const [note, setNote] = useState("");
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading student record...</p>;
  const { student, current, curriculum, graduation } = data;
  const { totals } = curriculum;
  const drop = async (row) => {
    if (!window.confirm(`Drop ${student.name} from ${row.code} ${row.section}?`)) return;
    try { await api(`/registrar/students/${id}/enrollments/${row.offering_id}`, "DELETE"); setNote(""); reload(); onChanged(); } catch (reason) { setNote(reason.message); }
  };
  const groups = [1, 2, 3, 4].flatMap((y) => [1, 2].map((t) => ({ y, t, rows: curriculum.subjects.filter((r) => r.year === y && r.term === t) }))).filter((g) => g.rows.length);
  return (
    <section className="psec record" aria-labelledby="record-h">
      <div className="sec-head"><h2 id="record-h">{student.name}</h2><p className="muted">{student.student_id} · {student.program} · {ORD[student.year_level - 1]} year · {student.college_code}</p></div>
      <dl className="grade-stats">
        <div><dt>Weighted average</dt><dd>{totals.gwa ?? "—"}<span> / 5.00 scale</span></dd></div>
        <div><dt>Units earned</dt><dd>{totals.earned}<span> of {totals.required}</span></dd></div>
        <div><dt>To resolve</dt><dd>{totals.failed + totals.inc + totals.dropped}<span> failed, INC or dropped</span></dd></div>
      </dl>
      <Meter value={totals.earned} max={totals.required} label="Curriculum completed" />
      {graduation && <p className="callout">Graduation application: <StatusBadge status={graduation} /></p>}
      {registrar && (
        <Form title="Update standing" submitLabel="Update student" fields={[
          { key: "year_level", label: "Year level", options: YEARS }, { key: "college_code", label: "College", options: me.colleges.map((c) => [c.code, `${c.code} - ${c.name}`]) },
        ]} initial={{ year_level: student.year_level, college_code: student.college_code || "" }} id={`standing-${id}`}
        action={(v) => api(`/registrar/students/${id}`, "PATCH", { year_level: +v.year_level, college_code: v.college_code })} onDone={() => { reload(); onChanged(); }} />
      )}
      <h3 className="eval-term">Enrolled this semester</h3>
      {note && <p className="err" role="alert">{note}</p>}
      {current.length === 0 ? <p className="panel soon">Not enrolled in any section this semester.</p> : (
        <div className="tablewrap"><table className="subjects">
          <thead><tr><th>Subject</th><th>Schedule</th><th>Teacher</th><th className="num">Units</th><th className="num">Grade</th>{registrar && <th><span className="sr-only">Drop</span></th>}</tr></thead>
          <tbody>{current.map((r) => (
            <tr key={r.offering_id}>
              <td data-label="Subject"><b>{r.code}</b> {r.section}<br /><span className="muted">{r.title}</span></td>
              <td data-label="Schedule">{r.day} {fmt(r.start)} - {fmt(r.end)}<br /><span className="muted">{r.room}</span></td>
              <td data-label="Teacher">{r.teacher || "TBA"}</td><td data-label="Units" className="num">{r.units}</td><td data-label="Grade" className="num">{r.grade || "—"}</td>
              {registrar && <td className="row-actions">{!r.grade && <button className="mini ghost" type="button" onClick={() => drop(r)}>Drop</button>}</td>}
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <h3 className="eval-term">Curriculum progress</h3>
      <div className="curriculum">{groups.map((g) => (
        <details key={`${g.y}${g.t}`} open={g.rows.some((r) => ["failed", "inc", "dropped", "enrolled"].includes(r.status))}>
          <summary>{ORD[g.y - 1]} year, {ORD[g.t - 1]} semester <span className="muted">{g.rows.filter((r) => r.status === "passed").length}/{g.rows.length} passed</span></summary>
          <ul>{g.rows.map((r) => <li key={r.code}><b>{r.code}</b><span>{r.title}</span><i>{r.units}u</i><span>{r.grade || ""}</span><Badge kind={STANDING[r.status]}>{r.status}</Badge></li>)}</ul>
        </details>
      ))}</div>
    </section>
  );
}
