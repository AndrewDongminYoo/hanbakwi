import { DAY } from "./time.ts";

export const MAX_PICKS = 3;
export const PICK_WINDOW = DAY;

export interface Pick {
  from: string;
  to: string;
}

export type PickPhase = "closed" | "open" | "upcoming";

export function pickPhase(endsAt: number, now: number): PickPhase {
  if (now < endsAt) return "upcoming";
  return now < endsAt + PICK_WINDOW ? "open" : "closed";
}

/** Members who `me` picked and who also picked `me`. */
export function mutualMatches(picks: readonly Pick[], me: string): string[] {
  const chosen = picks.filter((p) => p.from === me).map((p) => p.to);
  return chosen.filter((id) => picks.some((p) => p.from === id && p.to === me));
}
