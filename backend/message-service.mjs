export function positiveId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function messageText(value, { min = 1, max }) {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

export async function listMessageThreads(pool, side, userId, folder) {
  const student = side === "student";
  const ownerColumn = student ? "student_id" : "staff_id";
  const trashColumn = student ? "student_trashed_at" : "staff_trashed_at";
  const deletedColumn = student ? "student_deleted_at" : "staff_deleted_at";
  const ownSender = side;
  const incomingSender = student ? "staff" : "student";
  let folderWhere;
  const args = [userId];

  if (folder === "trash") {
    folderWhere = `t.${trashColumn} IS NOT NULL`;
  } else {
    folderWhere = `t.${trashColumn} IS NULL`;
    if (folder === "inbox" || folder === "sent") {
      const sender = folder === "inbox" ? incomingSender : ownSender;
      folderWhere += " AND EXISTS (SELECT 1 FROM messages f WHERE f.thread_id = t.id AND f.sender_type = ?)";
      args.push(sender);
    } else {
      throw new Error("Unsupported message folder.");
    }
  }

  const [rows] = await pool.execute(
    `SELECT t.id, t.subject, t.updated_at,
            st.name AS student_name, st.student_id,
            sf.name AS staff_name, sf.role AS staff_role, sf.college_code,
            (SELECT LEFT(m.body, 200) FROM messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS preview,
            (SELECT m.sender_type FROM messages m WHERE m.thread_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_sender_type,
            (SELECT COUNT(*) FROM messages unread WHERE unread.thread_id = t.id AND unread.sender_type = ? AND unread.read_at IS NULL) AS unread_count
     FROM message_threads t
     JOIN students st ON st.id = t.student_id
     JOIN staff sf ON sf.id = t.staff_id
     WHERE t.${ownerColumn} = ? AND t.${deletedColumn} IS NULL AND ${folderWhere}
     ORDER BY t.updated_at DESC, t.id DESC`,
    [incomingSender, ...args],
  );
  return rows.map((row) => ({
    id: row.id,
    subject: row.subject,
    updated_at: row.updated_at,
    counterpart_name: student ? row.staff_name : row.student_name,
    counterpart_type: student ? row.staff_role : "student",
    college_code: student ? row.college_code : null,
    preview: row.preview || "",
    last_sender_type: row.last_sender_type,
    unread_count: row.unread_count,
  }));
}

export async function getMessageThread(pool, side, userId, threadId) {
  const student = side === "student";
  const ownerColumn = student ? "student_id" : "staff_id";
  const deletedColumn = student ? "student_deleted_at" : "staff_deleted_at";
  const incomingSender = student ? "staff" : "student";
  const [threads] = await pool.execute(
    `SELECT t.id, t.subject, t.student_id, t.staff_id, t.student_trashed_at, t.staff_trashed_at,
            st.name AS student_name, st.student_id AS student_number,
            sf.name AS staff_name, sf.role AS staff_role, sf.college_code
     FROM message_threads t
     JOIN students st ON st.id = t.student_id
     JOIN staff sf ON sf.id = t.staff_id
     WHERE t.id = ? AND t.${ownerColumn} = ? AND t.${deletedColumn} IS NULL`,
    [threadId, userId],
  );
  const thread = threads[0];
  if (!thread) return null;

  await pool.execute(
    "UPDATE messages SET read_at = UTC_TIMESTAMP() WHERE thread_id = ? AND sender_type = ? AND read_at IS NULL",
    [threadId, incomingSender],
  );
  const [messages] = await pool.execute(
    `SELECT m.id, m.sender_type, m.body, m.sent_at, m.read_at,
            CASE WHEN m.sender_type = 'student' THEN st.name ELSE sf.name END AS sender_name
     FROM messages m
     LEFT JOIN students st ON st.id = m.student_sender_id
     LEFT JOIN staff sf ON sf.id = m.staff_sender_id
     WHERE m.thread_id = ?
     ORDER BY m.id`,
    [threadId],
  );
  return {
    id: thread.id,
    subject: thread.subject,
    is_trashed: student ? Boolean(thread.student_trashed_at) : Boolean(thread.staff_trashed_at),
    counterpart: student
      ? { id: thread.staff_id, name: thread.staff_name, role: thread.staff_role, college_code: thread.college_code }
      : { id: thread.student_id, name: thread.student_name, student_id: thread.student_number },
    messages,
  };
}

export async function appendMessage(connection, { threadId, senderType, senderId, body }) {
  const studentSender = senderType === "student";
  await connection.execute(
    `INSERT INTO messages (thread_id, sender_type, student_sender_id, staff_sender_id, body)
     VALUES (?, ?, ?, ?, ?)`,
    [threadId, senderType, studentSender ? senderId : null, studentSender ? null : senderId, body.trim()],
  );
  await connection.execute("UPDATE message_threads SET updated_at = UTC_TIMESTAMP() WHERE id = ?", [threadId]);
}

export async function setMessageTrash(pool, side, userId, threadId, trashed) {
  const student = side === "student";
  const ownerColumn = student ? "student_id" : "staff_id";
  const trashColumn = student ? "student_trashed_at" : "staff_trashed_at";
  const deletedColumn = student ? "student_deleted_at" : "staff_deleted_at";
  const [rows] = await pool.execute(
    `SELECT id FROM message_threads WHERE id = ? AND ${ownerColumn} = ? AND ${deletedColumn} IS NULL`,
    [threadId, userId],
  );
  if (!rows[0]) return false;
  await pool.execute(
    `UPDATE message_threads SET ${trashColumn} = ${trashed ? "UTC_TIMESTAMP()" : "NULL"} WHERE id = ?`,
    [threadId],
  );
  return true;
}

export async function deleteTrashedThread(pool, side, userId, threadId) {
  const ownerColumn = side === "student" ? "student_id" : "staff_id";
  const trashColumn = side === "student" ? "student_trashed_at" : "staff_trashed_at";
  const deletedColumn = side === "student" ? "student_deleted_at" : "staff_deleted_at";
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      `UPDATE message_threads SET ${deletedColumn} = UTC_TIMESTAMP()
       WHERE id = ? AND ${ownerColumn} = ? AND ${trashColumn} IS NOT NULL AND ${deletedColumn} IS NULL`,
      [threadId, userId],
    );
    if (!result.affectedRows) {
      await connection.rollback();
      return false;
    }
    await connection.execute(
      "DELETE FROM message_threads WHERE id = ? AND student_deleted_at IS NOT NULL AND staff_deleted_at IS NOT NULL",
      [threadId],
    );
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
