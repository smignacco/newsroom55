import { useCallback, useEffect, useState, type ComponentProps, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { RemoteControl } from "../src/components/remote/RemoteControl";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/sora/600.css";
import "../src/styles/broadcast.css";
import "./panel.css";

type Bootstrap = Pick<ComponentProps<typeof RemoteControl>, "csrf" | "initialState" | "channels" | "initialHealth" | "stories">;
const apiBase = new URL(document.baseURI).pathname.replace(/\/$/, "");

function App() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [mode, setMode] = useState<"loading" | "login" | "error" | "ready">("loading");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const unauthorized = useCallback(() => { setData(null); setMode("login"); setMessage("Votre session Newsroom a expiré."); }, []);
  const load = useCallback(async () => {
    setMode("loading");
    try {
      const res = await fetch(apiBase + "/api/remote/bootstrap", { cache: "no-store" });
      if (res.status === 401) { setMode("login"); return; }
      if (!res.ok) throw new Error("bootstrap");
      setData(await res.json() as Bootstrap);
      setMode("ready");
    } catch { setMode("error"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const res = await fetch(apiBase + "/api/auth/login", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        setMessage(res.status === 429 ? "Trop de tentatives. Réessayez plus tard." : "Identifiants Newsroom invalides.");
        return;
      }
      setPassword("");
      await load();
    } catch { setMessage("Impossible de joindre Newsroom55."); }
    finally { setBusy(false); }
  }

  if (mode === "ready" && data) return <RemoteControl {...data} apiBase={apiBase} embedded onUnauthorized={unauthorized} />;

  return <main className="ingress-welcome">
    <section className="ingress-login">
      <div className="ingress-mark" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="26" height="18" rx="3"/><path d="M11 27h10M16 23v4M9 14h4m-2-2v4m8-2h4"/></svg></div>
      <span className="remote-eyebrow">NEWSROOM55 · HOME ASSISTANT</span>
      <h1>Télécommande</h1>
      {mode === "loading" ? <p role="status">Connexion au tableau…</p> : mode === "error" ? <>
        <p role="alert">Newsroom55 ne répond pas. Vérifiez que l’application est démarrée.</p>
        <button type="button" onClick={() => void load()}>Réessayer</button>
      </> : <form onSubmit={login}>
        <p>Connectez-vous avec votre compte administrateur Newsroom55.</p>
        <label>Nom d’utilisateur<input required autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} /></label>
        <label>Mot de passe<input required type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
        {message && <p className="ingress-login-error" role="alert">{message}</p>}
        <button type="submit" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
      </form>}
    </section>
  </main>;
}

createRoot(document.getElementById("root")!).render(<App />);
