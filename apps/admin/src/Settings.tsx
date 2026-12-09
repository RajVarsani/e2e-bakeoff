import { useEffect, useState, type FormEvent } from "react";
import { api, type User } from "./api";

export default function Settings({ user, setUser }: { user: User; setUser: (u: User) => void }) {
  const readOnly = user.role === "viewer";
  const [displayName, setDisplayName] = useState("");
  const [signature, setSignature] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ displayName: string; signature: string }>("/me/settings")
      .then((s) => { setDisplayName(s.displayName); setSignature(s.signature); setLoaded(true); })
      .catch((e) => setError(e.message));
  }, []);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaved(false);
    try {
      const s = await api<{ displayName: string; signature: string }>("/me/settings", { method: "PUT", body: { displayName, signature } });
      setUser({ ...user, name: s.displayName });
      setError(""); setSaved(true);
    } catch (err) { setError((err as Error).message); }
  }

  return (
    <main>
      <h2>Settings</h2>
      <form onSubmit={save} aria-label="Settings">
        <label>Display name <input value={displayName} onChange={(e) => { setDisplayName(e.target.value); setSaved(false); }} disabled={readOnly || !loaded} required /></label>
        <label>Signature <textarea rows={3} value={signature} onChange={(e) => { setSignature(e.target.value); setSaved(false); }} disabled={readOnly || !loaded} /></label>
        {!readOnly && <div className="row"><button type="submit">Save settings</button></div>}
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {saved && <p className="ok" role="status">Settings saved</p>}
    </main>
  );
}
