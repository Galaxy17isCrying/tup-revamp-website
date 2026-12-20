const PREVIEW_TYPES = new Set(["application/pdf", "text/plain", "image/png", "image/jpeg", "image/webp"]);
const FILE_LABELS = {
  "application/pdf": "PDF",
  "text/plain": "Text",
  "image/png": "PNG image",
  "image/jpeg": "JPEG image",
  "image/webp": "WebP image",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "Presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Spreadsheet",
};

export function supportsPreview(resource) {
  return PREVIEW_TYPES.has(resource.mimeType);
}

export function ResourceCard({
  resource,
  signedIn,
  favorite,
  progress,
  collections,
  selectedCollection,
  onCollectionChange,
  onFavorite,
  onDownload,
  onAddToCollection,
  onPreview,
  onTagClick,
}) {
  const fileLabel = FILE_LABELS[resource.mimeType] || "Learning resource";
  const uploadDate = resource.uploadedAt ? String(resource.uploadedAt).slice(0, 10) : "";
  const fileSize = resource.fileSizeBytes < 1024 * 1024
    ? `${Math.max(1, Math.round(resource.fileSizeBytes / 1024))} KB`
    : `${(resource.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB`;

  return (
    <article className="library-resource-card">
      <div className={`library-file-icon file-${fileLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} aria-hidden="true">
        <span>{fileLabel.split(" ")[0]}</span>
      </div>
      <div className="library-resource-body">
        <div className="library-resource-meta">
          <span>{resource.category}</span>
          {resource.subject && <span>{resource.subject}</span>}
        </div>
        <h3>{resource.title}</h3>
        <p className="library-resource-description">{resource.description}</p>
        <p className="library-resource-details">
          {resource.author && <>By {resource.author} · </>}
          {fileLabel} · {fileSize}
          {uploadDate && <> · Added {uploadDate}</>}
        </p>
        {resource.tags?.length > 0 && (
          <ul className="library-tags" aria-label="Resource tags">
            {resource.tags.slice(0, 4).map((tag) => <li key={tag}><button type="button" onClick={() => onTagClick(tag)}>{tag}</button></li>)}
          </ul>
        )}
        {progress > 0 && <p className="library-progress-label">Reading progress: {progress}%</p>}
        <div className="library-resource-actions">
          {supportsPreview(resource) && <button className="ghost mini" type="button" onClick={() => onPreview(resource)}>Preview</button>}
          {signedIn && (
            <button className="linkbtn" type="button" aria-pressed={favorite} onClick={() => onFavorite(resource)}>
              {favorite ? "Saved" : "Save"}
            </button>
          )}
          {!signedIn && <a className="linkbtn" href="/student-access.html?next=/library.html">Sign in to save</a>}
          <button className="ghost mini" type="button" onClick={() => onDownload(resource)}>Download</button>
        </div>
        {signedIn && collections.length > 0 && (
          <div className="library-collection-action">
            <label>
              <span className="sr-only">Choose a collection for {resource.title}</span>
              <select value={selectedCollection} onChange={(event) => onCollectionChange(event.target.value)}>
                {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
              </select>
            </label>
            <button className="linkbtn" type="button" onClick={() => onAddToCollection(resource)}>Add to collection</button>
          </div>
        )}
      </div>
    </article>
  );
}
