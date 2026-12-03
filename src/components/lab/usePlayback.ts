"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SimStep } from "@/lib/sim/types";

export interface Playback {
  index: number;
  playing: boolean;
  /** ms already elapsed in the current step when playback (re)started. */
  elapsed: number;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  goTo: (i: number) => void;
  restart: (autoplay?: boolean) => void;
}

export const stepDuration = (s?: SimStep) => (s ? (s.skipped ? Math.min(s.duration, 1600) : s.duration) : 3000);

export function usePlayback(steps: SimStep[], speed = 1): Playback {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const remaining = useRef<number | null>(null);
  const pausing = useRef(false);
  const startedAt = useRef(0);

  const last = steps.length - 1;
  const safeIndex = Math.min(index, Math.max(0, last));

  useEffect(() => {
    if (index > last) setIndex(Math.max(0, last));
  }, [index, last]);

  useEffect(() => {
    if (!playing) return;
    const dur = stepDuration(steps[safeIndex]) / speed;
    const ms = remaining.current ?? dur;
    remaining.current = null;
    startedAt.current = performance.now() - (dur - ms);
    setElapsed(dur - ms);
    const t = setTimeout(() => {
      if (safeIndex < last) setIndex(safeIndex + 1);
      else setPlaying(false);
    }, ms);
    return () => {
      clearTimeout(t);
      if (pausing.current) {
        remaining.current = Math.max(0, dur - (performance.now() - startedAt.current));
        pausing.current = false;
      } else remaining.current = null;
    };
  }, [playing, safeIndex, steps, last, speed]);

  const pause = useCallback(() => {
    pausing.current = true;
    setPlaying(false);
  }, []);
  const play = useCallback(() => {
    if (safeIndex >= last && remaining.current === null) {
      setIndex(0);
    }
    setPlaying(true);
  }, [safeIndex, last]);
  const toggle = useCallback(() => (playing ? pause() : play()), [playing, pause, play]);
  const goTo = useCallback(
    (i: number) => {
      remaining.current = null;
      setElapsed(0);
      setIndex(Math.max(0, Math.min(last, i)));
    },
    [last],
  );
  const next = useCallback(() => goTo(safeIndex + 1), [goTo, safeIndex]);
  const prev = useCallback(() => goTo(safeIndex - 1), [goTo, safeIndex]);
  const restart = useCallback((autoplay = true) => {
    remaining.current = null;
    setElapsed(0);
    setIndex(0);
    setPlaying(autoplay);
  }, []);

  return { index: safeIndex, playing, elapsed, play, pause, toggle, next, prev, goTo, restart };
}
