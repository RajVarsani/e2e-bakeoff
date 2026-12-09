import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type User } from "./api";
import ConfirmDialog from "./ConfirmDialog";

type Template = { id: number; name: string; body: string };

export default function Templates({ user }: { user: User }) {
  const readOnly = user.role === "viewer";
  const [items, setItems] = useState<Template[] | null>(null);
  const [editing, setEditing] = useState<Template | null>(null);
  const [deleting, setDeleting] = useState<Template | null>(null);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => api<Template[]>("/templates").then(setItems).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  function reset() { setEditing(null); setName(""); setBody(""); }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      if (editing) await api(`/templates/${editing.id}`, { method: "PUT", body: { name, body } });
      else await api("/templates", { method: "POST", body: { name, body } });
      setError(""); reset(); await load();
    } catch (err) { setError((err as Error).message); }
  }
  async function remove(t: Template) {
    setDeleting(null);
    try {
      await api(`/templates/${t.id}`, { method: "DELETE" });
      if (editing?.id === t.id) reset();
      setError(""); await load();
    } catch (err) { setError((err as Error).message); }
  }

  const heading = editing ? "Edit template" : "New template";
  return (
    <main>
      <h2>Templates</h2>
      {readOnly ? <p>You have read-only access.</p> : (
        <>
          <h3>{heading}</h3>
          <form onSubmit={save} aria-label={heading}>
            <label>Name <input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label>Body <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} required /></label>
            <div className="row">
              <button type="submit">{editing ? "Save changes" : "Save template"}</button>
              {editing && <button type="button" className="secondary" onClick={reset}>Cancel</button>}
            </div>
          </form>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <table>
        <thead><tr><th>Name</th><th>Body</th>{!readOnly && <th>Actions</th>}</tr></thead>
        <tbody>
          {items?.map((t) => (
            <tr key={t.id}>
              <td>{t.name}</td>
              <td>{t.body.split("\n")[0]}</td>
              {!readOnly && (
                <td><div className="row">
                  <button className="secondary" onClick={() => { setEditing(t); setName(t.name); setBody(t.body); }}>Edit</button>
                  <button className="secondary" onClick={() => setDeleting(t)}>Delete</button>
                </div></td>
              )}
            </tr>
          ))}
          {items?.length === 0 && <tr><td colSpan={readOnly ? 2 : 3}>No templates yet.</td></tr>}
        </tbody>
      </table>
      {deleting && <ConfirmDialog title="Delete template?" onConfirm={() => remove(deleting)} onCancel={() => setDeleting(null)} />}
    </main>
  );
}
