import { useEffect, useMemo, useState } from "react";
import { fmt } from "../time";
import { Timetable } from "../PortalPage";
import { api, Badge, day, downloadCsv, Meter, ORD, StatusBadge, useList } from "./shared";

const SHEET_HELP = {
  open: "Enter grades, save, then submit the sheet to your dean.",
  returned: "Your dean returned this sheet. Fix the grades and submit again.",
  submitted: "Waiting for your dean's review. Grades are locked.",
  approved: "Approved by your dean. The registrar will finalize it.",
  final: "Finalized by the registrar. Grades are locked.",
};
const MARKS = [["present", "Present"], ["late", "Late"], ["absent", "Absent"], ["excused", "Excused"]];

export function ClassesPanel({ me }) {
  const [classes, reload, error] = useList("/classes");
  const [open, setOpen] = useState(null);
  const current = open && (classes || []).find((c) => c.id === open);
  return (
    <>
      <section className="psec">
        <div className="sec-head"><h2>My classes</h2><p className="muted">{me.sy}, {ORD[me.term - 1]} semester</p></div>
        {error && <p className="err" role="alert">{error}</p>}
        {classes && !classes.length && <p className="panel soon">No classes are assigned to you this semester.</p>}
        <ul className="classes">{(classes || []).map((c) => (
          <li key={c.id}><button type="button" aria-pressed={open === c.id} onClick={() => setOpen(c.id)}>
            <b>{c.code}</b><span>{c.title}</span><span className="muted">{c.section} · {c.day} {fmt(c.start)} - {fmt(c.end)} · {c.room}</span>
            <Meter value={c.graded} max={c.enrolled} label={`${c.graded} of ${c.enrolled} graded`} />
            <i>{c.graded}/{c.enrolled} graded</i><StatusBadge status={c.sheet_status} />
          </button></li>
        ))}</ul>
      </section>
      {current && <ClassWork key={current.id} cls={current} scale={me.grades} reloadClasses={reload} />}
    </>
  );
}

function ClassWork({ cls, scale, reloadClasses }) {
  const [view, setView] = useState("grades");
  return (
    <section className="psec" aria-labelledby="class-h">
      <div className="sec-head"><h2 id="class-h">{cls.code} · {cls.section}</h2>
        <div className="chips" role="group" aria-label="Class tools">
          {[["grades", "Grades"], ["attendance", "Attendance"]].map(([v, l]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{l}</button>)}
        </div>
      </div>
      {view === "grades" ? <Roster cls={cls} scale={scale} reloadClasses={reloadClasses} /> : <Attendance cls={cls} />}
    </section>
  );
}

const bucket = (g) => (!g ? "none" : g === "INC" || g === "DRP" ? "inc" : g === "5.00" ? "fail" : Number(g) <= 1.75 ? "high" : "pass");
const BUCKETS = [["high", "1.00 to 1.75"], ["pass", "2.00 to 3.00"], ["fail", "5.00"], ["inc", "INC / DRP"], ["none", "Not graded"]];

function Roster({ cls, scale, reloadClasses }) {
  const [rows, setRows] = useState(null);
  const [edits, setEdits] = useState({});
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const locked = !["open", "returned"].includes(cls.sheet_status);
  const load = () => api(`/classes/${cls.id}/roster`).then((r) => { setRows(r); setEdits({}); }).catch((e) => setNote({ ok: false, text: e.message }));
  useEffect(() => { load(); }, [cls.id]);
  const value = (r) => (r.enrollment_id in edits ? edits[r.enrollment_id] : r.grade || "");
  const dirty = Object.keys(edits).length;
  const counts = useMemo(() => Object.fromEntries(BUCKETS.map(([k]) => [k, (rows || []).filter((r) => bucket(value(r)) === k).length])), [rows, edits]);
  const allGraded = rows && rows.length > 0 && rows.every((r) => value(r));

  const save = async () => {
    setBusy(true); setNote(null);
    try {
      await api(`/teaching/classes/${cls.id}/grades`, "PUT", { grades: Object.entries(edits).map(([id, grade]) => ({ enrollment_id: Number(id), grade })) });
      await load(); reloadClasses(); setNote({ ok: true, text: "Grades saved. Students can see them right away." });
    } catch (reason) { setNote({ ok: false, text: reason.message }); } finally { setBusy(false); }
  };
  const submit = async () => {
    if (!window.confirm("Submit this grade sheet to your dean? You will not be able to change grades unless it is returned.")) return;
    setBusy(true); setNote(null);
    try { await api(`/teaching/classes/${cls.id}/submit`, "POST"); reloadClasses(); setNote({ ok: true, text: "Grade sheet submitted to your dean." }); }
    catch (reason) { setNote({ ok: false, text: reason.message }); } finally { setBusy(false); }
  };
  const fillBlank = (grade) => setEdits((e) => ({ ...e, ...Object.fromEntries((rows || []).filter((r) => !value(r)).map((r) => [r.enrollment_id, grade])) }));
  const exportCsv = () => downloadCsv(`${cls.code}-${cls.section}-grades.csv`, [["Student number", "Name", "Grade"], ...(rows || []).map((r) => [r.student_id, r.name, value(r)])]);

  if (!rows) return <p role="status">{note?.text || "Loading class list..."}</p>;
  return (
    <>
      <div className="callout"><StatusBadge status={cls.sheet_status} /> <span>{SHEET_HELP[cls.sheet_status]}</span>{cls.sheet_note && cls.sheet_status === "returned" && <p><b>Note from reviewer:</b> {cls.sheet_note}</p>}</div>
      <div className="distribution" aria-label="Grade distribution">
        {BUCKETS.map(([k, label]) => <div key={k} className={`dist-${k}`}><b>{counts[k]}</b><span>{label}</span></div>)}
      </div>
      <div className="tablewrap"><table className="subjects">
        <thead><tr><th>Student number</th><th>Name</th><th>Grade</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.enrollment_id} className={r.enrollment_id in edits ? "edited" : ""}>
            <td data-label="Number">{r.student_id}</td><td data-label="Name"><b>{r.name}</b></td>
            <td data-label="Grade">
              <select className="inline" disabled={locked} aria-label={`Grade for ${r.name}`} value={value(r)} onChange={(e) => setEdits({ ...edits, [r.enrollment_id]: e.target.value })}>
                <option value="">Not graded</option>{scale.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </td>
          </tr>
        ))}</tbody>
      </table></div>
      {note && <p className={note.ok ? "snote ok" : "err"} role={note.ok ? "status" : "alert"}>{note.text}</p>}
      <div className="btn-row">
        {!locked && <>
          <button className="primary sbtn" type="button" disabled={busy || !dirty} onClick={save}>{dirty ? `Save ${dirty} change${dirty > 1 ? "s" : ""}` : "No changes"}</button>
          <button className="ghost" type="button" disabled={busy} onClick={() => fillBlank("1.00")}>Fill blanks with 1.00</button>
          <button className="ghost" type="button" disabled={busy || dirty > 0 || !allGraded} onClick={submit} title={dirty ? "Save your changes first" : !allGraded ? "Every student needs a grade (use INC if incomplete)" : ""}>Submit to dean</button>
        </>}
        <button className="ghost" type="button" onClick={exportCsv}>Export CSV</button>
      </div>
      <p className="muted">1.00 is the highest, 3.00 the lowest pass, 5.00 fails. INC is incomplete, DRP is dropped. Saved grades are visible to students immediately; submitting sends the sheet for approval.</p>
    </>
  );
}

function Attendance({ cls }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const [date, setDate] = useState(today);
  const [data, setData] = useState(null);
  const [marks, setMarks] = useState({});
  const [note, setNote] = useState(null);
  const load = (d) => api(`/teaching/classes/${cls.id}/attendance?date=${d}`).then((r) => { setData(r); setMarks(Object.fromEntries(r.rows.filter((x) => x.status).map((x) => [x.enrollment_id, x.status]))); }).catch((e) => setNote({ ok: false, text: e.message }));
  useEffect(() => { load(date); }, [date]);
  const save = async () => {
    setNote(null);
    const rows = data.rows.map((r) => ({ enrollment_id: r.enrollment_id, status: marks[r.enrollment_id] || "present" }));
    try { await api(`/teaching/classes/${cls.id}/attendance`, "PUT", { date, marks: rows }); await load(date); setNote({ ok: true, text: `Attendance for ${date} saved.` }); }
    catch (reason) { setNote({ ok: false, text: reason.message }); }
  };
  if (!data) return <p role="status">{note?.text || "Loading attendance..."}</p>;
  const recorded = data.rows.some((r) => r.status);
  return (
    <>
      <div className="toolbar">
        <div className="field inline-field"><label htmlFor="att-date">Class date</label><input id="att-date" type="date" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
        <p className="muted">{recorded ? "Attendance already recorded for this date. Saving will update it." : "Not recorded yet. Unmarked students are saved as present."}</p>
      </div>
      <div className="tablewrap"><table className="subjects">
        <thead><tr><th>Student</th><th>Today</th><th className="num">Present</th><th className="num">Late</th><th className="num">Absent</th><th className="num">Excused</th></tr></thead>
        <tbody>{data.rows.map((r) => (
          <tr key={r.enrollment_id}>
            <td data-label="Student"><b>{r.name}</b><br /><span className="muted">{r.student_id}</span></td>
            <td data-label="Today"><div className="segmented" role="radiogroup" aria-label={`Attendance for ${r.name}`}>
              {MARKS.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={(marks[r.enrollment_id] || "") === v} className={`seg-${v}`} onClick={() => setMarks({ ...marks, [r.enrollment_id]: v })}>{l}</button>)}
            </div></td>
            <td data-label="Present" className="num">{r.present}</td><td data-label="Late" className="num">{r.late}</td>
            <td data-label="Absent" className="num">{r.absent}</td><td data-label="Excused" className="num">{r.excused}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {note && <p className={note.ok ? "snote ok" : "err"} role={note.ok ? "status" : "alert"}>{note.text}</p>}
      <div className="btn-row">
        <button className="primary sbtn" type="button" onClick={save}>Save attendance</button>
        <button className="ghost" type="button" onClick={() => setMarks(Object.fromEntries(data.rows.map((r) => [r.enrollment_id, "present"])))}>Mark everyone present</button>
      </div>
      {data.sessions.length > 0 && <p className="muted">Recorded dates: {data.sessions.slice(0, 8).map(day).join(", ")}{data.sessions.length > 8 ? "..." : ""}</p>}
    </>
  );
}

export function SchedulePanel({ me }) {
  const [classes, , error] = useList("/classes");
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!classes) return <p role="status">Loading schedule...</p>;
  const subs = classes.map((c) => ({ ...c, kind: c.lec_units === 0 && c.lab_units > 0 ? "Laboratory" : "Lecture" }));
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", ...(subs.some((s) => s.day === "Sun") ? ["Sun"] : [])];
  const now = new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: "Asia/Manila" });
  const hours = subs.reduce((n, c) => n + (Number(c.end.slice(0, 2)) * 60 + Number(c.end.slice(3)) - Number(c.start.slice(0, 2)) * 60 - Number(c.start.slice(3))) / 60, 0);
  return (
    <section className="psec">
      <div className="sec-head"><h2>Weekly teaching schedule</h2><p className="muted">{me.sy}, {ORD[me.term - 1]} semester · {subs.length} classes · {hours.toFixed(1)} hours a week</p></div>
      {subs.length === 0 ? <p className="panel soon">No classes are assigned to you this semester.</p> : <Timetable subs={subs.map((c) => ({ ...c, title: `${c.section} · ${c.room}` }))} now={now} days={days} />}
    </section>
  );
}

const CRITERIA = [["teaching_effectiveness", "Teaching effectiveness"], ["subject_mastery", "Subject mastery"], ["communication", "Communication"], ["classroom_management", "Classroom management"], ["student_support", "Student support"], ["overall_rating", "Overall rating"]];

export function EvaluationResults({ result }) {
  return (
    <div className="eval-card">
      <div className="eval-head"><div><b>{result.responses}</b><span> response{result.responses === 1 ? "" : "s"}</span></div>{result.overall !== null && <div className="eval-score"><b>{result.overall.toFixed(2)}</b><span>/ 5 overall</span></div>}</div>
      {result.criteria ? (
        <ul className="eval-bars">{CRITERIA.map(([k, label]) => <li key={k}><span>{label}</span><Meter value={result.criteria[k]} max={5} label={label} /><b>{result.criteria[k].toFixed(2)}</b></li>)}</ul>
      ) : result.hidden ? <p className="muted">Detailed results appear once 3 or more students respond, so no one can be identified.</p> : <p className="muted">No responses yet.</p>}
      {result.comments.length > 0 && <><h4>Anonymous comments</h4><ul className="eval-comments">{result.comments.map((c, i) => <li key={i}>{c}</li>)}</ul></>}
    </div>
  );
}

export function MyEvaluationsPanel() {
  const [data, , error] = useList("/teaching/my-evaluations");
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading evaluation results...</p>;
  return (
    <section className="psec">
      <div className="sec-head"><h2>My faculty evaluation results</h2><p className="muted">Anonymous. Students are never named.</p></div>
      {data.terms.length === 0 && <p className="panel soon">No student has evaluated you yet.</p>}
      {data.terms.map((t) => <div key={`${t.sy}${t.term}`}><h3 className="eval-term">SY {t.sy} · {ORD[t.term - 1]} semester</h3><EvaluationResults result={t} /></div>)}
    </section>
  );
}
