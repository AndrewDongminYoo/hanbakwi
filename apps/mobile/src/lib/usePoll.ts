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
}

/**
 * Asks the server every 5 seconds while the screen is open, and earlier when
 * `next` says that something changes. `load` and `next` must be memoized.
 */
export function usePoll<T>(load: () => Promise<T>, next: (data: T) => number | null) {
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const ask = useCallback(async (request: () => Promise<T>): Promise<T> => {
    const id = ++latest.current;
    const sentAt = performance.now();
    const data = await request();
    if (id === latest.current) {
      setAnswer({ data, sentAt });
      setError(null);
    }
    return data;
  }, []);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let run = 0;
      const poll = async (own: number) => {
        let wait = POLL_MS;
        try {
          const change = next(await ask(load));
          if (change !== null) wait = Math.min(POLL_MS, change + 100);
        } catch (e) {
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
      const subscription = AppState.addEventListener("change", (state) =>
        state === "active" ? start() : stop()
      );
      return () => {
        stop();
        subscription.remove();
      };
    }, [ask, load, next])
  );
  const reload = useCallback(
    () => ask(load).then(undefined, (e: unknown) => setError(errorMessage(e))),
    [ask, load]
  );
  return { answer, ask, error, reload };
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
  return Math.max(0, ms - Math.max(0, now - answer.sentAt));
}
