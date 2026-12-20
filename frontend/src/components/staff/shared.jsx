import { useCallback, useEffect, useState } from "react";

export const ORD = ["1st", "2nd", "3rd", "4th"];
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const YEARS = ORD.map((o, i) => [i + 1, `${o} year`]);
export const TERMS = [[1, "1st semester"], [2, "2nd semester"]];
export const ROLE_NAMES = { registrar: "Registrar", dean: "Dean", teacher: "Teacher", uitc: "UITC" };
export const day = (value) => String(value || "").slice(0, 10);

export async function api(path, method = "GET", body) {
  const response = await fetch(`/api/staff${path}`, {
    method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { window.location.href = "/staff-access.html"; throw new Error("Signed out"); }
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

export function useList(path) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api(path).then((data) => { setRows(data); setError(""); }).catch((e) => setError(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  return [rows, load, error];
}

// Generic form: fields = [{ key, label, type, options: [[value, label]], hint, required, placeholder }]. type "textarea" is supported.
export function Form({ title, fields, initial, submitLabel, action, onDone, id: formId }) {
  const [values, setValues] = useState(initial);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setNote(null);
    try { const result = await action(values); setNote({ ok: true, text: "Saved." }); setValues(initial); onDone?.(result); }
    catch (reason) { setNote({ ok: false, text: reason.message }); }
    finally { setBusy(false); }
  };
  return (
    <form className="panel sform" onSubmit={submit}>
      <h3>{title}</h3>
      <div className="sgrid">
        {fields.map((f) => {
          const id = `f-${formId || title}-${f.key}`.replace(/\s+/g, "-");
          const common = { id, value: values[f.key] ?? "", required: f.required !== false, onChange: (e) => setValues({ ...values, [f.key]: e.target.value }) };
          return (
            <div className="field" key={f.key}>
              <label htmlFor={id}>{f.label}</label>
              {f.options
                ? <select {...common}>{f.placeholder && <option value="">{f.placeholder}</option>}{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                : f.type === "textarea"
                  ? <textarea {...common} rows={4} maxLength={f.max || 2000} />
                  : <input {...common} type={f.type || "text"} autoComplete="off" min={f.min} max={f.max} />}
              {f.hint && <p className="hint">{f.hint}</p>}
            </div>
          );
        })}
      </div>
      {note && <p className={note.ok ? "snote ok" : "err"} role={note.ok ? "status" : "alert"}>{note.text}</p>}
      <button className="primary sbtn" type="submit" disabled={busy}>{busy ? "Saving..." : submitLabel}</button>
    </form>
  );
}

export const Badge = ({ kind = "neutral", children }) => <span className={`badge ${kind}`}>{children}</span>;

// status word -> badge colour, shared by every queue
const KIND = {
  open: "warn", pending: "warn", submitted: "warn", under_review: "warn", processing: "info", in_progress: "info", endorsed: "info", returned: "bad",
  approved: "ok", final: "ok", ready: "ok", released: "ok", resolved: "ok", verified: "ok", qualified: "ok", enrolled: "ok", closed: "neutral",
  rejected: "bad", missing: "bad", exam_failed: "bad", cancelled: "neutral", high: "bad", normal: "neutral", low: "neutral",
};
export const StatusBadge = ({ status }) => <Badge kind={KIND[status] || "neutral"}>{String(status).replaceAll("_", " ")}</Badge>;

export function Stats({ items }) {
  return <dl className="pstats">{items.map((i) => <div key={i.label}><dd>{i.value}</dd><dt>{i.label}{i.hint && <small>{i.hint}</small>}</dt></div>)}</dl>;
}

export function Meter({ value, max, label }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return <div className="meter" role="img" aria-label={`${label}: ${pct}%`}><span style={{ width: `${pct}%` }} /></div>;
}

export function Filters({ value, onChange, options, search, onSearch, placeholder }) {
  return (
    <div className="toolbar">
      {options && (
        <div className="chips" role="group" aria-label="Filter">
          {options.map(([v, label, n]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{label}{n !== undefined && <i>{n}</i>}</button>)}
        </div>
      )}
      {onSearch && <input className="sfilter" type="search" aria-label={placeholder} placeholder={placeholder} value={search} onChange={(e) => onSearch(e.target.value)} />}
    </div>
  );
}

// A password generated by the server, shown once.
export function Secret({ title, lines, onClose }) {
  return (
    <div className="secret" role="status">
      <b>{title}</b>
      {lines.map(([k, v]) => <p key={k}><span>{k}</span> <code>{v}</code></p>)}
      <p className="muted">This is shown once. Give it to the person in private; it is not stored anywhere readable.</p>
      <button className="ghost" type="button" onClick={onClose}>Done</button>
    </div>
  );
}

export function downloadCsv(filename, rows) {
  const cell = (v) => { const t = String(v ?? ""); return /^[=+\-@]/.test(t) ? `'${t}` : t; }; // keep spreadsheets from running a cell as a formula
  const csv = rows.map((r) => r.map((v) => `"${cell(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

// Approve / reject style buttons that ask for a note first when needed.
export async function act(fn, setNote, reload) {
  try { await fn(); setNote(""); reload?.(); } catch (reason) { setNote(reason.message); reload?.(); }
}
