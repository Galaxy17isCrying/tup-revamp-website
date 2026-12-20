import express from "express";
import { appendMessage, deleteTrashedThread, getMessageThread, listMessageThreads, messageText, positiveId, setMessageTrash } from "./message-service.mjs";
import { staffMessageRateLimit } from "./middleware/rate-limits.mjs";

const FOLDERS = ["inbox", "sent", "trash"];

export function staffMessagesRouter(pool, auth) {
  const router = express.Router();

  router.get("/", auth(), async (request, response) => {
    const folder = typeof request.query.folder === "string" ? request.query.folder : "inbox";
    if (!FOLDERS.includes(folder)) return response.status(400).json({ error: "Choose a valid message folder." });
    response.json(await listMessageThreads(pool, "staff", request.user.id, folder));
  });

  router.get("/:id", auth(), async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid message thread." });
    const thread = await getMessageThread(pool, "staff", request.user.id, id);
    thread ? response.json(thread) : response.status(404).json({ error: "Message thread not found." });
  });

  router.post("/:id/reply", staffMessageRateLimit, auth(), async (request, response) => {
    const id = positiveId(request.params.id);
    const { body } = request.body || {};
    if (!id || !messageText(body, { max: 5000 })) return response.status(400).json({ error: "Enter a reply of up to 5,000 characters." });
    const [threads] = await pool.execute(
      "SELECT id FROM message_threads WHERE id = ? AND staff_id = ? AND staff_trashed_at IS NULL AND staff_deleted_at IS NULL",
      [id, request.user.id],
    );
    if (!threads[0]) return response.status(404).json({ error: "Message thread not found." });

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await appendMessage(connection, { threadId: id, senderType: "staff", senderId: request.user.id, body });
      await connection.commit();
      response.status(201).json({ sent: true });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });

  router.patch("/:id/trash", auth(), async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid message thread." });
    const changed = await setMessageTrash(pool, "staff", request.user.id, id, true);
    changed ? response.json({ trashed: true }) : response.status(404).json({ error: "Message thread not found." });
  });

  router.patch("/:id/restore", auth(), async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid message thread." });
    const changed = await setMessageTrash(pool, "staff", request.user.id, id, false);
    changed ? response.json({ restored: true }) : response.status(404).json({ error: "Message thread not found." });
  });

  router.delete("/:id", auth(), async (request, response) => {
    const id = positiveId(request.params.id);
    if (!id) return response.status(400).json({ error: "Invalid message thread." });
    const deleted = await deleteTrashedThread(pool, "staff", request.user.id, id);
    deleted ? response.json({ deleted: true }) : response.status(404).json({ error: "Trashed message not found." });
  });

  return router;
}
