import SiteLayout from "./SiteLayout";
import { AcademicCalendar, AudiencePicker, Search } from "./Ui";
import NewsCarousel from "./NewsCarousel";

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

function HeroArt() {
  return (
    <svg className="draw campus-hero-art" viewBox="0 0 520 360" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle className="campus-art-halo" cx="260" cy="184" r="151" />
      <path className="campus-art-orbit" d="M72 282A202 202 0 0 1 415 84M107 319A218 218 0 0 0 463 137" />

      <g className="campus-art-gear gear" style={{ transformOrigin: "113px 112px" }}>
        <circle cx="113" cy="112" r="38" />
        <circle cx="113" cy="112" r="10" />
        <path d="M113 64v13m0 70v13m48-48h-13m-70 0H65m82-34-9 9m-50 50-9 9m68 0-9-9m-50-50-9-9" />
        <path d="m113 83 8 21 21 8-21 8-8 21-8-21-21-8 21-8z" />
      </g>

      <g className="campus-art-hawk">
        <path className="campus-art-hawk-head" d="M329 99c17-22 44-31 70-22l25 12 27 4-22 12-7 15-16-9-15 17-12-17c-19 7-37 5-50-3z" />
        <path d="m364 80 7-15 8 17m25 14-9 4" />
        <circle cx="392" cy="91" r="2.4" className="campus-art-eye" />
        <path d="M350 119c-8 15-20 23-33 29 18 2 33-4 44-17m20-6c-4 14-12 24-24 32 19-4 32-14 40-30" />
      </g>

      <g className="campus-art-building">
        <path d="M24 313h472M46 313V207h137v106m154 0V207h137v106" />
        <path d="m46 207 18-16h101l18 16m154 0 18-16h101l18 16" />
        <path d="M174 313V151l17-18h138l17 18v162" />
        <path d="M191 133h138M181 151h158M174 178h172M174 211h172M174 247h172M174 281h172M198 313V151m34 162V151m34 162V151m34 162V151" />
        <path d="M222 133V112h76v21m-58-21v-12h40v12m-20-12V77" />
        <path d="M76 226h22v24H76zm49 0h22v24h-22zm186 0h22v24h-22zm49 0h22v24h-22z" />
        <circle cx="260" cy="112" r="12" className="campus-art-seal" />
        <path d="M255 112h10m-5-5v10" className="campus-art-seal" />
        <path d="M194 313v-18h132v18" />
      </g>

      <g className="campus-art-spark">
        <path d="m432 179 5 13 13 5-13 5-5 13-5-13-13-5 13-5z" />
        <path d="m76 150 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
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
            <div id="search"><Search index={searchIndex} /></div>
          </div>
          <figure className="hero-fig" aria-hidden="true">
            {content.site.hero_image ? <img src={`/images/${content.site.hero_image}`} alt="" width="520" height="380" /> : <HeroArt />}
          </figure>
        </div>
      </div>

      <div className="pick" id="audience">
        <div className="wrap">
          <h2 className="sr-only">Services by audience</h2>
          <AudiencePicker groups={content.audiences} icons={content.icons} />
        </div>
      </div>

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
        <div className="sec-head"><h2>Latest news</h2><a href="#news">All headlines</a></div>
        <NewsCarousel items={content.news} />
      </div></section>

      <section><div className="wrap">
        <div className="sec-head"><h2>Colleges</h2><a href="#">Academics</a></div>
        <ul className="cols">{content.colleges.map((college) => (
          <li key={college.code}><a href={college.url}><i>{college.code}</i>{college.name}</a></li>
        ))}</ul>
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
