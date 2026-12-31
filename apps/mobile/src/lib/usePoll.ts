import {
  answered,
  ApiError,
  closingConnection,
  denied,
  elapsed,
  EMPTY_DAY,
  failed,
  paused,
  profileLeft,
  type DayFacts,
  type DayState,
  type Moment,
} from "@hanbakwi/domain";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { errorMessage } from "./session";

const POLL_MS = 5000;

export const moment = (): Moment => ({ steady: performance.now(), wall: Date.now() });
/** The state is unknown for a short time after the start of the app. */
export const isActive = () =>
  AppState.currentState !== "background" && AppState.currentState !== "inactive";
/** The server answered and refused. Everything else says nothing about the state. */
export const isRefusal = (error: unknown): boolean =>
  error instanceof ApiError && error.status >= 400 && error.status < 500;

/**
 * Asks the server every 5 seconds while the screen is open, and earlier when
 * `next` says that something changes. `load` and `next` must be memoized.
 */
export function usePoll<T extends DayFacts>(
  load: () => Promise<T>,
  next: (data: T) => number | null
) {
  const [state, setState] = useState<DayState<T>>(EMPTY_DAY);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(isActive);

  const send = useCallback(async (request: () => Promise<T>): Promise<T> => {
    const sentAt = moment();
    try {
      const data = await request();
      // Taken here, because React can run an updater later.
      const receivedAt = moment();
      setState((s) => answered(s, { data, receivedAt, sentAt }));
      setError(null);
      return data;
    } catch (e) {
      if (!isRefusal(e)) setState((s) => failed(s, sentAt));
      throw e;
    }
  }, []);

  const ask = useCallback(async (): Promise<T | null> => {
    const sentAt = moment();
    try {
      return await send(load);
    } catch (e) {
      // Signed out, or the order is gone: the old answer must not stay on the screen.
      if (e instanceof ApiError && (e.status === 401 || e.status === 404))
        setState((s) => denied(s, sentAt));
      // Without an answer about the state, every reason hides the profile.
      else setState((s) => failed(s, sentAt));
      setError(errorMessage(e));
      return null;
    }
  }, [load, send]);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let run = 0;
      const poll = async (own: number) => {
        const sentAt = moment();
        const data = await ask();
        const change = data && next(data);
        const passed = elapsed(sentAt, moment());
        const wait =
          change === null ? POLL_MS : Math.min(POLL_MS, Math.max(0, change - passed) + 100);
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
      // The app can pause and come back while another screen has the focus.
      const focusedAt = moment();
      setState((s) => paused(s, focusedAt));
      setActive(isActive());
      start();
      const subscription = AppState.addEventListener("change", (status) => {
        // An answer from before the pause must not show a profile again.
        const at = moment();
        setState((s) => paused(s, at));
        setActive(status === "active");
        if (status === "active") start();
        else stop();
      });
      return () => {
        stop();
        subscription.remove();
      };
    }, [ask, next])
  );

  /** Sends a change. When it is refused, the state here was old, so it asks for the new one first. */
  const act = useCallback(
    async (request: () => Promise<T>): Promise<void> => {
      try {
        await send(request);
      } catch (e) {
        const asked = ask();
        if (isRefusal(e)) await asked;
        throw e;
      }
    },
    [ask, send]
  );
  /** Hides the profile of a connection before the server knows that it is over. */
  const close = useCallback((id: string) => setState((s) => closingConnection(s, id)), []);
  const reload = useCallback(() => void ask(), [ask]);
  return { act, active, close, error, reload, state };
}

/** Whether the profile of the partner is visible. A timer hides it at the exact moment. */
export function useProfileVisible(state: DayState<DayFacts>, active: boolean): boolean {
  const [now, setNow] = useState(moment);
  const visible = profileLeft(state, active, now) > 0;
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => setNow(moment()), profileLeft(state, active, moment()));
    return () => clearTimeout(timer);
  }, [active, now, state, visible]);
  return visible;
}

interface Timed {
  receivedAt: Moment;
  sentAt: Moment;
}

/** The time of the screen. A timer moves it while something of the answer is left. `leftAt` must be memoized. */
export function useNow<T extends Timed>(
  answer: T | null,
  leftAt: (answer: T, now: Moment) => number
): Moment {
  const [now, setNow] = useState(moment);
  const running = answer !== null && leftAt(answer, now) > 0;
  useEffect(() => {
    if (!answer || !running) return;
    // The last wait is shorter, so that nothing stays on the screen after the end.
    const wait = Math.min(500, leftAt(answer, moment()));
    const timer = setTimeout(() => setNow(moment()), wait);
    return () => clearTimeout(timer);
  }, [answer, leftAt, now, running]);
  useEffect(() => {
    if (!running) return;
    const subscription = AppState.addEventListener("change", () => setNow(moment()));
    return () => subscription.remove();
  }, [running]);
  return now;
}

/** Milliseconds that are left of the shown answer. A timer updates them until they are 0. */
export function useLeft<T extends Timed>(
  answer: T | null,
  leftAt: (answer: T, now: Moment) => number
): number {
  const now = useNow(answer, leftAt);
  return answer ? leftAt(answer, now) : 0;
}
