// Append-only trail of who did what. Never blocks or fails the request it describes.
export const audit = (pool, actor, action, detail = "") =>
  pool.execute("INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)", [String(actor).slice(0, 120), action, String(detail).slice(0, 255)])
    .catch((error) => console.error("Audit write failed:", error.message));
