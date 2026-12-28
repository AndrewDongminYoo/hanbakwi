import { ApiError, createClient, type Me } from "@hanbakwi/domain";
import Constants from "expo-constants";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getPushToken } from "./push";
import { tokenStorage } from "./storage";

/** In development the API runs on the same computer as Metro. */
function apiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured;
  const host = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
  return `http://${host}:3000`;
}

let token: string | null = null;
export const api = createClient({ baseUrl: apiBaseUrl(), getToken: () => token });

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "문제가 생겼어요. 잠시 후 다시 시도해 주세요.";
}

interface Session {
  me: Me | null;
  refresh: () => Promise<void>;
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    setMe(token ? await api.me() : null);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        token = await tokenStorage.read();
        await refresh();
      } catch {
        // Offline start: screens show their own error with a retry button.
      } finally {
        setReady(true);
      }
    })();
  }, [refresh]);

  // Runs at the start, after a sign-in and after the consent. The server binds the token to this session.
  const memberId = me?.id;
  const consented = me ? me.adConsentAt !== null : false;
  useEffect(() => {
    if (!memberId || !consented) return;
    getPushToken()
      .then((pushToken) => (pushToken ? api.registerDevice(pushToken) : undefined))
      .catch((error) => console.warn("Push registration failed", error));
  }, [consented, memberId]);

  const value = useMemo<Session>(
    () => ({
      me,
      refresh,
      async signIn(next) {
        token = next;
        await tokenStorage.write(next);
        await refresh();
      },
      async signOut() {
        await api.logout().catch(() => undefined);
        token = null;
        await tokenStorage.write(null);
        setMe(null);
      },
    }),
    [me, refresh]
  );
  // Screens load data as soon as they mount, so the saved token must be in place first.
  return <SessionContext.Provider value={value}>{ready ? children : null}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("SessionProvider is missing");
  return session;
}
