import { NO_CUPIDS, type CupidList } from "@hanbakwi/domain";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useSession } from "./session";

/** The Cupids of one member, for all screens. It is only in memory, because it has contacts. */
interface CupidStore {
  /** Whether a change runs now. */
  changing: boolean;
  get: () => CupidList;
  set: (next: CupidList) => void;
  subscribe: (listener: () => void) => () => void;
}

function createStore(): CupidStore {
  let list = NO_CUPIDS;
  const listeners = new Set<() => void>();
  return {
    changing: false,
    get: () => list,
    set(next) {
      list = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

const StoreContext = createContext<CupidStore | null>(null);

/**
 * Each sign-in gets a new store. A late answer goes to the store of its request, so another
 * member never sees it.
 */
export function CupidProvider({ children }: { children: ReactNode }) {
  const memberId = useSession().me?.id;
  // The ID is only here so that another member gets another store.
  const store = useMemo(createStore, [memberId]);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useCupidStore(): CupidStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("CupidProvider is missing");
  return store;
}
