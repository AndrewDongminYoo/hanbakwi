import {
  ApiError,
  cupidsAnswered,
  cupidsDenied,
  nextCupidEnd,
  type Cupids,
} from "@hanbakwi/domain";
import { useFocusEffect } from "expo-router";
import { useCallback, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useCupidStore } from "./cupidStore";
import { api, errorMessage } from "./session";
import { isActive, isRefusal, moment } from "./usePoll";

const POLL_MS = 30_000;
const RETRY_MS = 5000;

/**
 * Sends one request about the Cupids and gives its answer to all screens. It loads nothing alone,
 * so a component without the list can use it too.
 */
export function useCupidRequest() {
  const store = useCupidStore();
  return useCallback(
    async (kind: "change" | "load", request: () => Promise<Cupids>): Promise<void> => {
      if (kind === "change") {
        // Two changes in the same millisecond could arrive in the other order.
        if (store.changing)
          throw new ApiError(0, "busy", "앞의 요청을 처리하고 있어요. 잠시 후 다시 시도해 주세요.");
        store.changing = true;
      }
      const sentAt = moment();
      try {
        const data = await request();
        store.set(cupidsAnswered(store.get(), { data, receivedAt: moment(), sentAt }, kind));
      } catch (e) {
        // The session is over, so a contact must not stay on the screen.
        if (e instanceof ApiError && e.status === 401)
          store.set(cupidsDenied(store.get(), moment()));
        throw e;
      } finally {
        if (kind === "change") store.changing = false;
      }
    },
    [store]
  );
}

/**
 * The Cupids of the member. Each screen loads them while it is open, and all screens show the
 * newest answer, so that a change counts everywhere also without a network. The component that
 * uses it needs a key with the ID of the member.
 */
export function useCupids() {
  const store = useCupidStore();
  const request = useCupidRequest();
  const { answer } = useSyncExternalStore(store.subscribe, store.get, store.get);
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async (kind: "change" | "load", ask: () => Promise<Cupids>): Promise<void> => {
      await request(kind, ask);
      setError(null);
    },
    [request]
  );

  const ask = useCallback(async (): Promise<boolean> => {
    try {
      await send("load", api.cupids);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  }, [send]);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let run = 0;
      const poll = async (own: number) => {
        const loaded = await ask();
        if (own !== run) return;
        const shown = store.get().answer;
        const end = shown ? nextCupidEnd(shown, moment()) : Number.POSITIVE_INFINITY;
        const wait = loaded ? Math.min(POLL_MS, end + 100) : RETRY_MS;
        timer = setTimeout(() => void poll(own), wait);
      };
      const stop = () => {
        run += 1;
        clearTimeout(timer);
      };
      const start = () => {
        stop();
        void poll(run);
      };
      if (isActive()) start();
      const subscription = AppState.addEventListener("change", (status) => {
        if (status === "active") start();
        else stop();
      });
      return () => {
        stop();
        subscription.remove();
      };
    }, [ask, store])
  );

  /** Sends a change. After an error it asks for the list again. */
  const act = useCallback(
    async (change: () => Promise<Cupids>): Promise<void> => {
      try {
        await send("change", change);
      } catch (e) {
        const asked = ask();
        if (isRefusal(e)) await asked;
        throw e;
      }
    },
    [ask, send]
  );
  const reload = useCallback(() => void ask(), [ask]);
  return { act, answer, error, reload };
}
