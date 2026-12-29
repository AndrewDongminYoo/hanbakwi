import { ApiError } from "@hanbakwi/domain";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { errorMessage } from "./session";

const POLL_MS = 5000;

export interface Answer<T> {
  data: T;
  /**
   * When the request was sent, on a clock that nobody can change. A countdown
   * from here cannot be too long, also when the answer was slow.
   */
  sentAt: number;
  receivedAt: number;
}

/**
 * Asks the server every 5 seconds while the screen is open, and earlier when
 * `next` says that something changes. `load` and `next` must be memoized.
 */
export function usePoll<T>(load: () => Promise<T>, next: (data: T) => number | null) {
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The clock behind `sentAt` stops while the phone sleeps, so an old countdown is wrong. */
  const [stale, setStale] = useState(false);
  const latest = useRef(0);
  const sleeps = useRef(0);

  const ask = useCallback(async (request: () => Promise<T>): Promise<T> => {
    const id = ++latest.current;
    const sentAt = performance.now();
    const data = await request();
    if (id === latest.current) {
      setAnswer({ data, receivedAt: performance.now(), sentAt });
      setError(null);
      setStale(false);
    }
    return data;
  }, []);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let run = 0;
      const poll = async (own: number) => {
        let wait = POLL_MS;
        const sentAt = performance.now();
        try {
          const change = next(await ask(load));
          const passed = performance.now() - sentAt;
          if (change !== null) wait = Math.min(POLL_MS, Math.max(0, change - passed) + 100);
        } catch (e) {
          // Signed out, or the order is gone: the old answer must not stay on the screen.
          if (e instanceof ApiError && (e.status === 401 || e.status === 404)) setAnswer(null);
          setError(errorMessage(e));
        }
        if (own === run) timer = setTimeout(() => void poll(own), wait);
      };
      const stop = () => {
        run += 1;
        clearTimeout(timer);
      };
      const start = () => {
        stop();
        void poll(run);
      };
      start();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") return start();
        stop();
        if (state === "background") {
          // An answer from before the sleep must not count as new.
          latest.current += 1;
          sleeps.current += 1;
          setStale(true);
        }
      });
      return () => {
        stop();
        subscription.remove();
      };
    }, [ask, load, next])
  );
  /** Sends a change. Its answer is newer than every poll that was sent before it arrived. */
  const act = useCallback(async (request: () => Promise<T>): Promise<void> => {
    const own = sleeps.current;
    const sentAt = performance.now();
    const data = await request();
    latest.current += 1;
    // After a sleep `sentAt` is wrong, so the next poll shows the change.
    if (own !== sleeps.current) return;
    setAnswer({ data, receivedAt: performance.now(), sentAt });
    setError(null);
    setStale(false);
  }, []);
  const reload = useCallback(
    () => ask(load).then(undefined, (e: unknown) => setError(errorMessage(e))),
    [ask, load]
  );
  return { act, answer, error, reload, stale };
}

/** Milliseconds left of a duration that the server sent, never below 0. */
export function useLeft(answer: Answer<unknown> | null, ms: number | null): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (ms === null) return;
    const clock = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(clock);
  }, [ms]);
  if (!answer || ms === null) return 0;
  return Math.max(0, ms - (Math.max(now, answer.receivedAt) - answer.sentAt));
}
