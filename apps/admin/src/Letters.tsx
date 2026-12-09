import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api, type User } from "./api";
import ConfirmDialog from "./ConfirmDialog";

type Letter = {
  id: number; title: string; body: string; kind: "letter" | "report"; recipientId: number; recipientName: string;
  published: boolean; status: string; renderError?: string | null;
};
type Recipient = { id: number; name: string; email: string };
type Template = { id: number; name: string; body: string };

const forceQ = () => (new URLSearchParams(location.search).get("forceFail") === "1" ? "?forceFail=1" : "");

export default function Letters({ user }: { user: User }) {
  const readOnly = user.role === "viewer";
  const [letters, setLetters] = useState<Letter[] | null>(null);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [editing, setEditing] = useState<Letter | null>(null);
  const [deleting, setDeleting] = useState<Letter | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const qRef = useRef("");
  const [kind, setKind] = useState("letter");
  const [template, setTemplate] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [recipient, setRecipient] = useState("");
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  const load = useCallback(() => {
    const asked = qRef.current;
    return api<Letter[]>(`/letters?q=${encodeURIComponent(asked)}&limit=50`)
      .then((r) => { if (asked === qRef.current) setLetters(r); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    api<Recipient[]>("/users").then(setRecipients).catch((e) => setError(e.message));
    api<Template[]>("/templates").then(setTemplates).catch(() => {});
  }, []);
  useEffect(() => {
    const t = setTimeout(() => { qRef.current = q; load(); }, 300);
    return () => clearTimeout(t);
  }, [q, load]);
  useEffect(() => { const t = setInterval(load, 1000); return () => clearInterval(t); }, [load]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  function resetForm() {
    setEditing(null); setKind("letter"); setTemplate(""); setTitle(""); setBody(""); setRecipient(""); setOpen(false);
  }
  function startNew() {
    resetForm(); setError(""); setOpen(true);
  }
  function startEdit(l: Letter) {
    setEditing(l); setKind(l.kind); setTemplate(""); setTitle(l.title); setBody(l.body); setRecipient(String(l.recipientId)); setError(""); setOpen(true);
  }
  function pickTemplate(id: string) {
    setTemplate(id);
    const t = templates.find((x) => String(x.id) === id);
    if (t) setBody(t.body);
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload = { title, body, kind, recipientId: Number(recipient) };
    try {
      if (editing) await api(`/letters/${editing.id}${forceQ()}`, { method: "PUT", body: payload });
      else await api("/letters", { method: "POST", body: payload });
      setError("");
      resetForm();
      await load();
    } catch (err) { setError((err as Error).message); }
  }
  async function publish(l: Letter) {
    try { await api(`/letters/${l.id}/publish${forceQ()}`, { method: "POST" }); setError(""); await load(); } catch (err) { setError((err as Error).message); }
  }
  async function remove(l: Letter) {
    setDeleting(null);
    try {
      await api(`/letters/${l.id}`, { method: "DELETE" });
      if (editing?.id === l.id) resetForm();
      setError("");
      await load();
    } catch (err) { setError((err as Error).message); }
  }

  const heading = editing ? "Edit letter" : "New letter";
  return (
    <main>
      <div className="page-head">
        <h2>Letters</h2>
        {!readOnly && <button type="button" onClick={startNew}>New letter</button>}
      </div>
      {readOnly && <p>You have read-only access.</p>}
      {!open && error && <p className="error" role="alert">{error}</p>}
      {!readOnly && (
        <dialog ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={headingId} className="form-dialog"
          onCancel={(e) => { e.preventDefault(); resetForm(); }}>
          <h2 id={headingId}>{heading}</h2>
          <form onSubmit={save} aria-label={heading}>
            <label>Type
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="letter">Letter</option>
                <option value="report">Annual report</option>
              </select>
            </label>
            <label>Start from template
              <select value={template} onChange={(e) => pickTemplate(e.target.value)}>
                <option value="">None</option>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label>Title <input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
            <label>Body <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} required /></label>
            <label>Recipient
              <select value={recipient} onChange={(e) => setRecipient(e.target.value)} required>
                <option value="" disabled>Select a recipient</option>
                {recipients.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.email})</option>)}
              </select>
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="row">
              <button type="submit">{editing ? "Save changes" : "Save draft"}</button>
              <button type="button" className="secondary" onClick={resetForm}>Cancel</button>
            </div>
          </form>
        </dialog>
      )}

      <label className="search">Search letters <input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <table>
        <thead><tr><th>Title</th><th>Type</th><th>Recipient</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {letters?.map((l) => (
            <tr key={l.id}>
              <td>{l.title}</td>
              <td>{l.kind === "report" ? "Annual report" : "Letter"}</td>
              <td>{l.recipientName}</td>
              <td>
                <span className={`status status-${l.status}`}>{l.status}</span>
                {l.status === "failed" && l.renderError && <div className="error">{l.renderError}</div>}
              </td>
              <td>
                {!readOnly && (
                  <div className="row">
                    {l.status === "failed" ? <button onClick={() => publish(l)}>Retry</button>
                      : !l.published && <button onClick={() => publish(l)}>{l.kind === "report" ? "Generate" : "Send to client"}</button>}
                    <button className="secondary" onClick={() => startEdit(l)}>Edit</button>
                    <button className="secondary" onClick={() => setDeleting(l)}>Delete</button>
                  </div>
                )}
              </td>
            </tr>
          ))}
          {letters?.length === 0 && <tr><td colSpan={5}>No letters match.</td></tr>}
        </tbody>
      </table>
      {deleting && <ConfirmDialog title="Delete letter?" onConfirm={() => remove(deleting)} onCancel={() => setDeleting(null)} />}
    </main>
  );
}
