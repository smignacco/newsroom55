"use client";

import { useEffect, useId, useRef, useState } from "react";
import { briefSpeech, demoBriefStories, selectBrief, type BriefHours, type BriefMode } from "@/lib/news/briefing";
import styles from "./briefing.module.css";

const KEY = "livegrid-demo-briefing-mode";

export function BriefingPreview({ now, timezone }: { now: number; timezone: string }) {
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<BriefMode>("essential");
  const [hours, setHours] = useState<BriefHours>(24);
  const [playing, setPlaying] = useState<number | null>(null);
  const [error, setError] = useState("");
  const run = useRef(0);
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  const stories = selectBrief(demoBriefStories(now), now, mode, hours);
  const minutes = Math.max(1, Math.round(stories.map(briefSpeech).join(" ").trim().split(/\s+/).length / 135));
  const formatter = new Intl.DateTimeFormat("fr-CA", { timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit" });

  useEffect(() => {
    const id = window.setTimeout(() => {
      try { if (localStorage.getItem(KEY) === "positive") setMode("positive"); } catch {}
    }, 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => () => {
    run.current += 1;
    if (utterance.current) window.speechSynthesis?.cancel();
    utterance.current = null;
  }, []);

  function stop() {
    run.current += 1;
    if (utterance.current) window.speechSynthesis?.cancel();
    utterance.current = null;
    setPlaying(null);
  }

  function play(index: number) {
    stop();
    setError("");
    const engine = window.speechSynthesis;
    if (!engine || !window.SpeechSynthesisUtterance) {
      setError("La lecture audio n’est pas disponible ici. Le texte reste accessible.");
      return;
    }
    // Do not implicitly invoke a network voice, including the browser default.
    const voices = engine.getVoices().filter(v => v.localService);
    const voice = voices.find(v => v.lang.toLowerCase() === "fr-ca")
      ?? voices.find(v => /^fr(?:[-_]|$)/i.test(v.lang));
    if (!voice) {
      setError("Aucune voix française locale disponible. Vérifie les voix de l’appareil ou ouvre le texte.");
      return;
    }
    const localVoice = voice;
    const token = run.current;
    function speak(i: number) {
      if (token !== run.current) return;
      if (!stories[i]) { stop(); return; }
      const next = new SpeechSynthesisUtterance(briefSpeech(stories[i]));
      next.voice = localVoice;
      next.lang = localVoice.lang;
      next.rate = .96;
      next.onend = () => { if (token === run.current) { utterance.current = null; speak(i + 1); } };
      const onFailure = () => {
        if (token === run.current) {
          stop();
          setError("La lecture audio a été interrompue. Tu peux réessayer ou ouvrir le texte.");
        }
      };
      next.onerror = onFailure;
      utterance.current = next;
      setPlaying(i);
      try { engine.speak(next); }
      catch { onFailure(); }
    }
    speak(index);
  }

  return <section className={styles.brief} aria-labelledby="livegrid-brief-title">
    <div className={styles.row}>
      <button type="button" className={styles.play} disabled={!stories.length}
        aria-label={playing === null ? "Écouter le bulletin" : "Arrêter le bulletin"}
        onClick={() => playing === null ? play(0) : stop()}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {playing === null ? <path d="M9 5.5v13l10-6.5Z" /> : <rect x="7" y="7" width="10" height="10" rx="1.4" />}
        </svg>
      </button>
      <button type="button" className={styles.disclosure} aria-expanded={expanded} aria-controls={panelId}
        onClick={() => setExpanded(value => !value)}>
        <span className={styles.copy}>
          <span id="livegrid-brief-title" className={styles.title}>Qu’est-ce que j’ai manqué?</span>
          <span className={styles.subtitle}>
            Démo · {mode === "positive" ? "Bonnes nouvelles" : "L’essentiel"}{stories.length > 0 && <> · ≈ {minutes} min</>}
          </span>
        </span>
        <svg viewBox="0 0 24 24" className={styles.chevron} aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </button>
    </div>
    {playing !== null && <div className={styles.playback}>
      <p role="status">En cours · {playing + 1}/{stories.length} <span>{stories[playing].title}</span></p>
      {playing + 1 < stories.length && <button type="button" className={styles.next} onClick={() => play(playing + 1)}>Suivant</button>}
    </div>}
    {error && <p role="status" className={styles.note}>{error}</p>}
    <div id={panelId} className={styles.panel} hidden={!expanded}>
      <div className={styles.settings}>
        <div role="group" aria-label="Type de bulletin">
          {([["essential", "L’essentiel"], ["positive", "Bonnes nouvelles"]] as const).map(([value, label]) =>
            <button type="button" key={value} aria-pressed={mode === value} onClick={() => {
              if (mode !== value) { stop(); setError(""); setMode(value); }
              try { localStorage.setItem(KEY, value); } catch {}
            }}>{label}</button>)}
        </div>
        <select aria-label="Période du bulletin" value={hours} onChange={e => {
          stop(); setError(""); setHours(e.target.value === "12" ? 12 : 24);
        }}>
          <option value="12">12 h</option><option value="24">24 h</option>
        </select>
      </div>
      {stories.length ? <ol className={styles.topics} aria-label="Sujets du bulletin">
        {stories.map(story => <li key={story.topic}>
          <details><summary>{story.title}</summary>
            <p>{story.change}</p><p>{story.context}</p>
            {story.uncertainty && <p>{story.uncertainty}</p>}
            <ul className={styles.sources} aria-label="Sources simulées">
              {story.sources.map(source => <li key={source.kind}>
                {source.kind === "direct" ? "Direct" : "Article"} · {source.name} · <time dateTime={new Date(source.at).toISOString()}>{formatter.format(source.at)}</time>
              </li>)}
            </ul>
          </details>
        </li>)}
      </ol> : <p role="status" className={styles.note}>Aucun sujet vérifié pour ce bulletin.</p>}
    </div>
  </section>;
}
