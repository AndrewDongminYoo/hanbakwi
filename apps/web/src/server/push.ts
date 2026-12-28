export interface PushMessage {
  body: string;
  /** The Android channel that the app creates. */
  channelId: "offers";
  data: { meetupId: string; scheduleId: string };
  /** Seconds since the epoch. A phone that was off until then gets nothing. */
  expiration: number;
  /** A sleeping Android phone delays messages of normal priority. */
  priority: "high";
  title: string;
  to: string;
}

/** `accepted` means that the push service took the message. It does not mean arrival. */
export type PushResult = "accepted" | "failed" | "unregistered";

/** One result per message, in the same order. Never rejects. */
export type SendPush = (messages: PushMessage[]) => Promise<PushResult[]>;

const ENDPOINT = "https://exp.host/--/api/v2/push/send";
const MAX_PER_REQUEST = 100;
const TIMEOUT = 10_000;

interface Ticket {
  details?: { error?: string };
  status?: string;
}

function toResult(ticket: Ticket | undefined): PushResult {
  if (ticket?.status === "ok") return "accepted";
  return ticket?.details?.error === "DeviceNotRegistered" ? "unregistered" : "failed";
}

export function createSendPush(fetcher: typeof fetch): SendPush {
  async function sendBatch(batch: PushMessage[]): Promise<PushResult[]> {
    try {
      const response = await fetcher(ENDPOINT, {
        body: JSON.stringify(batch),
        headers: { accept: "application/json", "content-type": "application/json" },
        method: "POST",
        signal: AbortSignal.timeout(TIMEOUT),
      });
      // One token of another Expo project makes the service refuse the whole request, and
      // members register their own tokens. Nothing was sent, so the halves can go again.
      if (response.status === 400 && batch.length > 1) {
        const half = Math.ceil(batch.length / 2);
        const parts = [batch.slice(0, half), batch.slice(half)];
        return (await Promise.all(parts.map(sendBatch))).flat();
      }
      if (!response.ok) throw new Error(`The push service answered ${response.status}`);
      const { data } = (await response.json()) as { data: Ticket[] };
      const refused = new Set(
        data.flatMap((t) => (t.status === "ok" ? [] : (t.details?.error ?? "unknown")))
      );
      // The reason is about the setup, such as InvalidCredentials. It holds no token.
      if (refused.size > 0) console.error("Push refused:", [...refused].join(", "));
      return batch.map((_, i) => toResult(data[i]));
    } catch (error) {
      console.error("Push request failed", error);
      return batch.map(() => "failed");
    }
  }

  return async (messages) => {
    const batches: Array<Promise<PushResult[]>> = [];
    for (let i = 0; i < messages.length; i += MAX_PER_REQUEST)
      batches.push(sendBatch(messages.slice(i, i + MAX_PER_REQUEST)));
    return (await Promise.all(batches)).flat();
  };
}
