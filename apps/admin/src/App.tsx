import { useCallback, useEffect, useState } from "react";
import Login from "./Login";
import Letters from "./Letters";
import Templates from "./Templates";
import Team from "./Team";
import Settings from "./Settings";
import { useSession } from "./useSession";

export default function App() {
  const { user, setUser, loading, logout } = useSession();
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    addEventListener("popstate", on);
    return () => removeEventListener("popstate", on);
  }, []);
  const go = useCallback((to: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    history.pushState(null, "", to);
    setPath(to);
  }, []);

  if (loading) return <main><p>Loading...</p></main>;
  if (!user) return <Login app="admin" onLogin={setUser} />;

  const links = [["Letters", "/"], ["Templates", "/templates"], ...(user.role === "owner" ? [["Team", "/team"]] : []), ["Settings", "/settings"]];
  const page = path.replace(/\/+$/, "") || "/";
  return (
    <>
      <header>
        <h1>Letters Admin</h1>
        <span>{user.name} <button className="secondary" onClick={logout}>Sign out</button></span>
      </header>
      <nav>
        {links.map(([label, to]) => <a key={to} href={to} onClick={go(to)} aria-current={page === to ? "page" : undefined}>{label}</a>)}
      </nav>
      {page === "/templates" ? <Templates user={user} />
        : page === "/team" && user.role === "owner" ? <Team user={user} />
        : page === "/settings" ? <Settings user={user} setUser={setUser} />
        : page === "/" ? <Letters user={user} />
        : <main><p>Page not found.</p></main>}
    </>
  );
}
