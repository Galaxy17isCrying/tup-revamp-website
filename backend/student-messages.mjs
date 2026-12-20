import express from "express";
import { appendMessage, deleteTrashedThread, getMessageThread, listMessageThreads, messageText, positiveId, setMessageTrash } from "./message-service.mjs";
import { studentMessageRateLimit } from "./middleware/rate-limits.mjs";

const FOLDERS = ["inbox", "sent", "trash", "drafts"];

export function studentMessagesRouter(pool) {
  const router = express.Router();

  async function recipientExists(id) {
    const [rows] = await pool.execute("SELECT id FROM staff WHERE id = ?", [id]);
    return Boolean(rows[0]);
  }

  router.get("/recipients", async (_request, response) => {
    const [rows] = await pool.execute(
      `SELECT id, name, role, college_code FROM staff
       ORDER BY FIELD(role, 'registrar', 'dean', 'teacher', 'uitc'), college_code, name`,
    );
    response.json(rows);
  });

  router.get("/", async (request, response) => {
    const folder = typeof request.query.folder === "string" ? request.query.folder : "inbox";
    if (!FOLDERS.includes(folder)) return response.status(400).json({ error: "Choose a valid message folder." });
    if (folder === "drafts") {
      const [rows] = await pool.execute(
        `SELECT d.id, d.subject, d.body, d.updated_at, d.recipient_staff_id,
                s.name AS recipient_name, s.role AS recipient_role, s.college_code
         FROM student_message_drafts d
         LEFT JOIN staff s ON s.id = d.recipient_staff_id
         WHERE d.student_id = ?
         ORDER BY d.updated_at DESC, d.id DESC`,
        [request.student.id],
      );
      return response.json(rows);
    }
    response.json(await listMessageThreads(pool, "student", request.student.id, folder));
  });

  router.post("/", studentMessageRateLimit, async (request, response) => {
    const { recipient_staff_id, subject, body } = request.body || {};
    const recipientId = positiveId(recipient_staff_id);
    if (!recipientId || !messageText(subject, { max: 160 }) || !messageText(body, { max: 5000 })) {
      return response.status(400).json({ error: "Choose a recipient and enter a subject and message (up to 5,000 characters)." });
    }
    if (!(await recipientExists(recipientId))) return response.status(404).json({ error: "That staff recipient was not found." });

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        "INSERT INTO message_threads (student_id, staff_id, subject) VALUES (?, ?, ?)",
        [request.student.id, recipientId, subject.trim()],
      );
      await appendMessage(connection, { threadId: result.insertId, senderType: "student", senderId: request.student.id, body });
      await connection.commit();
      response.status(201).json({ id: result.insertId });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });

  router.post("/drafts", async (request, response) => {
    const { id, recipient_staff_id, subject = "", body = "" } = request.body || {};
    const draftId = id == null ? null : positiveId(id);
    const recipientId = recipient_staff_id == null || recipient_staff_id === "" ? null : positiveId(recipient_staff_id);
    if ((id != null && !draftId) || (recipient_staff_id != null && recipient_staff_id !== "" && !recipientId)
      || !messageText(subject, { min: 0, max: 160 }) || !messageText(body, { min: 0, max: 5000 })) {
      return response.status(400).json({ error: "Draft fields are invalid or too long." });
    }
    if (recipientId && !(await recipientExists(recipientId))) return response.status(404).json({ error: "That staff recipient was not found." });

    if (draftId) {
      const [existing] = await pool.execute(
        "SELECT id FROM student_message_drafts WHERE id = ? AND student_id = ?",
        [draftId, request.student.id],
      );
      if (!existing[0]) return response.status(404).json({ error: "Draft not found." });
      await pool.execute(
        `UPDATE student_message_drafts SET recipient_staff_id = ?, subject = ?, body = ?
         WHERE id = ? AND student_id = ?`,
        [recipientId, subject.trim(), body, draftId, request.student.id],
      );
      return response.json({ id: draftId });
    }
    const [result] = await pool.execute(
      "INSERT INTO student_message_drafts (student_id, recipient_staff_id, subject, body) VALUES (?, ?, ?, ?)",
      [request.student.id, recipientId, subject.trim(), body],
    );
    response.status(201).json({ id: result.insertId });
  });

  router.delete("/drafts/:id", async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid draft." });
    const [result] = await pool.execute(
      "DELETE FROM student_message_drafts WHERE id = ? AND student_id = ?",
      [id, request.student.id],
    );
    result.affectedRows ? response.json({ deleted: true }) : response.status(404).json({ error: "Draft not found." });
  });

  router.post("/drafts/:id/send", studentMessageRateLimit, async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid draft." });
    const [drafts] = await pool.execute(
      "SELECT recipient_staff_id, subject, body FROM student_message_drafts WHERE id = ? AND student_id = ?",
      [id, request.student.id],
    );
    const draft = drafts[0];
    if (!draft) return response.status(404).json({ error: "Draft not found." });
    if (!draft.recipient_staff_id || !messageText(draft.subject, { max: 160 }) || !messageText(draft.body, { max: 5000 })) {
      return response.status(400).json({ error: "Choose a recipient and complete the subject and message before sending." });
    }
    if (!(await recipientExists(draft.recipient_staff_id))) return response.status(404).json({ error: "That staff recipient was not found." });

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        "INSERT INTO message_threads (student_id, staff_id, subject) VALUES (?, ?, ?)",
        [request.student.id, draft.recipient_staff_id, draft.subject.trim()],
      );
      await appendMessage(connection, { threadId: result.insertId, senderType: "student", senderId: request.student.id, body: draft.body });
      await connection.execute("DELETE FROM student_message_drafts WHERE id = ? AND student_id = ?", [id, request.student.id]);
      await connection.commit();
      response.status(201).json({ id: result.insertId });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });

  router.get("/:id", async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid message thread." });
    const thread = await getMessageThread(pool, "student", request.student.id, id);
    thread ? response.json(thread) : response.status(404).json({ error: "Message thread not found." });
  });

  router.post("/:id/reply", studentMessageRateLimit, async (request, response) => {
    const id = positiveId(request.params.id);
    const { body } = request.body || {};
    if (!id || !messageText(body, { max: 5000 })) return response.status(400).json({ error: "Enter a reply of up to 5,000 characters." });
    const [threads] = await pool.execute(
      "SELECT id FROM message_threads WHERE id = ? AND student_id = ? AND student_trashed_at IS NULL AND student_deleted_at IS NULL",
      [id, request.student.id],
    );
    if (!threads[0]) return response.status(404).json({ error: "Message thread not found." });
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await appendMessage(connection, { threadId: id, senderType: "student", senderId: request.student.id, body });
      await connection.commit();
      response.status(201).json({ sent: true });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });

  router.patch("/:id/trash", async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid message thread." });
    const changed = await setMessageTrash(pool, "student", request.student.id, id, true);
    changed ? response.json({ trashed: true }) : response.status(404).json({ error: "Message thread not found." });
  });

  router.patch("/:id/restore", async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid message thread." });
    const changed = await setMessageTrash(pool, "student", request.student.id, id, false);
    changed ? response.json({ restored: true }) : response.status(404).json({ error: "Message thread not found." });
  });

  router.delete("/:id", async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid message thread." });
    const deleted = await deleteTrashedThread(pool, "student", request.student.id, id);
    deleted ? response.json({ deleted: true }) : response.status(404).json({ error: "Trashed message not found." });
  });

  return router;
}
