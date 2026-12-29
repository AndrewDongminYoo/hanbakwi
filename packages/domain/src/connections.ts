import { ROUND_MS } from "./rounds.ts";

/** After this many wrong connections by a typed number, only a scan works. */
export const MAX_WRONG_NUMBERS = 3;

const PERSON_TEXT = /^hanbakwi:person:([0-9a-f]{32})$/;

/** The content of a personal QR code. The value is random and works in one meetup only. */
export const personText = (value: string): string => `hanbakwi:person:${value}`;

export const parsePersonText = (text: string): string | null => PERSON_TEXT.exec(text)?.[1] ?? null;

/** A connection ends with its round, or earlier when somebody ends it. */
export function connectionEnd(
  c: { endedAt: number | null; round: number },
  startedAt: number
): number {
  return Math.min(c.endedAt ?? Number.POSITIVE_INFINITY, startedAt + c.round * ROUND_MS);
}
