import { useEffect, useState } from "react";
import { fmt } from "../time";
import { api, day, Stats } from "./shared";

export default function Dashboard({ me, onAttention }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api("/dashboard").then((d) => { setData(d); onAttention?.(d.attention); }).catch((e) => setError(e.message)); }, []);
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading dashboard...</p>;
  return (
    <>
      <Stats items={data.stats} />
      <section className="psec" aria-labelledby="attn">
        <div className="sec-head"><h2 id="attn">Needs your attention</h2></div>
        {data.attention.length === 0 ? <p className="panel soon">Nothing is waiting on you right now.</p> : (
          <ul className="attention">{data.attention.map((a) => (
            <li key={a.label}><a href={`#${encodeURIComponent(a.tab)}`}><b>{a.count}</b><span>{a.label}</span><i aria-hidden="true">→</i></a></li>
          ))}</ul>
        )}
      </section>
      {data.today && (
        <section className="psec" aria-labelledby="today">
          <div className="sec-head"><h2 id="today">Today's classes</h2><p className="muted">{me.sy}, semester {me.term}</p></div>
          {data.today.length === 0 ? <p className="panel soon">No classes today.</p> : (
            <ul className="agenda-list">{data.today.map((c) => (
              <li key={c.id}><time>{fmt(c.start)} - {fmt(c.end)}</time><div><b>{c.code}</b> {c.title}<br /><span className="muted">{c.section} · {c.room} · {c.enrolled} students</span></div></li>
            ))}</ul>
          )}
        </section>
      )}
      {data.recent && (
        <section className="psec" aria-labelledby="recent">
          <div className="sec-head"><h2 id="recent">Recent activity</h2><a href="#Audit%20log">Full audit log</a></div>
          <div className="tablewrap"><table className="subjects">
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead>
            <tbody>{data.recent.map((r) => <tr key={r.id}><td data-label="When">{day(r.created_at)}</td><td data-label="Who">{r.actor}</td><td data-label="Action">{r.action.replaceAll("_", " ")}</td><td data-label="Detail">{r.detail}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </>
  );
}
