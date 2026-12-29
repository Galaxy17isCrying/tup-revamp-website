import { useState } from "react";

const DESKS = {
  "All": () => true,
  "Match day": (c) => /match|cup|preview|^sports$/i.test(c),
  "Integrity": (c) => /integrity/i.test(c),
  "Features": (c) => !/match|cup|preview|integrity|^sports$/i.test(c),
};

function Story({ item, lead, number }) {
  return (
    <article className={lead ? "gz-lead" : "gz-clip"}>
      {item.image && <img src={`/images/${item.image}`} alt={item.imageAlt || ""} width="640" height="360" />}
      <p className="gz-kicker">{lead ? "Front page" : `No. ${number}`} · {item.category || "Campus"}</p>
      <h3><a href={item.url}>{item.title}</a></h3>
      <time dateTime={item.iso}>{item.date}</time>
    </article>
  );
}

export default function NewsGazette({ items }) {
  const [desk, setDesk] = useState("All");
  const [all, setAll] = useState(false);
  const sorted = [...items].sort((a, b) => String(b.iso).localeCompare(String(a.iso)));
  const [lead, ...rest] = sorted.filter((item) => DESKS[desk](item.category || ""));
  const shown = all ? rest : rest.slice(0, 6);

  return (
    <div className="gazette">
      <header className="gz-mast">
        <p>Est. on campus · Manila edition</p>
        <h2>The Coding Gazette</h2>
        <p>Latest issue: {sorted[0]?.date}</p>
      </header>
      <div className="gz-ticker" aria-hidden="true">
        <div>{sorted.slice(0, 6).map((item) => <span key={item.title}>◆ {item.title}</span>)}</div>
      </div>
      <div className="gz-desks" role="group" aria-label="Filter news by desk">
        {Object.keys(DESKS).map((name) => (
          <button key={name} type="button" aria-pressed={desk === name} onClick={() => { setDesk(name); setAll(false); }}>{name}</button>
        ))}
      </div>
      {lead ? <Story item={lead} lead /> : <p>No stories on this desk yet.</p>}
      <div className="gz-grid">{shown.map((item, i) => <Story key={item.title} item={item} number={i + 2} />)}</div>
      {rest.length > 6 && <button className="gz-more" type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Fold the paper" : `Read ${rest.length - 6} more stories`}</button>}
    </div>
  );
}
