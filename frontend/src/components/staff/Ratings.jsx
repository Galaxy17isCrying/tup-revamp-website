import { useList } from "./shared";

export default function RatingsPanel() {
  const [data, , error] = useList("/feedback");
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <p role="status">Loading...</p>;
  if (!data.latest.length) return <p className="muted">No ratings yet.</p>;
  return (
    <>
      <section className="psec"><h2>Average by area</h2><div className="tablewrap"><table className="subjects">
        <thead><tr><th>Area</th><th className="num">Average</th><th className="num">Ratings</th><th>1★ to 5★</th></tr></thead>
        <tbody>{data.summary.map((r) => <tr key={r.area}><td data-label="Area">{r.area}</td><td data-label="Average" className="num">{r.average.toFixed(2)}</td><td data-label="Ratings" className="num">{r.total}</td><td data-label="1★ to 5★">{r.counts.join(" · ")}</td></tr>)}</tbody>
      </table></div></section>
      <section className="psec"><h2>Latest ratings</h2><div className="tablewrap"><table className="subjects">
        <thead><tr><th>Sent</th><th>Area</th><th className="num">Stars</th><th>Comment</th></tr></thead>
        <tbody>{data.latest.map((r) => <tr key={r.id}><td data-label="Sent">{r.created_at}</td><td data-label="Area">{r.area}</td><td data-label="Stars" className="num">{r.stars}</td><td data-label="Comment">{r.comment || "—"}</td></tr>)}</tbody>
      </table></div></section>
    </>
  );
}
