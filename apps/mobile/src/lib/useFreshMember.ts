import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { errorMessage, useSession } from "./session";
import { isActive } from "./usePoll";

const POLL_MS = 30_000;

/**
 * Loads the member again and again while the screen is open, so that new notifications appear.
 * Returns the message of the last load if it failed.
 */
export function useFreshMember(): string | null {
  const { refresh } = useSession();
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let run = 0;
      const poll = async (own: number) => {
        const problem = await refresh(true).then(() => null, errorMessage);
        if (own !== run) return;
        setError(problem);
        timer = setTimeout(() => void poll(own), POLL_MS);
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
    }, [refresh])
  );
  return error;
}
