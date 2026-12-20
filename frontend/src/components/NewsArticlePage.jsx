import SiteLayout from "./SiteLayout";
import UniversityStandings from "./UniversityStandings";

export default function NewsArticlePage({ content, item }) {
  return (
    <SiteLayout data={content}>
      <article className="news-article wrap" aria-labelledby="news-article-title">
        <a className="news-back" href="/#news">← Latest news</a>
        <header className="news-article-heading">
          <p className="news-article-category">{item.category || "University news"}</p>
          <h1 id="news-article-title">{item.title}</h1>
          <time dateTime={item.iso}>{item.date}</time>
        </header>

        {item.contentNote && <p className="news-fiction-note" role="note">{item.contentNote}</p>}

        {item.seasonRecord && (
          <div
            className="football-record"
            aria-label={`Season record: ${item.seasonRecord.wins} wins, ${item.seasonRecord.draws} draws, ${item.seasonRecord.losses} losses`}
          >
            <span>SEASON RECORD</span>
            <strong>{item.seasonRecord.wins}-{item.seasonRecord.draws}-{item.seasonRecord.losses}</strong>
            <small>{item.seasonRecord.wins} WINS <i>·</i> {item.seasonRecord.draws} DRAWS <i>·</i> {item.seasonRecord.losses} LOSSES</small>
          </div>
        )}

        {item.image && (
          <figure className="news-article-image">
            <img src={`/images/${item.image}`} alt={item.imageAlt || ""} />
            <figcaption>{item.imageCaption || item.title}</figcaption>
          </figure>
        )}

        {item.playerSpotlight?.stats?.length > 0 && (
          <aside
            className="news-player-spotlight"
            aria-label={`${item.playerSpotlight.name}, ${item.playerSpotlight.role}: ${item.playerSpotlight.stats.map((stat) => `${stat.value} ${stat.description.toLowerCase()}`).join(", ")}`}
          >
            <div className="news-player-spotlight-heading">
              <p>{item.playerSpotlight.role}</p>
              <h2>{item.playerSpotlight.name}</h2>
              <span>Season averages</span>
            </div>
            <dl>
              {item.playerSpotlight.stats.map((stat) => (
                <div key={stat.label}>
                  <dt>{stat.description}</dt>
                  <dd>{stat.value}<span>{stat.label}</span></dd>
                </div>
              ))}
            </dl>
          </aside>
        )}

        <div className="news-article-body">
          {item.body.map((paragraph, index) => (
            <div key={`${item.iso}-${index}`}>
              <p>{paragraph}</p>
              {item.quotes?.filter((quote) => quote.afterParagraph === index + 1).map((quote) => (
                <blockquote className="news-player-quote" key={quote.speaker}>
                  <p>“{quote.quote}”</p>
                  <cite>{quote.speaker} <span>· {quote.team || "Coding University player"}</span></cite>
                </blockquote>
              ))}
            </div>
          ))}
        </div>

        {item.funFacts?.length > 0 && (
          <section className="news-fun-facts" aria-labelledby="news-fun-facts-title">
            <h2 id="news-fun-facts-title">20 quick facts</h2>
            <ol>
              {item.funFacts.map((fact, index) => (
                <li key={`${item.iso}-fact-${index}`}>{fact}</li>
              ))}
            </ol>
          </section>
        )}

        {item.formationImage && (
          <figure className="news-formation-figure">
            <img src={`/images/${item.formationImage}`} alt={item.formationImageAlt || ""} />
            <figcaption>{item.formationImageCaption || item.title}</figcaption>
          </figure>
        )}

        {item.standingsTable && (
          <UniversityStandings teams={content.standings} caption={item.standingsCaption} />
        )}

        {item.standingsImage && (
          <figure className="news-standings-figure">
            <div className="news-standings-scroller">
              <img src={`/images/${item.standingsImage}`} alt={item.standingsImageAlt || ""} />
            </div>
            <figcaption>{item.standingsCaption}</figcaption>
          </figure>
        )}
        <a className="news-article-return" href="/#news">Back to latest news <span aria-hidden="true">→</span></a>
      </article>
    </SiteLayout>
  );
}
