"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const query = "(prefers-reduced-motion: reduce)";
const listen = (on: () => void) => {
  const media = matchMedia(query);
  media.addEventListener("change", on);
  return () => media.removeEventListener("change", on);
};
export const useCalm = () => useSyncExternalStore(listen, () => matchMedia(query).matches, () => false);

type State = { id: string; at: number; run: number; auto: boolean; frozen: boolean; done: boolean };
const start = (id: string, at: number, run: number): State => ({ id, at, run, auto: true, frozen: false, done: false });

/** Plays one story at a time. `id` names it; a new name starts from the first step. */
export function usePlayer(id: string, length: number, still: boolean) {
  const [kept, set] = useState(() => start(id, 0, 0));
  let state = kept;
  if (kept.id !== id) set((state = start(id, 0, kept.run + 1)));
  const last = Math.max(0, length - 1);
  const at = Math.min(state.at, last);
  const ended = state.done && at === last && length > 0;
  const playing = !still && state.auto && !ended;

  const jump = useCallback((to: number, of?: string) => set((was) => (
    of ? start(of, to, was.run + 1) : { ...was, at: Math.max(0, to), run: was.run + 1, frozen: false, done: false }
  )), []);
  const onDone = useCallback((run: number) => set((was) => (was.run === run && !was.done ? { ...was, done: true } : was)), []);
  const toggle = () => {
    if (playing && !state.frozen) set({ ...state, auto: false, frozen: true });
    else if (ended) set({ ...start(state.id, 0, state.run + 1) });
    else set({ ...state, auto: true, frozen: false });
  };

  const began = useRef(0);
  useEffect(() => { began.current = Date.now(); }, [state.id, state.at, state.run]);
  useEffect(() => {
    if (still || !state.done || !state.auto || at >= last) return;
    // Long enough to read: a beat after the money lands, and never a short step.
    const wait = setTimeout(() => jump(at + 1), Math.max(1200, 3200 - (Date.now() - began.current)));
    return () => clearTimeout(wait);
  }, [still, state.done, state.auto, at, last, jump]);

  return { at, run: state.run, frozen: state.frozen, playing: playing && !state.frozen, ended, jump, toggle, onDone };
}
