import express from "express";
import { hashPassword, tempPassword } from "./auth.mjs";

const CATEGORIES = ["account_access", "portal_error", "wifi_network", "email", "other"];
const STATUSES = ["open", "in_progress", "resolved", "closed"];
const PRIORITIES = ["low", "normal", "high"];
// Table names come only from this map, never from the request.
const ACCOUNTS = {
  student: { table: "students", sessions: "student_sessions", key: "student_id", name: "name" },
  staff: { table: "staff", sessions: "staff_sessions", key: "staff_id", name: "name" },
  applicant: { table: "applicants", sessions: "applicant_sessions", key: "applicant_id", name: "CONCAT(first_name, ' ', last_name)" },
};

export function uitcRouter({ pool, auth, fail, audit, text }) {
  const router = express.Router();

  // ---- every signed-in staff member can ask UITC for help ----
  router.get("/my-tickets", auth(), async (request, response) => {
    const [rows] = await pool.execute(
      "SELECT id, category, subject, body, status, priority, resolution_note, created_at, updated_at FROM support_tickets WHERE requester_type = 'staff' AND requester_id = ? ORDER BY id DESC LIMIT 50", [request.user.id]);
    response.json(rows);
  });

  router.post("/my-tickets", auth(), async (request, response) => {
    const { category, subject, body } = request.body || {};
    if (!CATEGORIES.includes(category) || !text(subject, 3, 160) || !text(body, 10, 2000)) return fail(response, 400, "Choose a category, a subject and describe the problem (at least 10 characters).");
    const [[open]] = await pool.execute("SELECT COUNT(*) AS n FROM support_tickets WHERE requester_type = 'staff' AND requester_id = ? AND status IN ('open', 'in_progress')", [request.user.id]);
    if (open.n >= 5) return fail(response, 429, "You already have 5 open tickets. Wait for UITC to resolve some first.");
    await pool.execute("INSERT INTO support_tickets (requester_type, requester_id, requester_name, requester_username, category, subject, body) VALUES ('staff', ?, ?, ?, ?, ?, ?)",
      [request.user.id, request.user.name, request.user.username, category, subject.trim(), body.trim()]);
    response.status(201).json({ created: true });
  });

  // ---- ticket queue ----
  router.get("/tickets", auth("uitc"), async (_request, response) => {
    const [rows] = await pool.execute(
      `SELECT t.id, t.requester_type, t.requester_name, t.requester_username, t.category, t.subject, t.body, t.status, t.priority, t.resolution_note, t.created_at, t.updated_at, a.name AS assignee
       FROM support_tickets t LEFT JOIN staff a ON a.id = t.assigned_to
       ORDER BY t.status IN ('resolved', 'closed'), FIELD(t.priority, 'high', 'normal', 'low'), t.created_at`);
    response.json(rows);
  });

  router.patch("/tickets/:id", auth("uitc"), async (request, response) => {
    const b = request.body || {};
    const [[ticket]] = await pool.execute("SELECT id, status, priority, assigned_to FROM support_tickets WHERE id = ?", [Number(request.params.id)]);
    if (!ticket) return fail(response, 404, "Ticket not found.");
    const status = b.status ?? ticket.status;
    const priority = b.priority ?? ticket.priority;
    if (!STATUSES.includes(status) || !PRIORITIES.includes(priority)) return fail(response, 400, "Choose a valid status and priority.");
    if (status === "resolved" && !text(b.resolution_note, 3, 500)) return fail(response, 400, "Describe how it was resolved so the requester can see it.");
    const assigned = status === "open" ? null : ticket.assigned_to ?? request.user.id; // taking a ticket assigns it to you
    await pool.execute("UPDATE support_tickets SET status = ?, priority = ?, assigned_to = ?, resolution_note = COALESCE(?, resolution_note) WHERE id = ?",
      [status, priority, assigned, text(b.resolution_note, 1, 500) ? b.resolution_note.trim() : null, ticket.id]);
    audit(request.user, "ticket_updated", `#${ticket.id} -> ${status}, ${priority}`);
    response.json({ status, priority });
  });

  // ---- accounts: find, reset password, disable, sign out everywhere ----
  router.get("/accounts", auth("uitc"), async (request, response) => {
    const q = `%${String(request.query.q || "").trim().slice(0, 40)}%`;
    const wanted = request.query.type && ACCOUNTS[request.query.type] ? [request.query.type] : Object.keys(ACCOUNTS);
    const found = [];
    for (const type of wanted) {
      const a = ACCOUNTS[type];
      const extra = type === "staff" ? "role AS detail" : type === "student" ? "CONCAT('Year ', year_level) AS detail" : "email AS detail";
      const mfa = type === "staff" ? "mfa_enabled_at IS NOT NULL AS mfa_enabled" : "NULL AS mfa_enabled";
      const [rows] = await pool.execute(
        `SELECT id, username, ${a.name} AS name, ${extra}, ${mfa}, disabled_at IS NOT NULL AS disabled,
                (SELECT COUNT(*) FROM ${a.sessions} s WHERE s.${a.key} = ${a.table}.id AND s.expires_at > UTC_TIMESTAMP()) AS sessions
         FROM ${a.table} WHERE username LIKE ? OR ${a.name} LIKE ? ORDER BY username LIMIT 40`, [q, q]);
      found.push(...rows.map((r) => ({
        ...r,
        type,
        disabled: Boolean(r.disabled),
        mfa_enabled: r.mfa_enabled === null ? null : Boolean(r.mfa_enabled),
        is_self: type === "staff" && r.id === request.user.id,
        sessions: Number(r.sessions),
      })));
    }
    response.json(found);
  });

  const target = async (request, response) => {
    const a = ACCOUNTS[request.params.type];
    const [rows] = a ? await pool.execute(`SELECT id, username FROM ${a.table} WHERE id = ?`, [Number(request.params.id)]) : [[]];
    if (!rows[0]) { fail(response, 404, "Account not found."); return null; }
    return { ...a, ...rows[0], isSelf: request.params.type === "staff" && rows[0].id === request.user.id };
  };
  const endSessions = (t) => pool.execute(`DELETE FROM ${t.sessions} WHERE ${t.key} = ?`, [t.id]);

  router.post("/accounts/:type/:id/reset-password", auth("uitc"), async (request, response) => {
    const t = await target(request, response);
    if (!t) return;
    if (t.isSelf) return fail(response, 400, "Change your own password from the Password tab.");
    const password = tempPassword();
    await pool.execute(
      `UPDATE ${t.table} SET password_hash = ?${request.params.type === "staff" ? ", password_change_required = TRUE" : ""} WHERE id = ?`,
      [await hashPassword(password), t.id],
    );
    await endSessions(t);
    audit(request.user, "password_reset", `${request.params.type} ${t.username}`);
    response.json({ username: t.username, temporary_password: password });
  });

  router.post("/accounts/:type/:id/reset-mfa", auth("uitc"), async (request, response) => {
    if (request.params.type !== "staff") return fail(response, 400, "MFA reset is only available for staff accounts.");
    const t = await target(request, response);
    if (!t) return;
    if (t.isSelf) return fail(response, 400, "Another UITC administrator must reset your MFA.");

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute(
        "UPDATE staff SET mfa_secret_encrypted = NULL, mfa_enabled_at = NULL, mfa_last_used_step = NULL, password_change_required = TRUE WHERE id = ?",
        [t.id],
      );
      await connection.execute("DELETE FROM staff_mfa_challenges WHERE staff_id = ?", [t.id]);
      await connection.execute("DELETE FROM staff_mfa_recovery_codes WHERE staff_id = ?", [t.id]);
      await connection.execute("DELETE FROM staff_sessions WHERE staff_id = ?", [t.id]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    audit(request.user, "staff_mfa_reset", t.username);
    response.json({ reset: true });
  });

  router.post("/accounts/:type/:id/disable", auth("uitc"), async (request, response) => {
    const t = await target(request, response);
    if (!t) return;
    const disable = request.body?.disabled !== false;
    if (disable && t.isSelf) return fail(response, 400, "You cannot disable your own account.");
    if (disable && request.params.type === "staff") {
      const [[other]] = await pool.execute("SELECT (SELECT role FROM staff WHERE id = ?) = 'uitc' AS is_uitc, (SELECT COUNT(*) FROM staff WHERE role = 'uitc' AND disabled_at IS NULL AND id <> ?) AS others", [t.id, t.id]);
      if (other.is_uitc && !other.others) return fail(response, 409, "That is the last active UITC account.");
    }
    await pool.execute(`UPDATE ${t.table} SET disabled_at = ${disable ? "UTC_TIMESTAMP()" : "NULL"} WHERE id = ?`, [t.id]);
    if (disable) await endSessions(t);
    audit(request.user, disable ? "account_disabled" : "account_enabled", `${request.params.type} ${t.username}`);
    response.json({ disabled: disable });
  });

  router.post("/accounts/:type/:id/sign-out", auth("uitc"), async (request, response) => {
    const t = await target(request, response);
    if (!t) return;
    await endSessions(t);
    audit(request.user, "signed_out_everywhere", `${request.params.type} ${t.username}`);
    response.json({ signedOut: true });
  });

  // ---- system health and audit trail ----
  router.get("/system", auth("uitc"), async (_request, response) => {
    const started = Date.now();
    const [[db]] = await pool.execute("SELECT VERSION() AS version");
    const pingMs = Date.now() - started;
    const count = async (table) => Number((await pool.execute(`SELECT COUNT(*) AS n FROM ${table}`))[0][0].n);
    const live = async (table) => Number((await pool.execute(`SELECT COUNT(*) AS n FROM ${table} WHERE expires_at > UTC_TIMESTAMP()`))[0][0].n);
    response.json({
      database: { version: db.version, pingMs },
      server: { node: process.version, uptimeSeconds: Math.round(process.uptime()), memoryMb: Math.round(process.memoryUsage().rss / 1048576), environment: process.env.NODE_ENV || "development" },
      counts: [["Students", await count("students")], ["Staff", await count("staff")], ["Applicants", await count("applicants")], ["Sections", await count("offerings")],
        ["Enrollments", await count("enrollments")], ["Grades", await count("grades")], ["Messages", await count("messages")], ["Audit entries", await count("audit_log")]],
      sessions: { students: await live("student_sessions"), staff: await live("staff_sessions"), applicants: await live("applicant_sessions") },
    });
  });

  router.get("/audit", auth("uitc"), async (request, response) => {
    const q = `%${String(request.query.q || "").trim().slice(0, 40)}%`;
    const before = Number(request.query.before) || 2 ** 31;
    const [rows] = await pool.execute(
      "SELECT id, actor, action, detail, created_at FROM audit_log WHERE id < ? AND (actor LIKE ? OR action LIKE ? OR detail LIKE ?) ORDER BY id DESC LIMIT 50", [before, q, q, q]);
    response.json(rows);
  });

  return router;
}
