import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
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
  return { data, error, onRefresh, refreshing, reload, setData };
}
