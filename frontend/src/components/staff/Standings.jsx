import { useEffect, useState } from "react";
import { api } from "./shared";

let nextEditorId = 0;
const withEditorId = (team) => ({ ...team, editorId: ++nextEditorId });
const blankTeam = () => withEditorId({ name: "", logo: "", wins: 0, draws: 0, losses: 0 });

export default function StandingsPanel() {
  const [teams, setTeams] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api("/standings")
      .then((rows) => setTeams(rows.map(withEditorId)))
      .catch((reason) => setError(reason.message));
  }, []);

  const updateTeam = (index, key, value) => {
    setTeams((current) => current.map((team, row) => row === index ? { ...team, [key]: value } : team));
    setNotice("");
  };

  const moveTeam = (index, direction) => {
    setTeams((current) => {
      const next = [...current];
      const target = index + direction;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setNotice("");
  };

  const removeTeam = (index) => {
    if (!window.confirm(`Remove ${teams[index].name || "this university"} from the standings?`)) return;
    setTeams((current) => current.filter((_team, row) => row !== index));
    setNotice("");
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await api("/standings", "PUT", {
        standings: teams.map((team) => ({
          name: team.name,
          logo: team.logo,
          wins: Number(team.wins),
          draws: Number(team.draws),
          losses: Number(team.losses),
        })),
      });
      setTeams(result.standings.map(withEditorId));
      setNotice("Standings saved.");
    } catch (reason) {
      setError(reason.message);
    } finally {
      setSaving(false);
    }
  };

  if (!teams) {
    return error ? <p className="err" role="alert">{error}</p> : <p role="status">Loading standings...</p>;
  }

  return (
    <section className="psec standings-editor">
      <div className="sec-head">
        <h2>University standings</h2>
        <p className="muted">Update team names, logo paths, and win/draw/loss records. Played and points are calculated automatically; move teams to set the order for ties.</p>
      </div>
      <p className="standings-logo-help">Place separate logo files in <code>frontend/images</code> and enter their public path, such as <code>/images/team-01.png</code>. Leave the path blank to show an initial.</p>
      {error && <p className="err" role="alert">{error}</p>}
      {notice && <p className="snote ok" role="status">{notice}</p>}
      <form onSubmit={save}>
        <div className="standing-edit-list">
          {teams.map((team, index) => {
            const name = team.name || `University ${index + 1}`;
            const played = Number(team.wins || 0) + Number(team.draws || 0) + Number(team.losses || 0);
            const points = Number(team.wins || 0) * 3 + Number(team.draws || 0);
            return (
              <fieldset className="standing-edit-row" key={team.editorId}>
                <legend>Tie-break order {index + 1}: {name}</legend>
                <div className="standing-edit-fields">
                  <label>
                    University name
                    <input value={team.name} maxLength={80} required onChange={(event) => updateTeam(index, "name", event.target.value)} />
                  </label>
                  <label>
                    Logo path
                    <input value={team.logo} maxLength={180} placeholder="/images/crest.png" onChange={(event) => updateTeam(index, "logo", event.target.value)} />
                  </label>
                  {["wins", "draws", "losses"].map((field) => (
                    <label key={field}>
                      {field[0].toUpperCase() + field.slice(1)}
                      <input type="number" min="0" max="999" step="1" value={team[field]} required onChange={(event) => updateTeam(index, field, event.target.value)} />
                    </label>
                  ))}
                  <p className="standing-edit-summary">Played <b>{played}</b> · Points <b>{points}</b></p>
                </div>
                <div className="standing-edit-actions">
                  <button className="mini ghost" type="button" disabled={index === 0} aria-label={`Move ${name} higher in tie-break order`} onClick={() => moveTeam(index, -1)}>Move up</button>
                  <button className="mini ghost" type="button" disabled={index === teams.length - 1} aria-label={`Move ${name} lower in tie-break order`} onClick={() => moveTeam(index, 1)}>Move down</button>
                  <button className="linkbtn" type="button" disabled={teams.length === 1} onClick={() => removeTeam(index)}>Remove</button>
                </div>
              </fieldset>
            );
          })}
        </div>
        <div className="btn-row standings-editor-buttons">
          <button className="ghost" type="button" disabled={teams.length >= 30} onClick={() => setTeams((current) => [...current, blankTeam()])}>Add university</button>
          <button className="primary" type="submit" disabled={saving}>{saving ? "Saving..." : "Save standings"}</button>
        </div>
      </form>
    </section>
  );
}
