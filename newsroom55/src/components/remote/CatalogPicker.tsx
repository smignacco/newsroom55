"use client";

import { useEffect, useRef, useState } from "react";

export type CatalogChoice = {
  id: number;
  name: string;
  group: string | null;
  playlist: string | null;
  direct: "ready" | "unverified" | "unsupported";
};

export function CatalogPicker({ slot, disabled, onSelect, onClose, error, apiBase = "", hideClose = false }: {
  slot: number;
  hideClose?: boolean;
  apiBase?: string;
  disabled: boolean;
  error: string;
  onSelect: (choice: CatalogChoice) => void;
  onClose: () => void;
}) {
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    searchInput.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const [result, setResult] = useState<{ query: string; channels: CatalogChoice[]; more: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const reply = await fetch(`${apiBase}/api/admin/remote-catalog?q=` + encodeURIComponent(query), {
            cache: "no-store", signal: request.signal,
          });
          if (!reply.ok) throw new Error("Catalog unavailable");
          const data = await reply.json();
          if (!request.signal.aborted) {
            setFailed(null);
            setResult({ ...data, query });
          }
        } catch {
          if (!request.signal.aborted) setFailed(query);
        }
      })();
    }, 250);
    return () => { request.abort(); window.clearTimeout(timer); };
  }, [query, apiBase]);
  return (
    <section className="remote-catalog" aria-label={`Catalogue IPTV, source ${slot + 1}`}>
      <label>
        Chercher une chaîne IPTV
        <input ref={searchInput} type="search" maxLength={80} value={query}
          onChange={event => { setResult(null); setFailed(null); setQuery(event.target.value); }}
          placeholder="Nom, groupe ou pays" />
      </label>
      {!hideClose && <button type="button" onClick={onClose}>Fermer</button>}
      {error && <p className="remote-catalog-error" role="alert">{error}</p>}
      {failed === query ? <p role="status">Impossible de charger le catalogue.</p>
        : result?.query !== query ? <p role="status">Recherche…</p>
        : <>
          {!result.channels.length && <p role="status">Aucune chaîne trouvée.</p>}
          {result.more && <p>Affinez la recherche pour voir les autres résultats.</p>}
          <ul>{result.channels.map(choice => <li key={choice.id}>
            <button type="button" disabled={disabled || choice.direct === "unsupported"} onClick={() => onSelect(choice)}>
              <strong>{choice.name}</strong>
              <small>{[choice.playlist, choice.group, choice.direct === "ready" ? "Direct validé" :
                choice.direct === "unverified" ? "Vérifié à la sélection" : "Pas de direct compatible"].filter(Boolean).join(" · ")}</small>
            </button>
          </li>)}</ul>
        </>}
    </section>
  );
}
