import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import { projectRoot } from "../services/content-service.mjs";
import { LibraryError } from "./errors.mjs";

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const FILE_TYPES = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const PREVIEW_TYPES = new Set(["application/pdf", "text/plain", "image/png", "image/jpeg", "image/webp"]);

function safeFileName(name) {
  const leaf = String(name || "resource").replace(/\\/g, "/").split("/").pop();
  return leaf.replace(/[\u0000-\u001f\u007f"]/g, "").trim().slice(0, 255) || "resource";
}

function hasExpectedSignature(mimeType, head) {
  if (mimeType === "application/pdf") return head.toString("ascii", 0, 5) === "%PDF-";
  if (mimeType === "image/png") return head.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === "image/jpeg") return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (mimeType === "image/webp") return head.toString("ascii", 0, 4) === "RIFF" && head.toString("ascii", 8, 12) === "WEBP";
  if (mimeType.startsWith("application/vnd.openxmlformats-officedocument.")) {
    return head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
  }
  if (mimeType === "text/plain") return !head.includes(0);
  return false;
}

export class LibraryFileStorage {
  constructor(directory = process.env.LIBRARY_UPLOAD_DIRECTORY?.trim()) {
    this.directory = path.resolve(directory || path.join(projectRoot, "..", ".coding-university-library"));
    const publicDirectories = [projectRoot, path.resolve(projectRoot, "dist"), path.resolve(projectRoot, "frontend")];
    for (const publicDirectory of publicDirectories) {
      const relative = path.relative(publicDirectory, this.directory);
      if (relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative))) {
        throw new Error("Library uploads must be stored outside the application and public directories.");
      }
    }
  }

  uploadMiddleware() {
    const storage = multer.diskStorage({
      destination: (_request, _file, callback) => {
        fs.mkdir(this.directory, { recursive: true, mode: 0o700 })
          .then(() => callback(null, this.directory))
          .catch(callback);
      },
      filename: (_request, _file, callback) => callback(null, `${randomUUID()}.upload`),
    });
    return multer({
      storage,
      limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 8, parts: 10 },
      fileFilter: (_request, file, callback) => {
        const extension = path.extname(file.originalname).toLowerCase();
        if (FILE_TYPES[extension] !== file.mimetype) {
          return callback(new LibraryError(400, "Upload a PDF, text, PNG, JPEG, WebP, DOCX, PPTX, or XLSX file."));
        }
        return callback(null, true);
      },
    }).single("file");
  }

  async accept(file) {
    if (!file || file.size < 1 || file.size > MAX_FILE_SIZE) {
      throw new LibraryError(400, "Choose a file smaller than 25 MB.");
    }
    let handle;
    try {
      handle = await fs.open(file.path, "r");
      const head = Buffer.alloc(Math.min(file.size, 16));
      const { bytesRead } = await handle.read(head, 0, head.length, 0);
      const bytes = head.subarray(0, bytesRead);
      if (!hasExpectedSignature(file.mimetype, bytes)) {
        throw new LibraryError(400, "The file content does not match its file type.");
      }
    } finally {
      await handle?.close();
    }
    const storageKey = randomUUID();
    const destination = this.resolve(storageKey);
    await fs.rename(file.path, destination);
    return {
      storageKey,
      fileName: safeFileName(file.originalname),
      mimeType: file.mimetype,
      fileSizeBytes: file.size,
    };
  }

  async discardTemporary(file) {
    if (!file?.path) return;
    await fs.rm(file.path, { force: true });
  }

  async remove(storageKey) {
    await fs.rm(this.resolve(storageKey), { force: true });
  }

  async assertExists(storageKey) {
    try {
      await fs.access(this.resolve(storageKey));
    } catch (error) {
      if (error.code === "ENOENT") throw new LibraryError(404, "Resource file not found.");
      throw error;
    }
  }

  resolve(storageKey) {
    if (typeof storageKey !== "string" || !/^[0-9a-f-]{36}$/.test(storageKey)) {
      throw new LibraryError(404, "Resource file not found.");
    }
    const resolved = path.resolve(this.directory, storageKey);
    const relative = path.relative(this.directory, resolved);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new LibraryError(404, "Resource file not found.");
    }
    return resolved;
  }

  previewable(mimeType) {
    return PREVIEW_TYPES.has(mimeType);
  }
}

