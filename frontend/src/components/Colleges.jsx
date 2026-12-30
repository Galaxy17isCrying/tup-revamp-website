import { useEffect, useState } from "react";
import SiteLayout from "./SiteLayout";
import CollegeArt from "./CollegeArt";
import RatingForm from "./RatingForm";
import ratingsAssembly from "../../../backend/asm/ratings-x64.asm?raw";

const ROOFS = {
  gable: "M30 50 100 14l70 36z",
  dome: "M55 50a45 38 0 0 1 90 0zM97 12h6V2h-6z",
  sawtooth: "M30 50V22l35 28V22l35 28V22l35 28V22l35 28z",
  tower: "M30 50V38h52V14l18-12 18 12v24h52v12z",
  arches: "M30 50V36a35 30 0 0 1 70 0 35 30 0 0 1 70 0v14z",
  columns: "M26 50V38l74-24 74 24v12z",
};

export function Building({ style }) {
  return (
    <svg className="building" viewBox="0 0 200 120" aria-hidden="true">
      <path d={ROOFS[style] || ROOFS.gable} fill="#f4c542" />
      <path d="M36 50h128v66H36z" fill="#f7efe2" />
      {[48, 72, 116, 140].map((x) => <path key={x} d={style === "columns" ? `M${x} 56h10v60h-10z` : style === "arches" ? `M${x} 80V66a6 6 0 0 1 12 0v14zM${x} 108V94a6 6 0 0 1 12 0v14z` : `M${x} 60h12v16h-12zM${x} 88h12v16h-12z`} fill="#3b2a30" />)}
      <path d="M90 116V88a10 10 0 0 1 20 0v28zM10 116h180v4H10z" fill="#9c1c2e" />
    </svg>
  );
}

export function CollegeBanners({ colleges }) {
  return (
    <ul className="college-banners">{colleges.map((c) => (
      <li key={c.code}><a href={c.url} style={{ "--c": c.color }}>
        <CollegeArt code={c.code} fallback={<Building style={c.style} />} />
        <span className="seal" aria-hidden="true">{c.code}</span>
        <b>{c.name}</b>
      </a></li>
    ))}</ul>
  );
}

function Avatar() {
  return (
    <svg className="avatar" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="19" fill="#eee" stroke="var(--c)" strokeWidth="2" />
      <path d="M20 9a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM7 34c2-13 24-13 26 0-7 7-19 7-26 0z" fill="#222" />
    </svg>
  );
}

// Plays the college's Manim animation once when its page opens.
function Intro({ code, color }) {
  const [done, setDone] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const finish = () => setDone(true);
  useEffect(() => { const t = setTimeout(finish, 7000); return () => clearTimeout(t); }, []);
  if (done) return null;
  return (
    <div className="college-intro" style={{ "--c": color }}>
      <video src={`/images/loaders/${code}.mp4`} autoPlay muted playsInline onEnded={finish} onError={finish} aria-hidden="true" />
      <button type="button" onClick={finish}>Skip</button>
    </div>
  );
}

export default function CollegePage({ content }) {
  const code = new URLSearchParams(location.search).get("c");
  const c = content.colleges.find((item) => item.code === code);
  document.title = `${c?.name || "Colleges"} - Coding University`;
  if (!c) return <SiteLayout data={content}><div className="wrap college-body"><h1>Choose a college</h1><CollegeBanners colleges={content.colleges} /></div></SiteLayout>;
  return (
    <SiteLayout data={content}>
      <Intro key={c.code} code={c.code} color={c.color} />
      <div className={`college college-${c.style}`} style={{ "--c": c.color }}>
        <header className="college-hero"><div className="wrap">
          <div><span className="seal" aria-hidden="true">{c.code}</span><h1>{c.name}</h1><p>{c.tagline}</p>
            <a className="btn gold" href="/applicant-access.html#apply">Apply now</a></div>
          <CollegeArt code={c.code} fallback={<Building style={c.style} />} />
        </div></header>
        <div className="wrap college-body">
          <div className="college-info">
            <article>
              <h2>History</h2>
              <ol className="timeline">{c.history.map((h) => <li key={h.year}><time>{h.year}</time><h3>{h.title}</h3><p>{h.text}</p></li>)}</ol>
              <h2>Vision</h2>
              <p>{c.vision}</p>
              <h2>Mission</h2>
              <p>{c.mission}</p>
              <h2>Core values</h2>
              <ul>{c.values.map((v) => <li key={v}>{v}</li>)}</ul>
              <h2>Goals</h2>
              <ul>{c.goals.map((goal) => <li key={goal}>{goal}</li>)}</ul>
            </article>
            <aside>
              <div className="dean-card"><Avatar /><div><b>{c.dean}</b><span>College Dean</span></div></div>
              <table className="officials">
                <caption>College Department Officials</caption>
                <thead><tr><th>Name</th><th>Department</th></tr></thead>
                <tbody>{c.officials.map((o) => (
                  <tr key={o.name}><td><Avatar /><span><small>{o.role}</small><b>{o.name}</b></span></td><td>{o.dept}</td></tr>
                ))}</tbody>
              </table>
            </aside>
          </div>
          <h2>Programs</h2>
          <ul className="college-programs">{c.programs.map((p) => <li key={p}>{p}</li>)}</ul>
          <RatingForm key={c.code} area={c.code} name={c.name} />
          <details className="assembly-reference">
            <summary>View native assembly reference</summary>
            <p>This Windows x64 MASM example implements rating validation and averages. It is reference code, not a browser fallback.</p>
            <pre><code>{ratingsAssembly}</code></pre>
          </details>
          <h2>Other colleges</h2>
          <CollegeBanners colleges={content.colleges.filter((item) => item !== c)} />
        </div>
      </div>
    </SiteLayout>
  );
}
