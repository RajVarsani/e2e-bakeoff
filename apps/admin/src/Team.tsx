import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type User } from "./api";
import ConfirmDialog from "./ConfirmDialog";

type Member = { id: number; name: string; email: string; role: string; disabled: boolean; status: "active" | "disabled" };

export default function Team({ user }: { user: User }) {
  const [items, setItems] = useState<Member[] | null>(null);
  const [deleting, setDeleting] = useState<Member | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("editor");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => api<Member[]>("/team").then(setItems).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await api("/team", { method: "POST", body: { name, email, role, password } });
      setError(""); setName(""); setEmail(""); setRole("editor"); setPassword(""); await load();
    } catch (err) { setError((err as Error).message); }
  }
  async function toggle(m: Member) {
    try { await api(`/team/${m.id}`, { method: "PUT", body: { disabled: !m.disabled } }); setError(""); await load(); }
    catch (err) { setError((err as Error).message); }
  }
  async function remove(m: Member) {
    setDeleting(null);
    try { await api(`/team/${m.id}`, { method: "DELETE" }); setError(""); await load(); }
    catch (err) { setError((err as Error).message); }
  }

  return (
    <main>
      <h2>Team</h2>
      <form onSubmit={add} aria-label="Add user">
        <label>Name <input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label>Email <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Role
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="owner">Owner</option>
            <option value="editor">Editor</option>
            <option value="viewer">Viewer</option>
            <option value="portal">Portal</option>
          </select>
        </label>
        <label>Password <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <div className="row"><button type="submit">Add user</button></div>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {items?.map((m) => (
            <tr key={m.id}>
              <td>{m.name}</td>
              <td>{m.email}</td>
              <td>{m.role}</td>
              <td>{m.status}</td>
              <td>
                {m.id !== user.id && (
                  <div className="row">
                    <button className="secondary" onClick={() => toggle(m)}>{m.disabled ? "Enable" : "Disable"}</button>
                    <button className="secondary" onClick={() => setDeleting(m)}>Delete</button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {deleting && <ConfirmDialog title="Delete user?" onConfirm={() => remove(deleting)} onCancel={() => setDeleting(null)} />}
    </main>
  );
}
