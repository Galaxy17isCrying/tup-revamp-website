import { LibraryError } from "./errors.mjs";

const RESOURCE_COLUMNS = `
  r.id, r.title, r.description, r.category_id AS categoryId, c.name AS category,
         r.subject_id AS subjectId, s.code AS subjectCode, s.name AS subject,
         r.author, r.tags, r.file_name AS fileName, r.storage_key AS storageKey,
         r.mime_type AS mimeType, r.file_size_bytes AS fileSizeBytes, r.status,
         r.view_count AS viewCount, r.download_count AS downloadCount,
         r.uploaded_at AS uploadedAt, r.updated_at AS updatedAt`;
const RESOURCE_FROM = `
  FROM library_resources r
  JOIN library_categories c ON c.id = r.category_id
  LEFT JOIN library_subjects s ON s.id = r.subject_id`;
const RESOURCE_SELECT = `SELECT ${RESOURCE_COLUMNS} ${RESOURCE_FROM}`;

const SORTS = {
  newest: "r.uploaded_at DESC, r.id DESC",
  alphabetical: "r.title ASC, r.id ASC",
  popular: "r.download_count DESC, r.view_count DESC, r.uploaded_at DESC",
};

const FILE_TYPES = {
  pdf: "application/pdf",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function normalizeResource(row, includeStorageKey = false) {
  if (!row) return null;
  let tags = row.tags;
  if (typeof tags === "string") {
    try {
      tags = JSON.parse(tags);
    } catch (error) {
      throw new Error("Stored resource tags contain invalid JSON.", { cause: error });
    }
  }
  if (tags == null) tags = [];
  if (!Array.isArray(tags)) throw new Error("Stored resource tags are not a list.");
  const resource = {
    ...row,
    id: Number(row.id),
    categoryId: Number(row.categoryId),
    subjectId: row.subjectId == null ? null : Number(row.subjectId),
    fileSizeBytes: Number(row.fileSizeBytes),
    viewCount: Number(row.viewCount),
    downloadCount: Number(row.downloadCount),
    tags,
  };
  if (!includeStorageKey) delete resource.storageKey;
  return resource;
}

export class LibraryResourceRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async listResources({ search = "", categoryId, subjectId, fileType = "", sort = "newest", page = 1, pageSize = 24, status = "published" } = {}) {
    const filters = [];
    const values = [];
    if (status) {
      filters.push("r.status = ?");
      values.push(status);
    }
    if (search) {
      const term = `%${search.replace(/[%_]/g, " ")}%`;
      filters.push("(r.title LIKE ? OR r.description LIKE ? OR r.author LIKE ? OR CAST(r.tags AS CHAR) LIKE ? OR c.name LIKE ? OR s.name LIKE ? OR s.code LIKE ?)");
      values.push(term, term, term, term, term, term, term);
    }
    if (categoryId) {
      filters.push("r.category_id = ?");
      values.push(categoryId);
    }
    if (subjectId) {
      filters.push("r.subject_id = ?");
      values.push(subjectId);
    }
    if (fileType) {
      filters.push("r.mime_type = ?");
      values.push(FILE_TYPES[fileType]);
    }
    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    const offset = (page - 1) * pageSize;
    const [rows] = await this.pool.execute(
      `${RESOURCE_SELECT} ${where} ORDER BY ${SORTS[sort]} LIMIT ? OFFSET ?`,
      [...values, pageSize, offset],
    );
    const [counts] = await this.pool.execute(
      `SELECT COUNT(*) AS total FROM library_resources r
       JOIN library_categories c ON c.id = r.category_id
       LEFT JOIN library_subjects s ON s.id = r.subject_id ${where}`,
      values,
    );
    return { items: rows.map(normalizeResource), total: Number(counts[0].total), page, pageSize };
  }

  async getResource(id, status = null) {
    const statusFilter = status ? "AND r.status = ?" : "";
    const [rows] = await this.pool.execute(
      `${RESOURCE_SELECT} WHERE r.id = ? ${statusFilter} LIMIT 1`,
      status ? [id, status] : [id],
    );
    return normalizeResource(rows[0], true);
  }

  async createResource(resource, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        `INSERT INTO library_resources
          (title, description, category_id, subject_id, author, tags, file_name, storage_key, mime_type, file_size_bytes, uploaded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          resource.title, resource.description, resource.categoryId, resource.subjectId,
          resource.author, JSON.stringify(resource.tags), resource.fileName, resource.storageKey,
          resource.mimeType, resource.fileSizeBytes, staff.id,
        ],
      );
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'resource_uploaded', ?)",
        [staff.id, staff.username, resource.title],
      );
      await connection.commit();
      return { created: true, id: Number(result.insertId), status: "pending_review" };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async updateResource(id, changes, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        "SELECT id, status FROM library_resources WHERE id = ? FOR UPDATE",
        [id],
      );
      if (!rows[0] || rows[0].status === "archived") throw new LibraryError(404, "Resource not found.");
      const status = rows[0].status === "published" && staff.role !== "library_admin"
        ? "pending_review"
        : rows[0].status;
      await connection.execute(
        `UPDATE library_resources
         SET title = ?, description = ?, category_id = ?, subject_id = ?, author = ?, tags = ?, status = ?
         WHERE id = ?`,
        [changes.title, changes.description, changes.categoryId, changes.subjectId, changes.author, JSON.stringify(changes.tags), status, id],
      );
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'resource_updated', ?)",
        [staff.id, staff.username, `${id}: ${changes.title}`],
      );
      await connection.commit();
      return { updated: true, status };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async setResourceStatus(id, status, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        "SELECT id, title FROM library_resources WHERE id = ? AND status <> 'archived' FOR UPDATE",
        [id],
      );
      if (!rows[0]) throw new LibraryError(404, "Resource not found.");
      await connection.execute("UPDATE library_resources SET status = ? WHERE id = ?", [status, id]);
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'resource_status_changed', ?)",
        [staff.id, staff.username, `${id}: ${status}`],
      );
      await connection.commit();
      return { updated: true, status };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async listCategories() {
    const [rows] = await this.pool.execute(
      "SELECT id, name, slug, description FROM library_categories ORDER BY name",
    );
    return rows.map((row) => ({ ...row, id: Number(row.id) }));
  }

  async createCategory(category, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        "INSERT INTO library_categories (name, slug, description) VALUES (?, ?, ?)",
        [category.name, category.slug, category.description],
      );
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'category_created', ?)",
        [staff.id, staff.username, category.name],
      );
      await connection.commit();
      return { created: true, id: Number(result.insertId) };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async deleteCategory(id, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute("SELECT id, name FROM library_categories WHERE id = ? FOR UPDATE", [id]);
      if (!rows[0]) throw new LibraryError(404, "Category not found.");
      await connection.execute("DELETE FROM library_categories WHERE id = ?", [id]);
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'category_deleted', ?)",
        [staff.id, staff.username, rows[0].name],
      );
      await connection.commit();
      return { deleted: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async listSubjects() {
    const [rows] = await this.pool.execute(
      "SELECT id, code, name, description FROM library_subjects ORDER BY name",
    );
    return rows.map((row) => ({ ...row, id: Number(row.id) }));
  }

  async createSubject(subject, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        "INSERT INTO library_subjects (code, name, description) VALUES (?, ?, ?)",
        [subject.code, subject.name, subject.description],
      );
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'subject_created', ?)",
        [staff.id, staff.username, `${subject.code}: ${subject.name}`],
      );
      await connection.commit();
      return { created: true, id: Number(result.insertId) };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async deleteSubject(id, staff) {
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute("SELECT id, code, name FROM library_subjects WHERE id = ? FOR UPDATE", [id]);
      if (!rows[0]) throw new LibraryError(404, "Subject not found.");
      await connection.execute("DELETE FROM library_subjects WHERE id = ?", [id]);
      await connection.execute(
        "INSERT INTO library_audit_log (actor_type, actor_id, actor_label, action, detail) VALUES ('staff', ?, ?, 'subject_deleted', ?)",
        [staff.id, staff.username, `${rows[0].code}: ${rows[0].name}`],
      );
      await connection.commit();
      return { deleted: true };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async recordActivity(resourceId, studentId, activity) {
    if (!["view", "download"].includes(activity)) {
      throw new LibraryError(400, "Choose a valid resource activity.");
    }
    const connection = await this.pool.getConnection();
    try {
      await connection.beginTransaction();
      const countColumn = activity === "download" ? "download_count" : "view_count";
      const [result] = await connection.execute(
        `UPDATE library_resources SET ${countColumn} = ${countColumn} + 1 WHERE id = ? AND status = 'published'`,
        [resourceId],
      );
      if (!result.affectedRows) throw new LibraryError(404, "Resource not found.");
      if (studentId) {
        await connection.execute(
          `INSERT INTO library_student_resources (student_id, resource_id, last_viewed_at)
           VALUES (?, ?, UTC_TIMESTAMP())
           ON DUPLICATE KEY UPDATE last_viewed_at = UTC_TIMESTAMP()`,
          [studentId, resourceId],
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  async setFavorite(resourceId, studentId, favorite) {
    await this.pool.execute(
      `INSERT INTO library_student_resources (student_id, resource_id, is_favorite)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE is_favorite = VALUES(is_favorite)`,
      [studentId, resourceId, favorite],
    );
    return { favorite };
  }

  async updateProgress(resourceId, studentId, progress) {
    await this.pool.execute(
      `INSERT INTO library_student_resources (student_id, resource_id, progress_percent)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE progress_percent = VALUES(progress_percent)`,
      [studentId, resourceId, progress],
    );
    return { progress };
  }

  async listStudentResources(studentId, mode, limit = 100) {
    let condition = "sr.last_viewed_at IS NOT NULL";
    let order = "sr.last_viewed_at DESC";
    if (mode === "favorites") {
      condition = "sr.is_favorite = TRUE";
      order = "r.title ASC";
    }
    if (mode === "progress") {
      condition = "sr.progress_percent > 0";
      order = "sr.updated_at DESC";
    }
    const [rows] = await this.pool.execute(
      `SELECT ${RESOURCE_COLUMNS}, sr.is_favorite, sr.progress_percent, sr.last_viewed_at
       ${RESOURCE_FROM}
       JOIN library_student_resources sr ON sr.resource_id = r.id
       WHERE sr.student_id = ? AND r.status = 'published' AND ${condition}
       ORDER BY ${order} LIMIT ?`,
      [studentId, limit],
    );
    return rows.map((row) => ({
      ...normalizeResource(row),
      isFavorite: Boolean(row.is_favorite),
      progress: Number(row.progress_percent || 0),
      lastViewedAt: row.last_viewed_at || null,
    }));
  }

  async recommendations(studentId, limit = 8) {
    const [rows] = await this.pool.execute(
      `${RESOURCE_SELECT}
       WHERE r.status = 'published'
         AND r.id NOT IN (
           SELECT resource_id FROM library_student_resources WHERE student_id = ? AND is_favorite = TRUE
         )
         AND (
           r.subject_id IN (
             SELECT DISTINCT r2.subject_id FROM library_resources r2
             JOIN library_student_resources sr2 ON sr2.resource_id = r2.id
             WHERE sr2.student_id = ? AND sr2.is_favorite = TRUE AND r2.subject_id IS NOT NULL
           )
           OR r.category_id IN (
             SELECT DISTINCT r3.category_id FROM library_resources r3
             JOIN library_student_resources sr3 ON sr3.resource_id = r3.id
             WHERE sr3.student_id = ? AND sr3.is_favorite = TRUE
           )
         )
       ORDER BY r.download_count DESC, r.view_count DESC, r.uploaded_at DESC LIMIT ?`,
      [studentId, studentId, studentId, limit],
    );
    if (rows.length) return rows.map(normalizeResource);
    const popular = await this.listResources({ sort: "popular", page: 1, pageSize: limit });
    return popular.items;
  }

  async listCollections(studentId) {
    const [rows] = await this.pool.execute(
      `SELECT c.id, c.name, c.created_at AS createdAt, c.updated_at AS updatedAt,
              COUNT(cr.resource_id) AS itemCount
       FROM library_collections c LEFT JOIN library_collection_resources cr ON cr.collection_id = c.id
       WHERE c.student_id = ? GROUP BY c.id ORDER BY c.updated_at DESC`,
      [studentId],
    );
    return rows.map((row) => ({ ...row, id: Number(row.id), itemCount: Number(row.itemCount) }));
  }

  async createCollection(studentId, name) {
    const [result] = await this.pool.execute(
      "INSERT INTO library_collections (student_id, name) VALUES (?, ?)",
      [studentId, name],
    );
    return { created: true, id: Number(result.insertId), name };
  }

  async deleteCollection(collectionId, studentId) {
    const [result] = await this.pool.execute(
      "DELETE FROM library_collections WHERE id = ? AND student_id = ?",
      [collectionId, studentId],
    );
    if (!result.affectedRows) throw new LibraryError(404, "Collection not found.");
    return { deleted: true };
  }

  async addCollectionResource(collectionId, resourceId, studentId) {
    const [collections] = await this.pool.execute(
      "SELECT id FROM library_collections WHERE id = ? AND student_id = ?",
      [collectionId, studentId],
    );
    if (!collections[0]) throw new LibraryError(404, "Collection not found.");
    const [resources] = await this.pool.execute(
      "SELECT id FROM library_resources WHERE id = ? AND status = 'published'",
      [resourceId],
    );
    if (!resources[0]) throw new LibraryError(404, "Resource not found.");
    await this.pool.execute(
      "INSERT IGNORE INTO library_collection_resources (collection_id, resource_id) VALUES (?, ?)",
      [collectionId, resourceId],
    );
    return { added: true };
  }

  async removeCollectionResource(collectionId, resourceId, studentId) {
    const [result] = await this.pool.execute(
      `DELETE cr FROM library_collection_resources cr
       JOIN library_collections c ON c.id = cr.collection_id
       WHERE c.id = ? AND c.student_id = ? AND cr.resource_id = ?`,
      [collectionId, studentId, resourceId],
    );
    if (!result.affectedRows) throw new LibraryError(404, "Collection item not found.");
    return { removed: true };
  }

  async getCollection(collectionId, studentId) {
    const [collections] = await this.pool.execute(
      "SELECT id, name FROM library_collections WHERE id = ? AND student_id = ?",
      [collectionId, studentId],
    );
    if (!collections[0]) throw new LibraryError(404, "Collection not found.");
    const [rows] = await this.pool.execute(
      `${RESOURCE_SELECT}
       JOIN library_collection_resources cr ON cr.resource_id = r.id
       WHERE cr.collection_id = ? AND r.status = 'published'
       ORDER BY cr.added_at DESC`,
      [collectionId],
    );
    return { id: Number(collections[0].id), name: collections[0].name, items: rows.map(normalizeResource) };
  }
}
