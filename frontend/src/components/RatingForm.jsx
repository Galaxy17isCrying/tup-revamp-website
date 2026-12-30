import { useState } from "react";

export default function RatingForm({ area, name }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [state, setState] = useState({ message: "", busy: false, sent: false });

  const submit = async (event) => {
    event.preventDefault();
    setState({ message: "", busy: true, sent: false });
    try {
      const response = await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ area, stars, comment }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Your rating was not sent. Try again.");
      setState({ message: "Thank you. Your rating was sent.", busy: false, sent: true });
    } catch (error) {
      setState({ message: error.message, busy: false, sent: false });
    }
  };

  return (
    <form className="rating" id="rate" onSubmit={submit}>
      <fieldset disabled={state.busy || state.sent}>
        <legend>Rate {name}</legend>
        <div className="rating-stars">{[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= stars ? "on" : undefined}>
            <input type="radio" name={`stars-${area}`} value={n} checked={stars === n} onChange={() => setStars(n)} required />
            <span aria-hidden="true">{n <= stars ? "★" : "☆"}</span><span className="sr-only">{n} of 5 stars</span>
          </label>
        ))}</div>
        <label>Comment (optional)<textarea maxLength={500} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
        <button className="btn gold" type="submit">{state.busy ? "Sending…" : "Send rating"}</button>
      </fieldset>
      <p role="status">{state.message}</p>
    </form>
  );
}
