import { ApiError, createClient, type Me, type Moment } from "@hanbakwi/domain";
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
import { AppState } from "react-native";
import { getPushToken } from "./push";
import { ENDED_KEY, tokenStorage } from "./storage";

/** In development the API runs on the same computer as Metro. */
function apiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured) return configured;
  const host = Constants.expoConfig?.hostUri?.split(":")[0] ?? "localhost";
  return `http://${host}:3000`;
}

export const apiAddress = apiBaseUrl();

let token: string | null = null;
/** For a request that the client of the API cannot send. */
export const apiToken = () => token;
/** Grows when a session is over, so that a late answer cannot bring its member back. */
let ended = 0;
/** The number of the last request about the member, and of the newest one with a shown answer. */
let asked = 0;
let shown = 0;
let forgetMember: () => void = () => undefined;
export const api = createClient({
  baseUrl: apiAddress,
  getToken: () => token,
  // A late refusal can be about the session before this one.
  onSignedOut: (used) => {
    if (used === token) forgetMember();
  },
});

/**
 * Binds this installation to the current session, also without the advertising
 * consent: the phone must stop receiving what was meant for the previous member.
 */
export async function registerPush(): Promise<void> {
  try {
    const pushToken = await getPushToken();
    if (pushToken && token) await api.registerDevice(pushToken);
  } catch (error) {
    console.warn("Push registration failed", error);
  }
}

/** Ends a session whose sign-out did not reach the server, so that its pushes stop. */
async function endOldSession(): Promise<void> {
  try {
    const old = await tokenStorage.read(ENDED_KEY);
    if (!old) return;
    await createClient({ baseUrl: apiBaseUrl(), getToken: () => old }).logout();
    await tokenStorage.write(null, ENDED_KEY);
  } catch {
    // Still offline. The next start or return to the app tries again.
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "문제가 생겼어요. 잠시 후 다시 시도해 주세요.";
}

interface Session {
  /** When the app sent the request that `me` answers. Each answer has its own object. */
  askedAt: Moment | null;
  me: Me | null;
  /** A `repeated` load has a time limit, so that a silent network does not stop the loop. */
  refresh: (repeated?: boolean) => Promise<void>;
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const NOBODY = { askedAt: null, me: null };

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [{ askedAt, me }, setMember] = useState<Pick<Session, "askedAt" | "me">>(NOBODY);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async (repeated = false) => {
    const [used, before] = [token, ended];
    const request = ++asked;
    const sentAt = { steady: performance.now(), wall: Date.now() };
    const next = used ? await api.me(repeated) : null;
    // A slow answer must not replace the one to a later request.
    if (used !== token || before !== ended || request < shown) return;
    shown = request;
    setMember(next ? { askedAt: sentAt, me: next } : NOBODY);
  }, []);

  // Without a member, nothing of the old session stays in memory, also without a network.
  useEffect(() => {
    forgetMember = () => {
      ended += 1;
      setMember(NOBODY);
    };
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

  // Runs at the start, after a sign-in, and when the app comes back, because the
  // permission may have changed in the system settings.
  const memberId = me?.id;
  useEffect(() => {
    const sync = () => {
      void endOldSession();
      if (memberId) void registerPush();
    };
    sync();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") sync();
    });
    return () => subscription.remove();
  }, [memberId]);

  const value = useMemo<Session>(
    () => ({
      askedAt,
      me,
      refresh,
      async signIn(next) {
        token = next;
        // Before anything can fail, because the previous member can still be here.
        forgetMember();
        await tokenStorage.write(next);
        await refresh();
      },
      async signOut() {
        const ended = token;
        await api.logout().catch(() => tokenStorage.write(ended, ENDED_KEY));
        token = null;
        await tokenStorage.write(null);
        setMember(NOBODY);
      },
    }),
    [askedAt, me, refresh]
  );
  // Screens load data as soon as they mount, so the saved token must be in place first.
  return <SessionContext.Provider value={value}>{ready ? children : null}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("SessionProvider is missing");
  return session;
}
