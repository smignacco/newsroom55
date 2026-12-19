"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

const PRESS_MS = 350;
const SLOP = 10;
const UI_IDLE_MS = 4_000;

type Press = { id: number; from: number; x: number; y: number; picked: boolean; cancelled: boolean };
type Drag = { from: number; to: number | null };

export function useMosaicGestures(
  root: React.RefObject<HTMLDivElement | null>,
  active: boolean,
  count: number,
  onSwap: (a: number, b: number) => void,
) {
  const [chrome, setChrome] = useState(true);
  const [drag, setDrag] = useState<Drag | null>(null);
  const pause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const press = useRef<Press | null>(null);
  const ignoreClick = useRef(false);

  const reveal = useCallback(() => {
    clearTimeout(pause.current);
    setChrome(true);
    pause.current = setTimeout(() => setChrome(false), UI_IDLE_MS);
  }, []);

  const cancel = useCallback(() => {
    if (press.current) ignoreClick.current = true;
    clearTimeout(hold.current);
    press.current = null;
    setDrag(null);
  }, []);

  useEffect(() => {
    pause.current = setTimeout(() => setChrome(false), UI_IDLE_MS);
    return () => {
      clearTimeout(pause.current);
      clearTimeout(hold.current);
      press.current = null;
    };
  }, []);

  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, [cancel]);

  function hit(x: number, y: number) {
    const tile = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-mobile-tile]");
    const slot = Number(tile?.dataset.mobileTile);
    return tile && root.current?.contains(tile) && !tile.hidden && Number.isInteger(slot) && slot < count ? slot : null;
  }

  function begin(event: PointerEvent<HTMLDivElement>, from: number) {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest("button,a,select,input")) return;
    ignoreClick.current = false;
    reveal();
    if (!active || count < 2) return;
    const state: Press = { id: event.pointerId, from, x: event.clientX, y: event.clientY, picked: false, cancelled: false };
    press.current = state;
    event.currentTarget.setPointerCapture(event.pointerId);
    hold.current = setTimeout(() => {
      if (press.current !== state || state.cancelled) return;
      state.picked = true;
      ignoreClick.current = true;
      setDrag({ from, to: null });
      reveal();
    }, PRESS_MS);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const state = press.current;
    if (!state || state.id !== event.pointerId || state.cancelled) return;
    if (!state.picked) {
      if (Math.hypot(event.clientX - state.x, event.clientY - state.y) >= SLOP) {
        state.cancelled = true;
        ignoreClick.current = true;
        clearTimeout(hold.current);
      }
      return;
    }
    const to = hit(event.clientX, event.clientY);
    setDrag(previous => previous?.to === to ? previous : { from: state.from, to });
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    const state = press.current;
    if (!state || state.id !== event.pointerId) return;
    clearTimeout(hold.current);
    press.current = null;
    setDrag(null);
    if (state.picked) {
      const to = hit(event.clientX, event.clientY);
      if (to !== null && to !== state.from) onSwap(state.from, to);
      reveal();
    }
  }

  function canTap() {
    if (ignoreClick.current) { ignoreClick.current = false; return false; }
    reveal();
    return true;
  }

  return { chrome, drag, reveal, begin, move, end, cancel, canTap };
}
