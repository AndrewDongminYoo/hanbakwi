import { elapsed, type Moment } from "@hanbakwi/domain";
import { allowScreenCaptureAsync, preventScreenCaptureAsync } from "expo-screen-capture";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useSession } from "@/lib/session";
import { isActive, moment } from "@/lib/usePoll";

const KEY = "meetup";
/** Longer than in `useFreshMember`, so that this does not repeat the loads of an open tab. */
const POLL_MS = 35_000;
const POLL_RETRY_MS = 5000;
/** An open tab loads the member at a return of the app, and its answer comes first. */
const POLL_MIN_MS = 2000;
const BLOCK_RETRY_MS = 1000;

/**
 * Blocks screenshots and recordings of the whole app while a meetup is in progress. Native only.
 * One block for the whole time, because a change with each screen leaves gaps during animations.
 */
export function CaptureBlock() {
  const { askedAt, me, refresh } = useSession();
  const wait = me?.captureBlockInMs ?? null;
  /** The answer whose waiting time is over, so that the block also starts without a network. */
  const [due, setDue] = useState<Moment | null>(null);
  // Since the request, because a slow answer must not start the block too late or interrupt it.
  const over = !!askedAt && !!wait && elapsed(askedAt, moment()) >= wait;
  // Only a new answer ends it, because the operator can start late and move the end.
  const on = wait !== null && (wait === 0 || over || due === askedAt);

  useEffect(() => {
    if (!wait || !askedAt) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      const left = wait - elapsed(askedAt, moment());
      if (left <= 0) setDue(askedAt);
      else timer = setTimeout(check, left);
    };
    check();
    // The timers of a sleeping Android phone stand still.
    const subscription = AppState.addEventListener("change", check);
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [askedAt, wait]);

  // Most screens do not load the member, but the start and the end must arrive on all of them.
  // The age of the answer decides, so that a sleep counts, also one before the answer arrived.
  useEffect(() => {
    if (!askedAt) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let run = 0;
    const load = (own: number) => {
      refresh(true).catch(() => {
        if (own === run) timer = setTimeout(() => load(own), POLL_RETRY_MS);
      });
    };
    const stop = () => {
      run += 1;
      clearTimeout(timer);
    };
    const start = () => {
      const left = POLL_MS - elapsed(askedAt, moment());
      timer = setTimeout(() => load(run), Math.max(POLL_MIN_MS, left));
    };
    if (isActive()) start();
    const subscription = AppState.addEventListener("change", (state) => {
      stop();
      if (state === "active") start();
    });
    return () => {
      stop();
      subscription.remove();
    };
  }, [askedAt, refresh]);

  useEffect(() => {
    if (!on) return;
    let ended = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const start = async () => {
      try {
        await preventScreenCaptureAsync(KEY);
      } catch (error) {
        console.warn("Screen capture is not blocked", error);
        // iOS refuses while the window is not on the screen yet.
        if (!ended) retry = setTimeout(() => void start(), BLOCK_RETRY_MS);
      }
    };
    void start();
    return () => {
      ended = true;
      clearTimeout(retry);
      allowScreenCaptureAsync(KEY).catch((error: unknown) =>
        console.warn("Screen capture is still blocked", error)
      );
    };
  }, [on]);
  return null;
}
