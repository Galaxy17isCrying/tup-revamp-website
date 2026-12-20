import { useEffect, useState } from "react";
import SiteLayout from "./SiteLayout";

const CRITERIA = [
  ["teachingEffectiveness", "Teaching effectiveness"],
  ["subjectMastery", "Subject mastery"],
  ["communication", "Communication and clarity"],
  ["classroomManagement", "Classroom management"],
  ["studentSupport", "Student support"],
  ["overallRating", "Overall rating"],
];

export default function FacultyEvaluationPage() {
  const [content, setContent] = useState(null);
  const [evaluation, setEvaluation] = useState(null);
  const [ratings, setRatings] = useState(Object.fromEntries(CRITERIA.map(([key]) => [key, 0])));
  const [comments, setComments] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const staffId = new URLSearchParams(location.search).get("staff");
    if (!staffId) {
      setError("No faculty member was selected.");
      fetch("/api/content").then((response) => response.json()).then(setContent);
      return;
    }
    Promise.all([fetch("/api/content"), fetch("/api/student/evaluations")])
      .then(async ([contentResponse, evaluationResponse]) => ({
        content: await contentResponse.json(),
        evaluationResponse,
        data: await evaluationResponse.json(),
      }))
      .then(({ content, evaluationResponse, data }) => {
        if (evaluationResponse.status === 401) {
          window.location.href = "/student-access.html";
          return;
        }
        if (!evaluationResponse.ok) throw new Error(data.error || "Unable to load the faculty evaluation.");
        setContent(content);
        setEvaluation(data.faculties.find((faculty) => String(faculty.staffId) === staffId) || null);
        if (!data.faculties.some((faculty) => String(faculty.staffId) === staffId)) setError("This faculty member is not assigned to your current classes.");
      })
      .catch((reason) => setError(reason.message));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (Object.values(ratings).some((rating) => rating < 1)) {
      setError("Select a rating from 1 to 5 for every item.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(`/api/student/evaluations/${evaluation.staffId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...ratings, comments }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to submit your evaluation.");
      setSubmitted(true);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!content) return <main className="wrap"><p role="status">Loading faculty evaluation...</p></main>;

  return (
    <SiteLayout data={content}>
      <div className="evaluation-page">
        <div className="wrap">
          <a className="evaluation-back" href="/portal.html#Faculty%20Evaluation">← Back to faculty evaluations</a>
          {submitted ? (
            <section className="evaluation-success" role="status">
              <div aria-hidden="true">✓</div>
              <p>Evaluation submitted</p>
              <h1>Thank you for helping improve teaching.</h1>
              <a className="primary" href="/portal.html#Grades">Continue to grades</a>
            </section>
          ) : evaluation ? (
            <section className="evaluation-form-card" aria-labelledby="evaluation-title">
              <header>
                <div className="evaluation-avatar large" aria-hidden="true">{evaluation.faculty.split(" ").map((part) => part[0]).join("").slice(0, 2)}</div>
                <div>
                  <p>Faculty evaluation</p>
                  <h1 id="evaluation-title">{evaluation.faculty}</h1>
                  <span>{evaluation.subjects.map((subject) => `${subject.code} — ${subject.title}`).join(" · ")}</span>
                </div>
              </header>
              <form onSubmit={submit}>
                <div className="evaluation-scale"><span>POOR</span><div><b>1</b><b>2</b><b>3</b><b>4</b><b>5</b></div><span>EXCELLENT</span></div>
                {CRITERIA.map(([key, label]) => (
                  <fieldset className="evaluation-criterion" key={key}>
                    <legend>{label}</legend>
                    <div>
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <label key={rating}>
                          <input
                            type="radio"
                            name={key}
                            value={rating}
                            checked={ratings[key] === rating}
                            onChange={() => setRatings({ ...ratings, [key]: rating })}
                          />
                          <span>{rating}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
                <div className="evaluation-comments">
                  <label htmlFor="evaluation-comments">Comments <span>Optional</span></label>
                  <textarea id="evaluation-comments" value={comments} maxLength="2000" onChange={(event) => setComments(event.target.value)} placeholder="Share constructive, respectful feedback..." />
                </div>
                {error && <p className="err" role="alert">{error}</p>}
                <button className="primary evaluation-submit" type="submit" disabled={submitting}>{submitting ? "Submitting..." : "Submit evaluation"}</button>
              </form>
            </section>
          ) : (
            <section className="evaluation-success"><h1>Faculty not available</h1><p>{error || "This faculty evaluation could not be opened."}</p></section>
          )}
        </div>
      </div>
    </SiteLayout>
  );
}
