import { useList } from "./shared";

function Bars({ title, rows, label }) {
  const max = Math.max(1, ...rows.map((r) => r.views));
  return (
    <section className="psec"><h2>{title}</h2>
      <ul className="bars">{rows.map((r) => <li key={r[label]}><span>{r[label]}</span><i style={{ width: `${(r.views / max) * 100}%` }} aria-hidden="true" /><b>{r.views} views{label === "day" ? `, ${r.visitors} visitors` : ""}</b></li>)}</ul>
    </section>
  );
}

export default function VisitorsPanel() {
  const [data, , error] = useList("/visits");
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading...</p>;
  if (!data.days.length) return <p className="muted">No visits recorded yet.</p>;
  return (<><p className="muted">Last 30 days. These are estimates: a visitor is one browser per day.</p><Bars title="By day" rows={data.days} label="day" /><Bars title="By page" rows={data.pages} label="page" /></>);
}
