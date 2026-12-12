"use client";

import { useEffect, useState } from "react";
import styles from "./screen-toggle.module.css";

export function ScreenToggle() {
  const [supported, setSupported] = useState(false);
  const [full, setFull] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const update = () => setFull(Boolean(document.fullscreenElement));
    setSupported(Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen));
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setFailed(false), 3500);
    return () => clearTimeout(timer);
  }, [failed]);

  if (!supported) return null;
  const label = full ? "Quitter le plein écran" : "Plein écran";
  async function toggle() {
    setFailed(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setFailed(true); }
  }

  return <span className={styles.control}>
    <button type="button" className={styles.button} onClick={() => void toggle()}
      aria-label={label} title={label} aria-pressed={full}>
      <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={full ? "M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6" : "M9 3H3v6m12-6h6v6M3 15v6h6m12 0h6v-6"} />
      </svg>
    </button>
    {failed && <span className={styles.feedback} role="status">Plein écran indisponible.</span>}
  </span>;
}
