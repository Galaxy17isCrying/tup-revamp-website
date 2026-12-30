import { useEffect, useState } from "react";
import { CATEGORY } from "../HelpDesk";
import { api, Badge, day, Filters, Secret, Stats, StatusBadge, useList } from "./shared";

const NEXT_STATUS = { open: [["in_progress", "Take it"]], in_progress: [["resolved", "Resolve"], ["open", "Release"]], resolved: [["closed", "Close"], ["in_progress", "Reopen"]], closed: [] };

export function TicketsPanel() {
  const [rows, reload, error] = useList("/uitc/tickets");
  const [filter, setFilter] = useState("active");
  const [note, setNote] = useState("");
  const active = (t) => ["open", "in_progress"].includes(t.status);
  const count = (f) => (rows || []).filter(f).length;
  const shown = (rows || []).filter((t) => (filter === "active" ? active(t) : filter === "all" ? true : t.status === filter));
  const update = async (t, patch) => {
    if (patch.status === "resolved") { const text = window.prompt("How was it resolved? The requester will see this."); if (!text) return; patch.resolution_note = text; }
    try { await api(`/uitc/tickets/${t.id}`, "PATCH", patch); setNote(""); reload(); } catch (reason) { setNote(reason.message); }
  };
  return (
    <section className="psec">
      <div className="sec-head"><h2>Support tickets</h2><p className="muted">High priority first, oldest first within each</p></div>
      <Filters value={filter} onChange={setFilter} options={[["active", "Active", count(active)], ["resolved", "Resolved", count((t) => t.status === "resolved")], ["closed", "Closed", count((t) => t.status === "closed")], ["all", "All", (rows || []).length]]} />
      {note && <p className="err" role="alert">{note}</p>}
      {error ? <p className="err" role="alert">{error}</p> : (
        <ul className="tickets wide">{shown.map((t) => (
          <li key={t.id}>
            <div><b>#{t.id} {t.subject}</b><StatusBadge status={t.status} /><StatusBadge status={t.priority} /></div>
            <p className="muted">{t.requester_name} ({t.requester_username}, {t.requester_type}) · {CATEGORY[t.category]} · {day(t.created_at)}{t.assignee ? ` · ${t.assignee}` : ""}</p>
            <p>{t.body}</p>
            {t.resolution_note && <p><b>Resolution:</b> {t.resolution_note}</p>}
            <div className="row-actions">
              {NEXT_STATUS[t.status].map(([s, l]) => <button key={s} className={`mini${s === "open" || s === "closed" ? " ghost" : ""}`} type="button" onClick={() => update(t, { status: s })}>{l}</button>)}
              {active(t) && <select className="inline" aria-label={`Priority for ticket ${t.id}`} value={t.priority} onChange={(e) => update(t, { priority: e.target.value })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select>}
            </div>
          </li>
        ))}</ul>
      )}
      {rows && !shown.length && <p className="panel soon">No tickets here.</p>}
    </section>
  );
}

export function AccountsPanel() {
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [rows, setRows] = useState(null);
  const [note, setNote] = useState("");
  const [secret, setSecret] = useState(null);
  const search = () => api(`/uitc/accounts?q=${encodeURIComponent(q)}${type ? `&type=${type}` : ""}`).then((r) => { setRows(r); setNote(""); }).catch((e) => setNote(e.message));
  useEffect(() => { const t = setTimeout(search, 250); return () => clearTimeout(t); }, [q, type]);
  const run = async (a, action, body, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    try {
      const result = await api(`/uitc/accounts/${a.type}/${a.id}/${action}`, "POST", body);
      if (result.temporary_password) setSecret({ title: `New password for ${result.username}`, lines: [["Username", result.username], ["Temporary password", result.temporary_password]] });
      search();
    } catch (reason) { setNote(reason.message); }
  };
  return (
    <section className="psec">
      <div className="sec-head"><h2>Accounts</h2><p className="muted">Students, staff and applicants</p></div>
      <Filters value={type} onChange={setType} options={[["", "Everyone"], ["student", "Students"], ["staff", "Staff"], ["applicant", "Applicants"]]} search={q} onSearch={setQ} placeholder="Search by username or name" />
      {secret && <Secret {...secret} onClose={() => setSecret(null)} />}
      {note && <p className="err" role="alert">{note}</p>}
      <div className="tablewrap"><table className="subjects">
        <thead><tr><th>Account</th><th>Type</th><th>Detail</th><th>Status</th><th>Second factor</th><th className="num">Sessions</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{(rows || []).map((a) => (
          <tr key={`${a.type}${a.id}`}>
            <td data-label="Account"><b>{a.name}</b><br /><span className="muted">{a.username}</span></td><td data-label="Type">{a.type}</td><td data-label="Detail">{a.detail}</td>
            <td data-label="Status">{a.disabled ? <Badge kind="bad">disabled</Badge> : <Badge kind="ok">active</Badge>}</td>
            <td data-label="Second factor">{a.type !== "staff" ? "—" : a.mfa_enabled ? <Badge kind="ok">enabled</Badge> : <Badge kind="warn">setup required</Badge>}</td>
            <td data-label="Sessions" className="num">{a.sessions}</td>
            <td className="row-actions">
              <button className="mini" type="button" onClick={() => run(a, "reset-password", undefined, `Reset the password for ${a.username}? Their current password stops working.`)}>Reset password</button>
              {a.type === "staff" && !a.is_self && <button className="mini ghost" type="button" onClick={() => run(a, "reset-mfa", undefined, `Reset MFA for ${a.username}? They must enroll again and change their password.`)}>Reset MFA</button>}
              {a.sessions > 0 && <button className="mini ghost" type="button" onClick={() => run(a, "sign-out")}>Sign out</button>}
              <button className="mini ghost" type="button" onClick={() => run(a, "disable", { disabled: !a.disabled }, a.disabled ? null : `Disable ${a.username}? They are signed out and cannot sign in.`)}>{a.disabled ? "Enable" : "Disable"}</button>
            </td>
          </tr>
        ))}</tbody>
      </table></div>
      {rows && !rows.length && <p className="muted">No accounts match.</p>}
    </section>
  );
}

const uptime = (s) => (s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}m`);

export function SystemPanel() {
  const [data, reload, error] = useList("/uitc/system");
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Checking systems...</p>;
  return (
    <>
      <Stats items={[
        { label: "Database", value: "Online", hint: `${data.database.pingMs} ms · ${data.database.version}` },
        { label: "API server", value: uptime(data.server.uptimeSeconds), hint: `uptime · ${data.server.memoryMb} MB` },
        { label: "Runtime", value: data.server.node, hint: data.server.environment },
        { label: "Live sessions", value: data.sessions.students + data.sessions.staff + data.sessions.applicants, hint: `${data.sessions.students} students, ${data.sessions.staff} staff, ${data.sessions.applicants} applicants` },
      ]} />
      <section className="psec">
        <div className="sec-head"><h2>Records</h2><button className="ghost mini" type="button" onClick={reload}>Refresh</button></div>
        <dl className="kv grid4">{data.counts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </section>
    </>
  );
}

export function AuditPanel() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState([]);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const load = (before) => api(`/uitc/audit?q=${encodeURIComponent(q)}${before ? `&before=${before}` : ""}`).then((r) => { setRows((cur) => (before ? [...cur, ...r] : r)); setMore(r.length === 50); setError(""); }).catch((e) => setError(e.message));
  useEffect(() => { const t = setTimeout(() => load(), 250); return () => clearTimeout(t); }, [q]);
  return (
    <section className="psec">
      <div className="sec-head"><h2>Audit log</h2><p className="muted">Sign-ins, account changes, grades and admissions decisions</p></div>
      <Filters search={q} onSearch={setQ} placeholder="Search who, what or detail" />
      {error && <p className="err" role="alert">{error}</p>}
      <div className="tablewrap"><table className="subjects">
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td data-label="When">{String(r.created_at).slice(0, 16)}</td><td data-label="Who">{r.actor}</td><td data-label="Action">{r.action.replaceAll("_", " ")}</td><td data-label="Detail">{r.detail}</td></tr>)}</tbody>
      </table></div>
      {more && <div className="btn-row"><button className="ghost" type="button" onClick={() => load(rows[rows.length - 1].id)}>Load older entries</button></div>}
    </section>
  );
}
