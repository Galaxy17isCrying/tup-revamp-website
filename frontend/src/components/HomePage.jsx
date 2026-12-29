import SiteLayout from "./SiteLayout";
import { AcademicCalendar, AudiencePicker, Search } from "./Ui";
import { CollegeBanners } from "./Colleges";
import NewsGazette from "./NewsGazette";

function Gears() {
  return (
    <svg className="gears" viewBox="0 0 420 340" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <g className="gear" style={{ transformOrigin: "260px 150px" }}>
        <circle cx="260" cy="150" r="81" /><circle cx="260" cy="150" r="20" />
        <path d="M260 69v162M199 119l122 62M199 181l122-62M260 69l81 81-81 81-81-81z" />
      </g>
      <g className="gear small" style={{ transformOrigin: "90px 248px" }}>
        <circle cx="90" cy="248" r="37" /><circle cx="90" cy="248" r="10" />
        <path d="M90 211v74M53 248h74M64 222l52 52M116 222l-52 52" />
      </g>
    </svg>
  );
}

export default function HomePage({ content }) {
  const searchIndex = [
    ...content.audiences.flatMap((audience) => audience.links.map((link) => ({
      title: link.title,
      text: link.text,
      url: link.url,
      kind: audience.label,
    }))),
    ...content.colleges.map((college) => ({
      title: college.name,
      text: college.code,
      url: college.url,
      kind: "College",
    })),
  ].filter((item, index, items) => items.findIndex((candidate) => candidate.title === item.title) === index);

  return (
    <SiteLayout data={content}>
      <div className="hero">
        <Gears />
        <div className="wrap hero-grid">
          <div>
            <h1>Engineering and technology education, built to lead in ASEAN.</h1>
            <p>Six colleges, more than 16,000 students, and one mission: train the people who build the country's industries.</p>
            <p className="hero-cta"><a className="btn gold" href="/applicant-access.html#apply">Apply now</a><a className="more" href="/student-access.html">Student sign in</a></p>
            <div id="search"><Search index={searchIndex} /></div>
          </div>
          <figure className="hero-fig" aria-hidden="true">
            {content.site.hero_image ? <img src={`/images/${content.site.hero_image}`} alt="" width="520" height="380" /> : <img className="crest-3d" src="/images/crest-3d.png" alt="" width="583" height="640" />}
          </figure>
        </div>
      </div>

      <div className="pick" id="audience">
        <div className="wrap">
          <h2 className="sr-only">Services by audience</h2>
          <AudiencePicker groups={content.audiences} icons={content.icons} />
        </div>
      </div>

      <section aria-labelledby="steps-h"><div className="wrap">
        <div className="sec-head"><h2 id="steps-h">How to enroll</h2><a href="/applicant-access.html">Track your application</a></div>
        <ol className="enroll-steps">
          <li><b>Apply online</b><span>Create your applicant account and choose a program.</span></li>
          <li><b>Take the entrance exam</b><span>Check your schedule and print your permit.</span></li>
          <li><b>Submit documents</b><span>Upload each requirement for verification.</span></li>
          <li><b>Enroll</b><span>The Registrar issues your student number.</span></li>
        </ol>
      </div></section>

      <div className="wrap">
        <aside className="promo" aria-labelledby="promoH">
          <div><h2 id="promoH">Talents Ignite Your Future</h2><p>Coding University School-Based Job Fair 2026: unlocking pathways to industry.</p></div>
          <a className="btn" href="#">Read the announcement</a>
        </aside>
      </div>

      <section>
        <div className="wrap two">
          <div>
            <div className="sec-head"><h2>Announcements and advisories</h2><a href="#">View all</a></div>
            <div className="panel"><ul className="ann">
              {content.announcements.map((announcement) => (
                <li key={announcement.title}>
                  <span className={`tag${announcement.adv ? " adv" : ""}`}>{announcement.tag}</span>
                  <time dateTime={announcement.iso}>{announcement.date}</time>
                  <a href={announcement.url}>{announcement.title}</a>
                </li>
              ))}
            </ul></div>
          </div>
          <div id="calendar">
            <div className="sec-head"><h2>Academic calendar</h2><a href="#">Full calendar</a></div>
            <div className="panel"><AcademicCalendar items={content.calendar} /></div>
          </div>
        </div>
      </section>

      <section id="news"><div className="wrap">
        <NewsGazette items={content.news} />
      </div></section>

      <section><div className="wrap">
        <div className="sec-head"><h2>Colleges</h2><a href="/college.html">All colleges</a></div>
        <CollegeBanners colleges={content.colleges} />
      </div></section>

      <div className="stats"><div className="wrap"><dl>
        {content.stats.map((stat) => <div key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>)}
      </dl></div></div>

      <section><div className="wrap">
        <div className="sec-head"><h2>Campuses</h2></div>
        <div className="camp">{content.campuses.map((campus) => (
          <div key={campus.name}><h3><a href={campus.url}>{campus.name}</a></h3><p>{campus.email}</p></div>
        ))}</div>
      </div></section>
    </SiteLayout>
  );
}
