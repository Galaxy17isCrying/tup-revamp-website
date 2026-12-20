import { LibraryError } from "./errors.mjs";
import { LibraryResourceRepository } from "./resource-repository.mjs";

const FILE_TYPES = new Set(["pdf", "txt", "png", "jpg", "jpeg", "webp", "docx", "pptx", "xlsx"]);

function positiveId(value, message) {
  if ((typeof value !== "number" && typeof value !== "string") || !/^\d+$/.test(String(value))) {
    throw new LibraryError(400, message);
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new LibraryError(400, message);
  return id;
}

function pageNumber(value, fallback, maximum) {
  if (value == null || value === "") return fallback;
  if ((typeof value !== "number" && typeof value !== "string") || !/^\d+$/.test(String(value))) return NaN;
  const number = Number(value);
  return Number.isSafeInteger(number) && number <= maximum ? number : NaN;
}

function optionalText(value, maxLength, field) {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new LibraryError(400, `Check the ${field} length.`);
  }
  return value.trim() || null;
}

function parseTags(value) {
  let tags = value;
  if (typeof tags === "string") {
    try {
      tags = JSON.parse(tags);
    } catch {
      throw new LibraryError(400, "Tags must be a valid list.");
    }
  }
  if (tags == null || tags === "") return [];
  if (!Array.isArray(tags) || tags.length > 10 || tags.some((tag) => typeof tag !== "string" || tag.trim().length < 1 || tag.trim().length > 32)) {
    throw new LibraryError(400, "Add up to 10 tags, each no longer than 32 characters.");
  }
  return [...new Set(tags.map((tag) => tag.trim()))];
}

function resourceFields(body) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const categoryId = positiveId(body.categoryId, "Choose a resource category.");
  const subjectId = body.subjectId ? positiveId(body.subjectId, "Choose a valid subject.") : null;
  const author = optionalText(body.author, 120, "author");
  if (title.length < 2 || title.length > 160 || description.length < 10 || description.length > 1000) {
    throw new LibraryError(400, "Enter a title (2-160 characters) and description (10-1,000 characters).");
  }
  return { title, description, categoryId, subjectId, author, tags: parseTags(body.tags) };
}

export class LibraryResourceService {
  constructor(pool, storage) {
    this.repository = new LibraryResourceRepository(pool);
    this.storage = storage;
  }

  listResources(filters = {}) {
    if (filters.search != null && typeof filters.search !== "string") {
      throw new LibraryError(400, "Search terms must be text.");
    }
    if (filters.fileType != null && typeof filters.fileType !== "string") {
      throw new LibraryError(400, "Choose a supported file type.");
    }
    if (filters.sort != null && typeof filters.sort !== "string") {
      throw new LibraryError(400, "Choose a valid resource sort order.");
    }
    if (filters.status != null && typeof filters.status !== "string") {
      throw new LibraryError(400, "Choose a valid resource status.");
    }
    const search = typeof filters.search === "string" ? filters.search.trim().slice(0, 100) : "";
    const categoryId = filters.categoryId ? positiveId(filters.categoryId, "Choose a valid category.") : null;
    const subjectId = filters.subjectId ? positiveId(filters.subjectId, "Choose a valid subject.") : null;
    const sort = filters.sort == null || filters.sort === "" ? "newest" : filters.sort;
    const page = pageNumber(filters.page, 1, 10000);
    const pageSize = pageNumber(filters.pageSize, 24, 60);
    const fileType = typeof filters.fileType === "string" ? filters.fileType.toLowerCase() : "";
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1) {
      throw new LibraryError(400, "Choose a valid resource page and page size.");
    }
    if (fileType && !FILE_TYPES.has(fileType)) throw new LibraryError(400, "Choose a supported file type.");
    let status = "published";
    if (filters.status === "all") status = "";
    else if (filters.status != null && filters.status !== "") {
      if (!["pending_review", "published", "archived"].includes(filters.status)) {
        throw new LibraryError(400, "Choose a valid resource status.");
      }
      status = filters.status;
    }
    if (!["newest", "alphabetical", "popular"].includes(sort)) {
      throw new LibraryError(400, "Choose a valid resource sort order.");
    }
    return this.repository.listResources({ search, categoryId, subjectId, fileType, sort, page, pageSize, status });
  }

  async uploadResource(body, file, staff) {
    if (!file) throw new LibraryError(400, "Choose a file to upload.");
    let stored;
    try {
      const fields = resourceFields(body);
      stored = await this.storage.accept(file);
      return await this.repository.createResource({
        ...fields,
        ...stored,
      }, staff);
    } catch (error) {
      if (stored) await this.storage.remove(stored.storageKey);
      if (error.code === "ER_DUP_ENTRY") throw new LibraryError(409, "A resource with that file is already in the catalog.");
      if (error.code === "ER_NO_REFERENCED_ROW_2") throw new LibraryError(400, "Choose an existing category and subject.");
      throw error;
    } finally {
      await this.storage.discardTemporary(file);
    }
  }

  async updateResource(idValue, body, staff) {
    const id = positiveId(idValue, "Choose a valid resource.");
    const fields = resourceFields(body);
    try {
      return await this.repository.updateResource(id, fields, staff);
    } catch (error) {
      if (error.code === "ER_NO_REFERENCED_ROW_2") throw new LibraryError(400, "Choose an existing category and subject.");
      throw error;
    }
  }

  async setStatus(idValue, status, staff) {
    const id = positiveId(idValue, "Choose a valid resource.");
    if (!["published", "pending_review", "archived"].includes(status)) {
      throw new LibraryError(400, "Choose a valid resource status.");
    }
    return this.repository.setResourceStatus(id, status, staff);
  }

  async getPublishedResource(idValue) {
    const resource = await this.repository.getResource(positiveId(idValue, "Choose a valid resource."), "published");
    if (!resource) throw new LibraryError(404, "Resource not found.");
    return resource;
  }

  async getStaffResource(idValue) {
    const resource = await this.repository.getResource(positiveId(idValue, "Choose a valid resource."));
    if (!resource || resource.status === "archived") throw new LibraryError(404, "Resource not found.");
    return resource;
  }

  async recordActivity(idValue, studentId, activity) {
    const id = positiveId(idValue, "Choose a valid resource.");
    await this.repository.recordActivity(id, studentId, activity);
    return this.getPublishedResource(id);
  }

  async setFavorite(idValue, studentId, favorite) {
    const id = positiveId(idValue, "Choose a valid resource.");
    if (typeof favorite !== "boolean") throw new LibraryError(400, "Choose whether to save this resource.");
    await this.getPublishedResource(id);
    return this.repository.setFavorite(id, studentId, favorite);
  }

  async updateProgress(idValue, studentId, progress) {
    const id = positiveId(idValue, "Choose a valid resource.");
    const value = Number(progress);
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      throw new LibraryError(400, "Reading progress must be between 0 and 100.");
    }
    await this.getPublishedResource(id);
    return this.repository.updateProgress(id, studentId, value);
  }

  async listCategories() {
    return this.repository.listCategories();
  }

  async createCategory(body, staff) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = optionalText(body.description, 255, "category description");
    const slug = typeof body.slug === "string" && body.slug.trim()
      ? body.slug.trim().toLowerCase()
      : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (name.length < 2 || name.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 90) {
      throw new LibraryError(400, "Enter a category name and a valid URL-safe category slug.");
    }
    try {
      return await this.repository.createCategory({ name, slug, description }, staff);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") throw new LibraryError(409, "That category name or slug already exists.");
      throw error;
    }
  }

  async deleteCategory(idValue, staff) {
    try {
      return await this.repository.deleteCategory(positiveId(idValue, "Choose a valid category."), staff);
    } catch (error) {
      if (error.code === "ER_ROW_IS_REFERENCED_2") throw new LibraryError(409, "Remove or reassign resources in this category first.");
      throw error;
    }
  }

  async listSubjects() {
    return this.repository.listSubjects();
  }

  async createSubject(body, staff) {
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const description = optionalText(body.description, 255, "subject description");
    if (!/^[A-Z0-9-]{2,24}$/.test(code) || name.length < 2 || name.length > 120) {
      throw new LibraryError(400, "Enter a subject code and name.");
    }
    try {
      return await this.repository.createSubject({ code, name, description }, staff);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") throw new LibraryError(409, "That subject code or name already exists.");
      throw error;
    }
  }

  async deleteSubject(idValue, staff) {
    return this.repository.deleteSubject(positiveId(idValue, "Choose a valid subject."), staff);
  }

  listStudentResources(studentId, mode) {
    if (!["recent", "favorites", "progress"].includes(mode)) throw new LibraryError(400, "Choose a valid personal library view.");
    return this.repository.listStudentResources(studentId, mode);
  }

  listCollections(studentId) {
    return this.repository.listCollections(studentId);
  }

  recommendations(studentId) {
    return this.repository.recommendations(studentId);
  }

  async createCollection(studentId, body) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 2 || name.length > 80) throw new LibraryError(400, "Collection names must be 2-80 characters.");
    try {
      return await this.repository.createCollection(studentId, name);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") throw new LibraryError(409, "You already have a collection with that name.");
      throw error;
    }
  }

  async deleteCollection(collectionId, studentId) {
    return this.repository.deleteCollection(positiveId(collectionId, "Choose a valid collection."), studentId);
  }

  addCollectionResource(collectionId, resourceId, studentId) {
    return this.repository.addCollectionResource(
      positiveId(collectionId, "Choose a valid collection."),
      positiveId(resourceId, "Choose a valid resource."),
      studentId,
    );
  }

  removeCollectionResource(collectionId, resourceId, studentId) {
    return this.repository.removeCollectionResource(
      positiveId(collectionId, "Choose a valid collection."),
      positiveId(resourceId, "Choose a valid resource."),
      studentId,
    );
  }

  getCollection(collectionId, studentId) {
    return this.repository.getCollection(positiveId(collectionId, "Choose a valid collection."), studentId);
  }
}
