import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState, type SetStateAction } from "react";
import { errorMessage } from "./session";

/** Loads data each time the screen gains focus. `load` must be memoized. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const next = await load();
      if (id !== latest.current) return;
      setData(next);
      setError(null);
    } catch (e) {
      if (id === latest.current) setError(errorMessage(e));
    }
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);
  /** For the answer to a change. It is newer than every load that was sent before it arrived. */
  const replace = useCallback((next: SetStateAction<T | null>) => {
    latest.current += 1;
    setData(next);
    // The error was about an older load, and the server just answered.
    setError(null);
  }, []);
  return { data, error, onRefresh, refreshing, reload, replace };
}
