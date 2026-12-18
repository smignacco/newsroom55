"use client";

import { LiveGridMark, LiveGridWordmark } from "@/components/brand/LiveGridBrand";
import { FormEvent, useState } from "react";

export default function AdminLoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        setError("Nom d’utilisateur ou mot de passe invalide");
        setPending(false);
        return;
      }
      const requested = new URLSearchParams(window.location.search).get("next");
      window.location.assign(requested === "/remote" || requested === "/mobile" || requested === "/mobile?prototype=bulletin" ? requested : "/admin");
    } catch {
      setError("Connexion impossible");
      setPending(false);
    }
  }

  return (
    <div className="nr-login">
      <form className="nr-login-card brand-login" onSubmit={onSubmit}>
        <div className="nr-kicker">Accès privé</div>
        <h1 className="lg-login-lockup"><LiveGridMark className="lg-remote-mark" /><LiveGridWordmark /></h1>
        <p className="nr-wait-sub">Administration et télécommande</p>
        <label className="nr-field">
          Nom d’utilisateur
          <input autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="nr-field">
          Mot de passe
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error ? <p className="nr-error" role="alert">{error}</p> : null}
        <button type="submit" className="nr-chip" disabled={pending}>
          {pending ? "Connexion…" : "Se connecter"}
        </button>
      </form>
    </div>
  );
}
