import { useCallback, useEffect, useMemo, useState } from "react";

const STUDENT_FOLDERS = [
  ["inbox", "Inbox"],
  ["sent", "Sent"],
  ["drafts", "Drafts"],
  ["trash", "Trash"],
];
const STAFF_FOLDERS = [
  ["inbox", "Inbox"],
  ["sent", "Sent"],
  ["trash", "Trash"],
];
const ROLE_LABEL = { registrar: "Registrar", dean: "Dean", teacher: "Teacher", uitc: "UITC" };

async function request(base, path, method = "GET", body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    window.location.href = base.startsWith("/api/student") ? "/student-access.html" : "/staff-access.html";
    throw new Error("Your session has ended. Sign in again.");
  }
  if (!response.ok) throw new Error(data.error || "Unable to complete that action.");
  return data;
}

function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function Messages({ studentMode = false }) {
  const base = studentMode ? "/api/student/messages" : "/api/staff/messages";
  const folders = studentMode ? STUDENT_FOLDERS : STAFF_FOLDERS;
  const [folder, setFolder] = useState("inbox");
  const [view, setView] = useState("list");
  const [items, setItems] = useState([]);
  const [recipients, setRecipients] = useState([]);
  const [thread, setThread] = useState(null);
  const [draftId, setDraftId] = useState(null);
  const [draft, setDraft] = useState({ recipient_staff_id: "", subject: "", body: "" });
  const [reply, setReply] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadFolder = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems(await request(base, `/?folder=${encodeURIComponent(folder)}`));
    } catch (reason) {
      setError(reason.message || "Unable to load messages.");
    } finally {
      setLoading(false);
    }
  }, [base, folder]);

  useEffect(() => {
    if (view === "list") loadFolder();
  }, [loadFolder, view]);

  useEffect(() => {
    if (!studentMode) return;
    request(base, "/recipients").then(setRecipients).catch((reason) => setError(reason.message || "Unable to load recipients."));
  }, [base, studentMode]);

  const openThread = useCallback(async (id) => {
    setError("");
    try {
      setThread(await request(base, `/${id}`));
      setView("thread");
      loadFolder();
    } catch (reason) {
      setError(reason.message || "Unable to open this conversation.");
    }
  }, [base, loadFolder]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => `${item.subject || ""} ${item.counterpart_name || item.recipient_name || ""} ${item.preview || item.body || ""}`.toLowerCase().includes(query));
  }, [items, search]);

  const chooseFolder = (next) => {
    setFolder(next);
    setView("list");
    setThread(null);
    setNotice("");
    setError("");
  };

  const compose = (existing) => {
    setDraftId(existing?.id ?? null);
    setDraft({
      recipient_staff_id: existing?.recipient_staff_id ? String(existing.recipient_staff_id) : "",
      subject: existing?.subject || "",
      body: existing?.body || "",
    });
    setThread(null);
    setView("compose");
    setError("");
    setNotice("");
  };

  const saveDraft = async () => {
    setBusy(true);
    setError("");
    try {
      const saved = await request(base, "/drafts", "POST", { ...draft, id: draftId });
      setDraftId(saved.id);
      setNotice("Draft saved.");
      setFolder("drafts");
      setView("list");
    } catch (reason) {
      setError(reason.message || "Unable to save draft.");
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (draftId) {
        await request(base, "/drafts", "POST", { ...draft, id: draftId });
        await request(base, `/drafts/${draftId}/send`, "POST", {});
      } else {
        await request(base, "/", "POST", draft);
      }
      setNotice("Message sent.");
      setDraftId(null);
      setDraft({ recipient_staff_id: "", subject: "", body: "" });
      setFolder("sent");
      setView("list");
    } catch (reason) {
      setError(reason.message || "Unable to send message.");
    } finally {
      setBusy(false);
    }
  };

  const submitReply = async (event) => {
    event.preventDefault();
    if (!thread) return;
    setBusy(true);
    setError("");
    try {
      await request(base, `/${thread.id}/reply`, "POST", { body: reply });
      setReply("");
      setThread(await request(base, `/${thread.id}`));
      await loadFolder();
    } catch (reason) {
      setError(reason.message || "Unable to send reply.");
    } finally {
      setBusy(false);
    }
  };

  const updateThread = async (action, method, body) => {
    if (!thread) return;
    setBusy(true);
    setError("");
    try {
      await request(base, `/${thread.id}${action}`, method, body);
      setThread(null);
      setView("list");
      setNotice(action === "/trash" ? "Conversation moved to Trash." : action === "/restore" ? "Conversation restored." : "Conversation permanently deleted.");
      await loadFolder();
    } catch (reason) {
      setError(reason.message || "Unable to update this conversation.");
    } finally {
      setBusy(false);
    }
  };

  const deleteDraft = async (id) => {
    setBusy(true);
    setError("");
    try {
      await request(base, `/drafts/${id}`, "DELETE");
      setNotice("Draft deleted.");
      await loadFolder();
    } catch (reason) {
      setError(reason.message || "Unable to delete draft.");
    } finally {
      setBusy(false);
    }
  };

  const newMessage = studentMode && view === "compose";
  const heading = view === "thread" ? thread?.subject : view === "compose" ? (draftId ? "Edit draft" : "New message") : folders.find(([key]) => key === folder)?.[1];

  return (
    <section className="messages-page" aria-labelledby="messages-title">
      <div className="messages-intro">
        <div><p className="messages-kicker">UNIVERSITY MESSAGES</p><h2 id="messages-title">Your conversations, in one place.</h2></div>
        <p>Send a message, follow replies, and keep important conversations organized.</p>
      </div>
      <div className="message-center">
        <aside className="message-sidebar" aria-label="Message actions and folders">
          {studentMode && <button className={`message-compose-button${newMessage ? " active" : ""}`} type="button" onClick={() => compose()}>＋ <span>Compose</span></button>}
          <nav className="message-folders" aria-label="Message folders">
            {folders.map(([key, label]) => (
              <button key={key} type="button" className={view === "list" && folder === key ? "active" : ""} aria-current={view === "list" && folder === key ? "page" : undefined} onClick={() => chooseFolder(key)}>
                <span>{label}</span>{view === "list" && folder === key && <span className="message-count">{items.length}</span>}
              </button>
            ))}
          </nav>
          <div className="message-sidebar-note"><span className="message-live-dot" />Private university messaging</div>
        </aside>

        <div className="message-main">
          <div className="message-toolbar">
            <div className="message-toolbar-title">
              {view !== "list" && <button className="message-back" type="button" onClick={() => { setView("list"); setError(""); }}>← <span>Back</span></button>}
              <div><p className="messages-kicker">MESSAGES / {folder.toUpperCase()}</p><h3>{heading}</h3></div>
            </div>
            {view === "list" && <label className="message-search"><span className="sr-only">Search messages</span><span aria-hidden="true">⌕</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search conversations" /></label>}
          </div>
          {error && <div className="message-alert" role="alert">{error}</div>}
          {notice && <p className="message-notice" role="status">{notice}</p>}

          {view === "list" && (
            <div className="message-list" aria-live="polite">
              {loading ? <p className="message-state" role="status">Loading messages…</p> : error ? (
                <div className="message-state"><p>Messages could not be loaded.</p><button className="btn" type="button" onClick={loadFolder}>Try again</button></div>
              ) : filteredItems.length === 0 ? (
                <div className="message-empty"><span aria-hidden="true">✉</span><h4>{search ? "No matching conversations" : `Nothing in ${heading}`}</h4><p>{search ? "Try a different search." : folder === "inbox" ? "Messages from your university community will appear here." : folder === "drafts" ? "Saved messages will be available here." : folder === "trash" ? "Deleted conversations will appear here." : "Messages you have sent will appear here."}</p></div>
              ) : (
                <ul>
                  {filteredItems.map((item) => (
                    <li key={item.id}>
                      {folder === "drafts" ? (
                        <article className="message-row message-draft">
                          <button className="message-row-open" type="button" onClick={() => compose(item)}>
                            <span className="message-avatar" aria-hidden="true">{(item.recipient_name || "D").slice(0, 1).toUpperCase()}</span>
                            <span className="message-row-content"><span className="message-row-top"><b>{item.recipient_name || "No recipient selected"}</b><time>{dateLabel(item.updated_at)}</time></span><strong>{item.subject || "Untitled draft"}</strong><span className="message-preview">{item.body || "No message content"}</span></span>
                          </button>
                          <button className="message-row-action" type="button" onClick={() => deleteDraft(item.id)} disabled={busy}>Delete</button>
                        </article>
                      ) : (
                        <button className={`message-row${Number(item.unread_count) ? " unread" : ""}`} type="button" onClick={() => openThread(item.id)}>
                          <span className="message-avatar" aria-hidden="true">{(item.counterpart_name || "?").slice(0, 1).toUpperCase()}</span>
                          <span className="message-row-content"><span className="message-row-top"><b>{item.counterpart_name}</b><time>{dateLabel(item.updated_at)}</time></span><span className="message-row-subject">{item.subject}</span><span className="message-preview">{item.last_sender_type === (studentMode ? "student" : "staff") ? "You: " : ""}{item.preview}</span></span>
                          <span className="message-row-meta">{Number(item.unread_count) > 0 && <span className="message-unread">{item.unread_count} new</span>}<span className="message-role">{ROLE_LABEL[item.counterpart_type] || "Student"}{item.college_code ? ` · ${item.college_code}` : ""}</span></span>
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {view === "compose" && studentMode && (
            <form className="message-form" onSubmit={sendMessage}>
              <div className="message-form-field"><label htmlFor="message-recipient">To</label>
                <select id="message-recipient" required value={draft.recipient_staff_id} onChange={(event) => setDraft({ ...draft, recipient_staff_id: event.target.value })}>
                  <option value="">Choose a university staff member</option>
                  {recipients.map((recipient) => <option key={recipient.id} value={recipient.id}>{recipient.name} — {ROLE_LABEL[recipient.role] || recipient.role}{recipient.college_code ? ` · ${recipient.college_code}` : ""}</option>)}
                </select>
              </div>
              <div className="message-form-field"><label htmlFor="message-subject">Subject</label><input id="message-subject" maxLength={160} required value={draft.subject} onChange={(event) => setDraft({ ...draft, subject: event.target.value })} placeholder="What would you like to discuss?" /></div>
              <div className="message-form-field"><label htmlFor="message-body">Message</label><textarea id="message-body" maxLength={5000} required rows={10} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} placeholder="Write your message here…" /></div>
              <div className="message-form-footer"><span>{draft.body.length} / 5,000 characters</span><div><button className="btn" type="button" onClick={saveDraft} disabled={busy}>{busy ? "Saving…" : "Save draft"}</button><button className="btn gold" type="submit" disabled={busy}>{busy ? "Sending…" : "Send message"} <span aria-hidden="true">→</span></button></div></div>
            </form>
          )}

          {view === "thread" && thread && (
            <div className="message-thread">
              <div className="message-thread-head">
                <div><span className="message-avatar" aria-hidden="true">{(thread.counterpart.name || "?").slice(0, 1).toUpperCase()}</span><div><b>{thread.counterpart.name}</b><span>{studentMode ? `${ROLE_LABEL[thread.counterpart.role] || thread.counterpart.role}${thread.counterpart.college_code ? ` · ${thread.counterpart.college_code}` : ""}` : `Student · ${thread.counterpart.student_id}`}</span></div></div>
                <div className="message-thread-actions">
                  {thread.is_trashed ? <button className="btn" type="button" onClick={() => updateThread("/restore", "PATCH")} disabled={busy}>Restore</button> : <button className="btn" type="button" onClick={() => updateThread("/trash", "PATCH")} disabled={busy}>Move to Trash</button>}
                  {thread.is_trashed && <button className="btn message-delete" type="button" onClick={() => updateThread("", "DELETE")} disabled={busy}>Delete permanently</button>}
                </div>
              </div>
              <ol className="message-conversation">
                {thread.messages.map((message) => {
                  const mine = message.sender_type === (studentMode ? "student" : "staff");
                  return <li key={message.id} className={mine ? "mine" : ""}><div className="message-bubble"><div className="message-bubble-meta"><b>{mine ? "You" : message.sender_name}</b><time>{dateLabel(message.sent_at)}</time></div><p>{message.body}</p></div></li>;
                })}
              </ol>
              {!thread.is_trashed && <form className="message-reply" onSubmit={submitReply}><label htmlFor="message-reply">Reply to {thread.counterpart.name}</label><textarea id="message-reply" rows={4} maxLength={5000} required value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a reply…" /><div><span>{reply.length} / 5,000</span><button className="btn gold" type="submit" disabled={busy}>{busy ? "Sending…" : "Send reply"} <span aria-hidden="true">→</span></button></div></form>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
