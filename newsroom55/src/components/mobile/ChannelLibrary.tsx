"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type { PublicChannel } from "@/lib/video/player";
import styles from "./mobile.module.css";

type Option = {
  id: number; name: string; group: string | null; country: string;
  direct: "ready" | "unverified" | "unsupported";
};
type Result = { countries?: string[]; more: boolean; channels: Option[] };
const names = new Intl.DisplayNames("fr-CA", { type: "region", fallback: "none" });
const countryName = (country: string) => country === "unknown" ? "Pays non indiqué" : names.of(country) ?? country;

export function ChannelLibrary({ saved, configured, pending, error, onAdd, onRemove, onExpire }: {
  saved: PublicChannel[]; configured: PublicChannel[]; pending: number | null; error: string;
  onAdd: (id: number) => void; onRemove: (id: number) => void; onExpire: () => void;
}) {
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [onlySaved, setOnlySaved] = useState(false);
  const [directory, setDirectory] = useState<string[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const loading = !result && !failed;
  const hasDirectory = useRef(false);
  useEffect(() => {
    if (onlySaved) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ catalog: "1", q: query, country, page: String(page), ...(!hasDirectory.current ? { countries: "1" } : {}) });
        const response = await fetch(`/api/mobile?${params}`, { cache: "no-store", signal: controller.signal });
        if (response.status === 401) onExpire();
        if (!response.ok) throw Error();
        const data: Result = await response.json();
        if (controller.signal.aborted) return;
        if (data.countries) { hasDirectory.current = true; setDirectory(data.countries); }
        setResult(data);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    }, query ? 200 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, country, page, retry, onlySaved, onExpire]);

  function reset() { setResult(null); setFailed(false); }
  const selected = new Set(saved.map(c => c.id));
  const configuredMatches = country ? [] : configured.filter(c =>
    c.name.toLocaleLowerCase("fr-CA").includes(query.trim().toLocaleLowerCase("fr-CA"))
    && !result?.channels.some(item => item.id === c.id));
  const grouped = !country && !query.trim();
  const countries = [...(directory ?? [])].sort((a, b) => {
    if (a === b) return 0;
    if (a === "CA" || b === "unknown") return -1;
    if (b === "CA" || a === "unknown") return 1;
    return countryName(a).localeCompare(countryName(b), "fr-CA");
  });
  return <section className={styles.channels} aria-labelledby="mobile-channel-title">
    <div className={styles.sectionIntro}><h2 id="mobile-channel-title">Chaînes</h2><span className={styles.kicker}>{saved.length} dans Direct</span></div>
    <div className={styles.libraryTabs} role="group" aria-label="Liste de chaînes">
      <button type="button" aria-pressed={!onlySaved} onClick={() => { if (onlySaved) reset(); setOnlySaved(false); }}>Catalogue</button>
      <button type="button" aria-pressed={onlySaved} onClick={() => setOnlySaved(true)}>Ma sélection</button>
    </div>
    {!onlySaved && <div className={styles.libraryFilters}>
      <label className={styles.field}>Recherche
        <input type="search" maxLength={80} placeholder="Nom ou groupe" value={query}
          onChange={e => { reset(); setQuery(e.target.value); setPage(0); }} />
      </label>
      <label className={styles.field}>Pays
        <select aria-label="Pays" value={country} onChange={e => { reset(); setCountry(e.target.value); setPage(0); }}>
          <option value="">Tous les pays</option>
          {countries.map(c => <option key={c} value={c}>{countryName(c)}</option>)}
        </select>
      </label>
    </div>}
    {error && <p role="alert" className={styles.message}>{error}</p>}
    {pending !== null && <p role="status" className={styles.note}>Vérification du flux…</p>}
    {onlySaved ? <>
      <p className={styles.note}>Ces chaînes apparaissent dans Direct sur cet appareil.</p>
      {!saved.length && <p role="status">Ta sélection est vide.</p>}
      <ul className={styles.channelList}>{saved.map(item => <li key={item.id}>
        <strong>{item.name}</strong>
        <button type="button" disabled={pending !== null} onClick={() => onRemove(item.id)} aria-label={`Retirer ${item.name} de Direct`}>Retirer</button>
      </li>)}</ul>
    </> : <>
      {loading && <p role="status">Chargement des chaînes…</p>}
      {failed && <p role="status">Catalogue inaccessible. <button type="button" onClick={() => { reset(); setRetry(n => n + 1); }}>Réessayer</button></p>}
      {result && !result.channels.length && !configuredMatches.length && <p role="status">Aucune chaîne trouvée.</p>}
      {result && configuredMatches.length > 0 && <section aria-label="Sources configurées">
        <h3 className={styles.countryHeading}>Sources configurées</h3>
        <ul className={styles.channelList}>{configuredMatches.map(item => {
          const added = selected.has(item.id);
          return <li key={item.id}><strong>{item.name}</strong>
            <button type="button" disabled={pending !== null}
              aria-label={`${added ? "Retirer" : "Ajouter"} ${item.name} ${added ? "de" : "à"} Direct`}
              onClick={() => added ? onRemove(item.id) : onAdd(item.id)}>{added ? "Retirer" : "Ajouter"}</button>
          </li>;
        })}</ul>
      </section>}
      <ul className={styles.channelList}>{result?.channels.map((item, index) => {
        const added = selected.has(item.id);
        return <Fragment key={item.id}>
          {grouped && (index === 0 || result.channels[index - 1].country !== item.country)
            && <li className={styles.countryLabel}><h3 className={styles.countryHeading}>{countryName(item.country)}</h3></li>}
          <li><div><strong>{item.name}</strong><small>
          {[countryName(item.country), item.group, item.direct === "unsupported" ? "Direct incompatible" : ""].filter(Boolean).join(" · ")}
        </small></div>
          <button type="button" disabled={pending !== null || (!added && item.direct === "unsupported")}
            aria-label={`${added ? "Retirer" : "Ajouter"} ${item.name} ${added ? "de" : "à"} Direct`}
            onClick={() => added ? onRemove(item.id) : onAdd(item.id)}>{added ? "Retirer" : "Ajouter"}</button>
          </li>
        </Fragment>;
      })}</ul>
      {(page > 0 || result?.more) && <div className={styles.libraryPages}>
        <button type="button" disabled={!page || loading} onClick={() => { reset(); setPage(n => n - 1); }}>Précédente</button>
        <span>Page {page + 1}</span>
        <button type="button" disabled={!result?.more} onClick={() => { reset(); setPage(n => n + 1); }}>Suivante</button>
      </div>}
    </>}
  </section>;
}
