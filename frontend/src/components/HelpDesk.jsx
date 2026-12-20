import { useCallback, useEffect, useState } from "react";

export const CATEGORY = { account_access: "Account or sign-in", portal_error: "Portal not working", wifi_network: "Wi-Fi or network", email: "University email", other: "Something else" };
const STATUS = { open: "Open", in_progress: "In progress", resolved: "Resolved", closed: "Closed" };
const day = (v) => String(v || "").slice(0, 10);

// UITC help desk for anyone who can sign in. `url` lists and creates tickets for the current user.
export default function HelpDesk({ url, signInUrl }) {
  const [tickets, setTickets] = useState(null);
  const [values, setValues] = useState({ category: "", subject: "", body: "" });
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const request = useCallback(async (method = "GET", body) => {
    const response = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) { window.location.href = signInUrl; throw new Error("Signed out"); }
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  }, [url, signInUrl]);
  const load = useCallback(() => request().then(setTickets).catch((e) => setNote({ ok: false, text: e.message })), [request]);
  useEffect(() => { load(); }, [load]);
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setNote(null);
    try { await request("POST", values); setValues({ category: "", subject: "", body: "" }); setNote({ ok: true, text: "Ticket sent to UITC. You can follow it below." }); load(); }
    catch (reason) { setNote({ ok: false, text: reason.message }); } finally { setBusy(false); }
  };
  const set = (key) => (e) => setValues({ ...values, [key]: e.target.value });
  return (
    <section className="psec" aria-labelledby="help-h">
      <div className="sec-head"><h2 id="help-h">IT help desk</h2><p className="muted">University Information Technology Center (UITC)</p></div>
      <div className="help-grid">
        <form className="panel sform" onSubmit={submit}>
          <h3>Report a problem</h3>
          <div className="field"><label htmlFor="hd-cat">What is it about?</label>
            <select id="hd-cat" required value={values.category} onChange={set("category")}><option value="">Choose...</option>{Object.entries(CATEGORY).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div className="field"><label htmlFor="hd-sub">Subject</label><input id="hd-sub" required maxLength={160} value={values.subject} onChange={set("subject")} /></div>
          <div className="field"><label htmlFor="hd-body">What happened?</label><textarea id="hd-body" required rows={5} minLength={10} maxLength={2000} value={values.body} onChange={set("body")} />
            <p className="hint">Say what you tried and what you saw. Never include your password.</p></div>
          {note && <p className={note.ok ? "snote ok" : "err"} role={note.ok ? "status" : "alert"}>{note.text}</p>}
          <button className="primary sbtn" type="submit" disabled={busy}>{busy ? "Sending..." : "Send to UITC"}</button>
        </form>
        <div>
          <h3>My tickets</h3>
          {tickets && !tickets.length && <p className="panel soon">You have not sent any tickets.</p>}
          <ul className="tickets">{(tickets || []).map((t) => (
            <li key={t.id} className={`ticket-${t.status}`}>
              <div><b>{t.subject}</b><span className={`badge ${t.status === "resolved" ? "ok" : t.status === "in_progress" ? "info" : t.status === "open" ? "warn" : "neutral"}`}>{STATUS[t.status]}</span></div>
              <p className="muted">{CATEGORY[t.category]} · sent {day(t.created_at)}</p>
              {t.resolution_note && <p><b>UITC:</b> {t.resolution_note}</p>}
            </li>
          ))}</ul>
        </div>
      </div>
    </section>
  );
}
