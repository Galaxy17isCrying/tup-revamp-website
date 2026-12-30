import { useEffect, useState } from "react";
import SiteLayout from "./SiteLayout";
import Messages from "./Messages";
import HelpDesk from "./HelpDesk";
import { fmt } from "./time";
import Dashboard from "./staff/Dashboard";
import { ClassesPanel, MyEvaluationsPanel, SchedulePanel } from "./staff/Teaching";
import { FacultyEvaluationsPanel, GradeSheetsPanel, GraduationPanel } from "./staff/Review";
import StudentsPanel from "./staff/Students";
import AdmissionsPanel, { RequestsPanel } from "./staff/Admissions";
import { AccountsPanel as UitcAccounts, AuditPanel, SystemPanel, TicketsPanel } from "./staff/Uitc";
import VisitorsPanel from "./staff/Visitors";
import RatingsPanel from "./staff/Ratings";
import StandingsPanel from "./staff/Standings";
import { api, DAYS, Filters, Form, ORD, ROLE_NAMES, StatusBadge, TERMS, useList, YEARS, downloadCsv } from "./staff/shared";

const TABS = {
  registrar: ["Dashboard", "Admissions", "Students", "Sections", "Subjects", "Requests", "Grade sheets", "Graduation", "Standings", "Ratings", "Visitors", "Accounts", "Messages", "IT Help", "Password"],
  dean: ["Dashboard", "Sections", "Subjects", "Teachers", "Students", "Grade sheets", "Evaluations", "Graduation", "Messages", "IT Help", "Password"],
  teacher: ["Dashboard", "Classes", "Schedule", "Evaluations", "Messages", "IT Help", "Password"],
  uitc: ["Dashboard", "Tickets", "Accounts", "System", "Standings", "Ratings", "Visitors", "Audit log", "Password"],
};
const ROLE = ROLE_NAMES;

function SubjectsPanel({ me }) {
  const [rows, reload, error] = useList("/subjects");
  const [q, setQ] = useState("");
  const registrar = me.role === "registrar";
  const shown = (rows || []).filter((r) => `${r.code} ${r.title}`.toLowerCase().includes(q.toLowerCase()));
  const fields = [
    { key: "code", label: "Subject code" }, { key: "title", label: "Title" },
    { key: "lec_units", label: "Lecture units", type: "number", min: 0, max: 9 }, { key: "lab_units", label: "Lab units", type: "number", min: 0, max: 9 },
    ...(registrar ? [{ key: "college_code", label: "College", options: me.colleges.map((c) => [c.code, `${c.code} - ${c.name}`]), placeholder: "Choose..." }] : []),
    { key: "year_level", label: "Year level", options: YEARS }, { key: "term", label: "Semester", options: TERMS },
  ];
  return (
    <>
      <Form title="Add a subject" submitLabel="Add subject" fields={fields}
        initial={{ code: "", title: "", lec_units: "3", lab_units: "0", college_code: "", year_level: 1, term: 1 }}
        action={(v) => api("/subjects", "POST", { ...v, lec_units: +v.lec_units, lab_units: +v.lab_units, year_level: +v.year_level, term: +v.term })} onDone={reload} />
      <section className="psec">
        <div className="sec-head"><h2>Subject catalog</h2><input className="sfilter" type="search" aria-label="Filter subjects" placeholder="Filter by code or title" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {error ? <p className="err" role="alert">{error}</p> : (
          <div className="tablewrap"><table className="subjects">
            <thead><tr><th>Code</th><th>Title</th><th className="num">Lec</th><th className="num">Lab</th><th>College</th><th>Level</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id}>
                <td data-label="Code"><b>{r.code}</b></td><td data-label="Title">{r.title}</td>
                <td data-label="Lec" className="num">{r.lec_units}</td><td data-label="Lab" className="num">{r.lab_units}</td>
                <td data-label="College">{r.college_code}</td><td data-label="Level">{ORD[r.year_level - 1]} yr, {ORD[r.term - 1]} sem</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {rows && !shown.length && <p className="muted">No subjects match.</p>}
      </section>
    </>
  );
}

function SectionsPanel({ me }) {
  const [rows, reload, error] = useList("/offerings");
  const [subjects] = useList("/subjects");
  const [users] = useList("/users");
  const [note, setNote] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const teachers = (users || []).filter((u) => u.role === "teacher");
  const count = (f) => (rows || []).filter(f).length;
  const shown = (rows || []).filter((r) => filter === "all" ? true : filter === "unassigned" ? !r.teacher_id : r.enrolled === 0);
  const assign = async (id, teacher_id) => {
    setNote("");
    try { await api(`/offerings/${id}/teacher`, "PATCH", { teacher_id: teacher_id || null }); reload(); }
    catch (reason) { setNote(reason.message); reload(); }
  };
  const remove = async (r) => {
    if (!window.confirm(`Delete ${r.code} ${r.section}?`)) return;
    try { await api(`/offerings/${r.id}`, "DELETE"); setNote(""); setEditing(null); reload(); } catch (reason) { setNote(reason.message); }
  };
  const exportCsv = () => downloadCsv("sections.csv", [["Subject", "Title", "Section", "Day", "Start", "End", "Room", "Teacher", "Enrolled", "Capacity"], ...(rows || []).map((r) => [r.code, r.title, r.section, r.day, r.start, r.end, r.room, r.teacher, r.enrolled, r.capacity])]);
  const fields = [
    { key: "subject_id", label: "Subject", options: (subjects || []).map((s) => [s.id, `${s.code} - ${s.title}`]), placeholder: "Choose..." },
    { key: "section", label: "Section", hint: "Example: BSIT-1A-M" },
    { key: "teacher_id", label: "Teacher", options: teachers.map((t) => [t.id, `${t.name} (${t.college_code})`]), placeholder: "Assign later", required: false },
    { key: "day", label: "Day", options: DAYS.map((d) => [d, d]) },
    { key: "start", label: "Starts", type: "time" }, { key: "end", label: "Ends", type: "time" },
    { key: "room", label: "Room", required: false }, { key: "capacity", label: "Capacity", type: "number", min: 1, max: 200 },
  ];
  const edited = editing && (rows || []).find((r) => r.id === editing);
  return (
    <>
      <Form title={`Open a section for ${me.sy}, ${ORD[me.term - 1]} semester`} submitLabel="Add section" fields={fields}
        initial={{ subject_id: "", section: "", teacher_id: "", day: "Mon", start: "07:00", end: "10:00", room: "", capacity: 40 }}
        action={(v) => api("/offerings", "POST", { ...v, subject_id: +v.subject_id, teacher_id: v.teacher_id ? +v.teacher_id : null, capacity: +v.capacity })} onDone={reload} />
      <section className="psec">
        <div className="sec-head"><h2>Sections this semester</h2></div>
        <Filters value={filter} onChange={setFilter} options={[["all", "All", (rows || []).length], ["unassigned", "No teacher", count((r) => !r.teacher_id)], ["empty", "No students", count((r) => r.enrolled === 0)]]} />
        {note && <p className="err" role="alert">{note}</p>}
        {error ? <p className="err" role="alert">{error}</p> : (
          <div className="tablewrap"><table className="subjects">
            <thead><tr><th>Subject</th><th>Section</th><th>Schedule</th><th>Room</th><th>Teacher</th><th className="num">Enrolled</th><th>Grades</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id}>
                <td data-label="Subject"><b>{r.code}</b><br /><span className="muted">{r.title}</span></td>
                <td data-label="Section">{r.section}</td>
                <td data-label="Schedule">{r.day} {fmt(r.start)} - {fmt(r.end)}</td>
                <td data-label="Room">{r.room}</td>
                <td data-label="Teacher">
                  <select className="inline" aria-label={`Teacher for ${r.code} ${r.section}`} value={r.teacher_id || ""} onChange={(e) => assign(r.id, e.target.value)}>
                    <option value="">Unassigned</option>
                    {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </td>
                <td data-label="Enrolled" className={`num${r.enrolled >= r.capacity ? " over" : ""}`}>{r.enrolled}/{r.capacity}</td>
                <td data-label="Grades"><StatusBadge status={r.sheet_status} /></td>
                <td className="row-actions"><button className="mini ghost" type="button" aria-pressed={editing === r.id} onClick={() => setEditing(editing === r.id ? null : r.id)}>Edit</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <div className="btn-row"><button className="ghost" type="button" onClick={exportCsv}>Export CSV</button></div>
      </section>
      {edited && (
        <>
          <Form key={edited.id} id={`edit-${edited.id}`} title={`Change ${edited.code} ${edited.section}`} submitLabel="Save changes" fields={[
            { key: "day", label: "Day", options: DAYS.map((d) => [d, d]) }, { key: "start", label: "Starts", type: "time" }, { key: "end", label: "Ends", type: "time" },
            { key: "room", label: "Room" }, { key: "capacity", label: "Capacity", type: "number", min: 1, max: 200 },
          ]} initial={{ day: edited.day, start: edited.start, end: edited.end, room: edited.room, capacity: edited.capacity }}
          action={(v) => api(`/offerings/${edited.id}`, "PATCH", { ...v, capacity: +v.capacity })} onDone={() => { reload(); }} />
          <button className="linkbtn" type="button" onClick={() => remove(edited)}>Delete this section</button>
        </>
      )}
    </>
  );
}

function AccountsPanel({ me }) {
  const [rows, reload, error] = useList("/users");
  const registrar = me.role === "registrar";
  const remove = async (user) => {
    if (!window.confirm(`Remove ${user.name} (${user.username})?`)) return;
    try { await api(`/users/${user.id}`, "DELETE"); reload(); } catch (reason) { window.alert(reason.message); }
  };
  const fields = [
    ...(registrar ? [{ key: "role", label: "Role", options: [["dean", "Dean"], ["teacher", "Teacher"]] },
      { key: "college_code", label: "College", options: me.colleges.map((c) => [c.code, `${c.code} - ${c.name}`]), placeholder: "Choose..." }] : []),
    { key: "name", label: "Full name" }, { key: "username", label: "Username", hint: "Letters, numbers and dashes. Example: TCH-107" },
    { key: "password", label: "Temporary password", type: "password", hint: "12+ characters, upper and lower case, a number and a symbol." },
  ];
  return (
    <>
      <Form title={registrar ? "Add a dean or teacher" : "Add a teacher"} submitLabel="Create account" fields={fields}
        initial={{ role: "dean", college_code: "", name: "", username: "", password: "" }} action={(v) => api("/users", "POST", v)} onDone={reload} />
      <section className="psec">
        <div className="sec-head"><h2>{registrar ? "Deans and teachers" : `Teachers, ${me.college_code}`}</h2><p className="muted">Teaching load this semester. Over 24 units is highlighted.</p></div>
        {error ? <p className="err" role="alert">{error}</p> : (
          <div className="tablewrap"><table className="subjects">
            <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>College</th><th className="num">Sections</th><th className="num">Units</th><th className="num">Hours/wk</th>{registrar && <th><span className="sr-only">Actions</span></th>}</tr></thead>
            <tbody>{(rows || []).map((u) => (
              <tr key={u.id}>
                <td data-label="Name"><b>{u.name}</b></td><td data-label="Username">{u.username}</td><td data-label="Role">{ROLE[u.role]}</td><td data-label="College">{u.college_code}</td>
                <td data-label="Sections" className="num">{u.role === "teacher" ? u.sections : "—"}</td><td data-label="Units" className={`num${u.units > 24 ? " over" : ""}`}>{u.role === "teacher" ? u.units : "—"}</td><td data-label="Hours/wk" className="num">{u.role === "teacher" ? u.hours : "—"}</td>
                {registrar && <td><button className="linkbtn" type="button" onClick={() => remove(u)}>Remove</button></td>}
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

function PasswordPanel({ me }) {
  return <>
    {me.password_change_required && <p className="panel" role="status">Change your temporary password before using the staff portal.</p>}
    <Form title="Change your password" submitLabel="Update password" fields={[
      { key: "oldPassword", label: "Current password", type: "password" },
      { key: "newPassword", label: "New password", type: "password", hint: "12+ characters, upper and lower case, a number and a symbol." },
    ]} initial={{ oldPassword: "", newPassword: "" }} action={(v) => api("/password", "POST", v)}
    onDone={me.password_change_required ? () => window.location.reload() : undefined} />
  </>;
}


const ITHelp = () => <HelpDesk url="/api/staff/uitc/my-tickets" signInUrl="/staff-access.html" />;

const TAB_PANELS = {
  Ratings: RatingsPanel, Visitors: VisitorsPanel,
  Subjects: SubjectsPanel, Sections: SectionsPanel, Accounts: AccountsPanel, Teachers: AccountsPanel, Students: StudentsPanel, Classes: ClassesPanel, Schedule: SchedulePanel,
  Admissions: AdmissionsPanel, Requests: RequestsPanel, "Grade sheets": GradeSheetsPanel, Graduation: GraduationPanel, Messages, Password: PasswordPanel,
  Tickets: TicketsPanel, System: SystemPanel, Standings: StandingsPanel, "Audit log": AuditPanel,
};

export default function StaffPage() {
  const [content, setContent] = useState(null);
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");
  const [badges, setBadges] = useState({});
  const [tab, setTab] = useState(() => decodeURIComponent(location.hash.slice(1)));

  useEffect(() => {
    Promise.all([fetch("/api/content").then((r) => r.json()), api("/me")]).then(([c, m]) => { setContent(c); setMe(m); }).catch((e) => setError(e.message));
    const onHash = () => setTab(decodeURIComponent(location.hash.slice(1)));
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  // Tab badges show how many things wait in each place; refreshed whenever the person changes tab.
  useEffect(() => {
    if (me) api("/dashboard").then((d) => setBadges(d.attention.reduce((all, a) => ({ ...all, [a.tab]: (all[a.tab] || 0) + a.count }), {}))).catch(() => {});
  }, [me, tab]);

  if (error) return <main className="wrap"><h1>Staff portal unavailable</h1><p role="alert">{error}</p></main>;
  if (!content || !me) return <main className="wrap"><p role="status">Loading...</p></main>;

  const tabs = me.password_change_required ? ["Password"] : TABS[me.role];
  const active = tabs.includes(tab) ? tab : tabs[0];
  const college = content.colleges.find((c) => c.code === me.college_code);
  document.title = `${active} - ${ROLE[me.role]} - Coding University`;
  const signOut = async () => { await api("/logout", "POST").catch(() => {}); window.location.href = "/staff-access.html"; };
  const Panel = active === "Dashboard" ? Dashboard
    : active === "Evaluations" ? (me.role === "teacher" ? MyEvaluationsPanel : FacultyEvaluationsPanel)
    : active === "Accounts" && me.role === "uitc" ? UitcAccounts
    : active === "IT Help" ? ITHelp
    : TAB_PANELS[active];

  return (
    <SiteLayout data={content}>
      <div className="portal-head"><div className="wrap">
        <div>
          <p className="eyebrow">{ROLE[me.role]} portal</p>
          <h1>Welcome, {me.name}</h1>
          <p className="meta">{college ? `${college.name} · ` : ""}{me.sy} · {ORD[me.term - 1]} Semester</p>
        </div>
        <button className="btn gold" type="button" onClick={signOut}>Sign out</button>
      </div></div>
      <div className="wrap">
        <nav className="ptabs" aria-label="Staff portal">
          <ul>{tabs.map((t) => <li key={t}><a href={`#${encodeURIComponent(t)}`} aria-current={t === active ? "page" : undefined}>{t}{badges[t] > 0 && <span className="tab-badge" aria-label={`${badges[t]} waiting`}>{badges[t]}</span>}</a></li>)}</ul>
        </nav>
        <Panel me={me} />
      </div>
    </SiteLayout>
  );
}
