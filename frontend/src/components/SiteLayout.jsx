import { useEffect, useState } from "react";
import { AdvisoryBanner, ManilaClock, ThemeToggle } from "./Ui";

function Icon({ data, name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: data.icons[name] || "" }} />
  );
}

export function Header({ data }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.getElementById("nav")?.classList.toggle("open", open);
  }, [open]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, []);

  return (
    <header className="top">
      <div className="wrap bar">
        <a className="brand" href="/" aria-label="Coding University Manila home"><img className="mark" src="/images/crest-3d.png" alt="" /><span><b>Coding University</b><small>Manila</small></span></a>
        <nav id="nav" aria-label="Main">
          <ul>
            {data.nav.map((item) => (
              <li key={item.label} className={item.children ? "has-mega" : ""}>
                <a href={item.url}>{item.label}</a>
                {item.children && (
                  <ul className="mega">
                    {item.children.map((child) => (
                      <li key={child.label}><a href={child.url}><b>{child.label}</b><span>{child.text}</span></a></li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </nav>
        <span><ThemeToggle /></span>
        <span>
          <button className="icon-btn" id="menuBtn" type="button" aria-expanded={open} aria-controls="nav" aria-label="Menu" onClick={() => setOpen((value) => !value)}>Menu</button>
        </span>
      </div>
    </header>
  );
}

export function Footer({ data }) {
  return (
    <>
      <footer>
        <div className="wrap">
          <div className="grid">
            <div><h3>Coding University</h3><p>A university with recognized excellence in engineering and technology education, preparing graduates to lead in the ASEAN region.</p></div>
            <div><h3>Quick links</h3><ul><li><a href="#">Procurement and bids</a></li><li><a href="#">Careers</a></li><li><a href="#">Call for research proposals</a></li><li><a href="/staff-access.html">Faculty and staff sign-in</a></li><li><a href="#">Contact us</a></li></ul></div>
            <div><h3>Admission</h3><ul><li><a href="#">How to apply</a></li><li><a href="#">Courses offered</a></li><li><a href="#">Scholarships and aid</a></li></ul></div>
          </div>
          <p className="fine">© 2026 Coding University - Manila. Prototype redesign for review.</p>
        </div>
      </footer>
      <div className="tabbar" role="navigation" aria-label="Quick actions">
        <ul>
          <li><a href="/#audience"><Icon data={data} name="cap" />Services</a></li>
          <li><a href="/#calendar"><Icon data={data} name="calendar" />Calendar</a></li>
          <li><a href="#"><Icon data={data} name="card" />Pay fees</a></li>
          <li><a href="/#search"><Icon data={data} name="search" />Search</a></li>
        </ul>
      </div>
    </>
  );
}

export default function SiteLayout({ data, children }) {
  useEffect(() => {
    const savedTheme = localStorage.getItem("cu-theme");
    if (savedTheme) document.documentElement.setAttribute("data-theme", savedTheme);
  }, []);

  return (
    <>
      <a className="skip" href="#main">Skip to main content</a>
      <div className="util"><div className="wrap">
        <div><a href="#">Careers</a><a href="/library.html">Library</a><a href="#">Contact us</a></div>
        <div>Manila time: <span><ManilaClock /></span></div>
      </div></div>
      <Header data={data} />
      {data.advisory && <AdvisoryBanner {...data.advisory} />}
      <main id="main">{children}</main>
      <Footer data={data} />
    </>
  );
}
