export default function UniversityStandings({ teams, caption }) {
  const rows = teams
    .map((team, index) => ({ ...team, originalIndex: index }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || a.originalIndex - b.originalIndex);

  return (
    <figure className="news-standings-figure">
      <div className="news-standings-scroller">
        <table className="university-standings" aria-label="University standings">
          <thead>
            <tr><th scope="col">#</th><th scope="col">University</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">PTS</th></tr>
          </thead>
          <tbody>
            {rows.map((team, index) => (
              <tr className={index === 0 ? "leader" : ""} key={team.name}>
                <td>{String(index + 1).padStart(2, "0")}</td>
                <th scope="row">
                  <span className="standings-university">
                    <span className="standings-logo">
                      {team.logo ? <img src={team.logo} alt="" /> : <span aria-hidden="true">{team.name.slice(0, 1)}</span>}
                    </span>
                    {team.name}
                  </span>
                </th>
                <td>{team.played}</td><td>{team.wins}</td><td>{team.draws}</td><td>{team.losses}</td><td>{team.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
