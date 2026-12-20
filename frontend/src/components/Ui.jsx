import { useEffect, useRef, useState } from "react";

export function ManilaClock() {
  const format = () => new Date().toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "medium" });
  const [now, setNow] = useState(format);
  useEffect(() => {
    const timer = setInterval(() => setNow(format()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>{now}</>;
}

export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const current = root.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = current === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("cu-theme", next); } catch {}
  };
  return <button className="icon-btn" type="button" aria-label="Switch color theme" onClick={toggle}>Theme</button>;
}

export function Search({ index }) {
  const [query, setQuery] = useState("");
  const input = useRef(null);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const suggestions = ["grades", "enrollment", "forms", "pay"];
  const hits = words.length
    ? index.filter((item) => words.every((word) => `${item.title} ${item.text} ${item.kind}`.toLowerCase().includes(word))).slice(0, 5)
    : [];

  useEffect(() => {
    if (window.location.hash === "#search") input.current?.focus();
  }, []);

  return (
    <>
      <form className="search" role="search" onSubmit={(event) => { event.preventEventDefault?.(); event.preventDefault(); if (hits[0]) window.location.href = hits[0].url; }}>
        <label htmlFor="q" className="sr-only">Search services and pages</label>
        <input id="q" ref={input} type="search" value={query} autoComplete="off" placeholder="Search grades, enrollment, forms"
          onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === "Escape" && setQuery("")} />
        <button type="submit">Search</button>
      </form>
      <p className="chips">Popular:{suggestions.map((suggestion) => (
        <button key={suggestion} type="button" onClick={() => { setQuery(suggestion); input.current?.focus(); }}>{suggestion}</button>
      ))}</p>
      {words.length > 0 && (
        <div className="results">
          {hits.length ? <ul>{hits.map((item) => (
            <li key={item.title}><a href={item.url}><b>{item.title}</b><span>{item.text}</span><i>{item.kind}</i></a></li>
          ))}</ul> : <p>Nothing matches "{query}". Try "grades" or "forms".</p>}
        </div>
      )}
      <p className="sr-only" role="status">{words.length ? `${hits.length} results` : ""}</p>
    </>
  );
}

export function AudiencePicker({ groups, icons }) {
  const [id, setId] = useState("student");
  const group = groups.find((item) => item.id === id) || groups[0];
  return (
    <div className="pick-panel">
      <div className="pick-bar" role="group" aria-label="I am a">
        <span aria-hidden="true">I'm a</span>
        {groups.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === group.id} onClick={() => setId(item.id)}>{item.label}</button>
        ))}
      </div>
      <ul className="pick-links">
        {group.links.map((link) => (
          <li key={link.title}>
            <a href={link.url}>
              <span className="ic"><svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icons[link.icon] }} /></span>
              <b>{link.title}</b><span className="tx">{link.text}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="sr-only" role="status">{group.links.length} links for {group.label}</p>
    </div>
  );
}

export function AdvisoryBanner({ id, until, title, url }) {
  const key = `cu-advisory-${id}`;
  const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const [hidden, setHidden] = useState(() => {
    if (manilaToday() > until) return true;
    try { return sessionStorage.getItem(key) === "1"; } catch { return false; }
  });
  if (hidden) return null;
  const close = () => {
    try { sessionStorage.setItem(key, "1"); } catch {}
    setHidden(true);
  };
  return (
    <div className="advisory" role="region" aria-label="Advisory">
      <div className="wrap"><p><b>{title}</b> <a href={url}>Read advisory</a></p><button type="button" aria-label="Dismiss advisory" onClick={close}>×</button></div>
    </div>
  );
}

export function AcademicCalendar({ items }) {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const next = items.findIndex((item) => item.end >= today);
  const past = next < 0 ? items : items.slice(0, next);
  const upcoming = next < 0 ? [] : items.slice(next);
  const first = items.reduce((minimum, item) => item.start < minimum ? item.start : minimum, items[0].start);
  const last = items.reduce((maximum, item) => item.end > maximum ? item.end : maximum, items[0].end);
  const span = daysBetween(first, last) || 1;
  const progress = (date) => Math.min(100, Math.max(0, daysBetween(first, date) / span * 100));
  let summary = "No upcoming dates listed.";
  if (next >= 0) {
    const item = items[next];
    if (item.start <= today) {
      const days = daysBetween(today, item.end);
      summary = `Now: ${item.title}, ${days === 0 ? "ends today" : `${days} more day${days > 1 ? "s" : ""}`}`;
    } else {
      const days = daysBetween(today, item.start);
      summary = `Next: ${item.title}, ${days === 1 ? "tomorrow" : `in ${days} days`}`;
    }
  }
  const row = (item, className, key) => <li key={key} className={className}><time dateTime={item.start}>{item.dates}</time><div>{item.title}</div></li>;
  return (
    <>
      <p className="cal-now">{summary}</p>
      <div className="term" role="img" aria-label={`${Math.round(progress(today))}% through the calendar, ${first} to ${last}`}>
        <span className="fill" style={{ width: `${progress(today)}%` }} />
        {items.map((item, index) => <i key={index} style={{ left: `${progress(item.start)}%` }} />)}
      </div>
      <ol className="cal">{upcoming.map((item, index) => row(item, index === 0 ? "next" : "", index))}</ol>
      {past.length > 0 && <details className="earlier"><summary>Earlier this term ({past.length})</summary><ol className="cal">{past.map((item, index) => row(item, "past", index))}</ol></details>}
    </>
  );
}
