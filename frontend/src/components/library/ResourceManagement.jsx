import { useCallback, useEffect, useState } from "react";

const EMPTY_RESOURCE = { title: "", description: "", categoryId: "", subjectId: "", author: "", tags: "", file: null };

async function request(path, method = "GET", body) {
  const isForm = body instanceof FormData;
  const response = await fetch(`/api/library/staff${path}`, {
    method,
    headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    window.location.href = "/library-access.html";
    throw new Error("Your library session has ended.");
  }
  if (!response.ok) throw new Error(data.error || "The library request failed.");
  return data;
}

function tagString(tags) {
  return Array.isArray(tags) ? tags.join(", ") : "";
}

export default function ResourceManagement({ isAdmin, onError, onNotice }) {
  const [resources, setResources] = useState([]);
  const [categories, setCategories] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [resourceForm, setResourceForm] = useState(EMPTY_RESOURCE);
  const [editingId, setEditingId] = useState(null);
  const [categoryForm, setCategoryForm] = useState({ name: "", description: "" });
  const [subjectForm, setSubjectForm] = useState({ code: "", name: "", description: "" });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [resourceTotal, setResourceTotal] = useState(0);
  const [resourcePage, setResourcePage] = useState(1);
  const [busy, setBusy] = useState("");

  const load = useCallback(async (page = 1, append = false) => {
    const [catalog, categoryList, subjectList] = await Promise.all([
      request(`/resources?page=${page}&pageSize=60&sort=newest&status=all`),
      request("/categories"),
      request("/subjects"),
    ]);
    setResources((current) => append ? [...current, ...catalog.items] : catalog.items);
    setResourceTotal(catalog.total);
    setResourcePage(page);
    setCategories(categoryList);
    setSubjects(subjectList);
  }, []);

  useEffect(() => {
    load().catch((reason) => onError(reason.message)).finally(() => setLoading(false));
  }, [load, onError]);

  const run = async (key, action, message) => {
    setBusy(key);
    onError("");
    onNotice("");
    try {
      await action();
      onNotice(message);
      await load();
    } catch (reason) {
      onError(reason.message);
    } finally {
      setBusy("");
    }
  };
  const loadMore = async () => {
    setLoadingMore(true);
    try {
      await load(resourcePage + 1, true);
    } catch (reason) {
      onError(reason.message);
    } finally {
      setLoadingMore(false);
    }
  };

  const submitResource = async (event) => {
    event.preventDefault();
    const tags = resourceForm.tags.split(",").map((tag) => tag.trim()).filter(Boolean);
    await run("resource", async () => {
      if (editingId) {
        await request(`/resources/${editingId}`, "PATCH", {
          title: resourceForm.title,
          description: resourceForm.description,
          categoryId: resourceForm.categoryId,
          subjectId: resourceForm.subjectId || null,
          author: resourceForm.author,
          tags,
        });
        setEditingId(null);
        setResourceForm(EMPTY_RESOURCE);
        return;
      }
      const body = new FormData();
      body.append("title", resourceForm.title);
      body.append("description", resourceForm.description);
      body.append("categoryId", resourceForm.categoryId);
      body.append("subjectId", resourceForm.subjectId);
      body.append("author", resourceForm.author);
      body.append("tags", JSON.stringify(tags));
      body.append("file", resourceForm.file);
      await request("/resources", "POST", body);
      setResourceForm(EMPTY_RESOURCE);
    }, editingId ? "Resource details updated." : "Resource submitted for review.");
  };

  const editResource = (resource) => {
    setEditingId(resource.id);
    setResourceForm({
      title: resource.title,
      description: resource.description,
      categoryId: String(resource.categoryId),
      subjectId: resource.subjectId ? String(resource.subjectId) : "",
      author: resource.author || "",
      tags: tagString(resource.tags),
      file: null,
    });
  };

  const createCategory = async (event) => {
    event.preventDefault();
    await run("category", async () => {
      await request("/categories", "POST", categoryForm);
      setCategoryForm({ name: "", description: "" });
    }, "Category created.");
  };
  const createSubject = async (event) => {
    event.preventDefault();
    await run("subject", async () => {
      await request("/subjects", "POST", subjectForm);
      setSubjectForm({ code: "", name: "", description: "" });
    }, "Subject created.");
  };
  const removeTaxonomy = (kind, item) => {
    const label = kind === "categories" ? item.name : `${item.code} · ${item.name}`;
    if (!window.confirm(`Delete ${label}?`)) return;
    run(`${kind}-${item.id}`, () => request(`/${kind}/${item.id}`, "DELETE"), `${label} deleted.`);
  };
  const changeStatus = (resource, status) => run(
    `status-${resource.id}`,
    () => request(`/resources/${resource.id}/status`, "PATCH", { status }),
    status === "published" ? "Resource published." : "Resource returned to review.",
  );
  const archive = (resource) => {
    if (!window.confirm(`Archive "${resource.title}"? It will no longer appear in the student catalogue.`)) return;
    run(`archive-${resource.id}`, () => request(`/resources/${resource.id}`, "DELETE"), "Resource archived.");
  };
  const cancelEdit = () => {
    setEditingId(null);
    setResourceForm(EMPTY_RESOURCE);
  };

  return (
    <div className="library-resource-management">
      <section className="psec" aria-labelledby="library-resource-management-title">
        <div className="sec-head"><div><h2 id="library-resource-management-title">Learning resources</h2><p className="muted">Uploads start in review and remain private until published by an administrator.</p></div></div>
        <form className="panel sform library-form" onSubmit={submitResource}>
          <h3>{editingId ? "Edit resource details" : "Upload a learning resource"}</h3>
          <div className="sgrid">
            <div className="field"><label htmlFor="resource-title">Title</label><input id="resource-title" required minLength="2" maxLength="160" value={resourceForm.title} onChange={(event) => setResourceForm({ ...resourceForm, title: event.target.value })} /></div>
            <div className="field"><label htmlFor="resource-author">Author or uploader (optional)</label><input id="resource-author" maxLength="120" value={resourceForm.author} onChange={(event) => setResourceForm({ ...resourceForm, author: event.target.value })} /></div>
            <div className="field"><label htmlFor="resource-category">Category</label><select id="resource-category" required value={resourceForm.categoryId} onChange={(event) => setResourceForm({ ...resourceForm, categoryId: event.target.value })}><option value="">Choose category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div>
            <div className="field"><label htmlFor="resource-subject">Subject (optional)</label><select id="resource-subject" value={resourceForm.subjectId} onChange={(event) => setResourceForm({ ...resourceForm, subjectId: event.target.value })}><option value="">No subject</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>)}</select></div>
            <div className="field library-resource-wide"><label htmlFor="resource-description">Description</label><textarea id="resource-description" required minLength="10" maxLength="1000" rows="3" value={resourceForm.description} onChange={(event) => setResourceForm({ ...resourceForm, description: event.target.value })} /></div>
            <div className="field"><label htmlFor="resource-tags">Tags (comma separated)</label><input id="resource-tags" maxLength="320" value={resourceForm.tags} onChange={(event) => setResourceForm({ ...resourceForm, tags: event.target.value })} placeholder="algebra, exam review" /></div>
            {!editingId && <div className="field"><label htmlFor="resource-file">File (PDF, text, image, DOCX, PPTX, or XLSX; max 25 MB)</label><input id="resource-file" type="file" required accept=".pdf,.txt,.png,.jpg,.jpeg,.webp,.docx,.pptx,.xlsx" onChange={(event) => setResourceForm({ ...resourceForm, file: event.target.files?.[0] || null })} /></div>}
          </div>
          <div className="library-form-actions">
            <button className="primary sbtn" type="submit" disabled={busy === "resource" || (!editingId && !resourceForm.file)}>{busy === "resource" ? "Saving..." : editingId ? "Save changes" : "Submit for review"}</button>
            {editingId && <button className="ghost mini" type="button" onClick={cancelEdit}>Cancel edit</button>}
          </div>
        </form>

        {loading ? <p role="status">Loading resources...</p> : resources.length === 0
          ? <p className="panel soon">No resources have been uploaded yet.</p>
          : <ul className="library-staff-resources">{resources.map((resource) => (
            <li key={resource.id}>
              <div className="library-staff-resource-info">
                <b>{resource.title}</b><span>{resource.category}{resource.subject ? ` · ${resource.subject}` : ""}{resource.author ? ` · ${resource.author}` : ""}</span>
                <small>{resource.fileName} · {(resource.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB · {new Date(resource.uploadedAt).toLocaleDateString()}</small>
              </div>
              <span className={`library-status status-${resource.status}`}>{resource.status.replaceAll("_", " ")}</span>
              {["application/pdf", "text/plain", "image/png", "image/jpeg", "image/webp"].includes(resource.mimeType)
                && <a className="linkbtn" href={`/api/library/staff/resources/${resource.id}/preview`} target="_blank" rel="noopener noreferrer">Preview</a>}
              <a className="linkbtn" href={`/api/library/staff/resources/${resource.id}/download`}>Download</a>
              <button className="linkbtn" type="button" onClick={() => editResource(resource)}>Edit</button>
              {isAdmin && resource.status === "pending_review" && <button className="primary library-action" type="button" disabled={busy === `status-${resource.id}`} onClick={() => changeStatus(resource, "published")}>Publish</button>}
              {isAdmin && resource.status === "published" && <button className="ghost mini" type="button" disabled={busy === `status-${resource.id}`} onClick={() => changeStatus(resource, "pending_review")}>Return to review</button>}
              {isAdmin && resource.status !== "archived" && <button className="linkbtn" type="button" disabled={busy === `archive-${resource.id}`} onClick={() => archive(resource)}>Archive</button>}
            </li>
          ))}</ul>}
        {resources.length < resourceTotal && <button className="ghost mini library-load-more" type="button" disabled={loadingMore} onClick={loadMore}>{loadingMore ? "Loading..." : "Load more resources"}</button>}
      </section>

      {isAdmin && (
        <section className="psec" aria-labelledby="library-taxonomy-title">
          <div className="sec-head"><div><h2 id="library-taxonomy-title">Categories and subjects</h2><p className="muted">Organize published materials for student browsing.</p></div></div>
          <div className="library-taxonomy-grid">
            <div className="panel library-taxonomy-panel">
              <form className="library-taxonomy-form" onSubmit={createCategory}>
                <h3>Add a category</h3>
                <label htmlFor="library-new-category">Name</label><input id="library-new-category" required minLength="2" maxLength="80" value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} />
                <label htmlFor="library-category-description">Description (optional)</label><input id="library-category-description" maxLength="255" value={categoryForm.description} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value })} />
                <button className="primary" type="submit" disabled={busy === "category"}>Add category</button>
              </form>
              <ul className="library-taxonomy-list">{categories.map((category) => <li key={category.id}><span>{category.name}</span><button className="linkbtn" type="button" disabled={busy === `categories-${category.id}`} onClick={() => removeTaxonomy("categories", category)}>Delete</button></li>)}</ul>
            </div>
            <div className="panel library-taxonomy-panel">
              <form className="library-taxonomy-form" onSubmit={createSubject}>
                <h3>Add a subject</h3>
                <label htmlFor="library-new-subject-code">Subject code</label><input id="library-new-subject-code" required maxLength="24" value={subjectForm.code} onChange={(event) => setSubjectForm({ ...subjectForm, code: event.target.value })} />
                <label htmlFor="library-new-subject-name">Name</label><input id="library-new-subject-name" required minLength="2" maxLength="120" value={subjectForm.name} onChange={(event) => setSubjectForm({ ...subjectForm, name: event.target.value })} />
                <label htmlFor="library-subject-description">Description (optional)</label><input id="library-subject-description" maxLength="255" value={subjectForm.description} onChange={(event) => setSubjectForm({ ...subjectForm, description: event.target.value })} />
                <button className="primary" type="submit" disabled={busy === "subject"}>Add subject</button>
              </form>
              <ul className="library-taxonomy-list">{subjects.map((subject) => <li key={subject.id}><span>{subject.code} · {subject.name}</span><button className="linkbtn" type="button" disabled={busy === `subjects-${subject.id}`} onClick={() => removeTaxonomy("subjects", subject)}>Delete</button></li>)}</ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
