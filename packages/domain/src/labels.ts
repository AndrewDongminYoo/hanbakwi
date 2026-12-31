import type { ScheduleView } from "./api.ts";
import { penaltyDays } from "./penalties.ts";
import type { Gender, Penalty, PenaltyKind, PerGender } from "./types.ts";

export const GENDER_NAMES: PerGender<string> = { female: "여성", male: "남성" };
const SHORT: PerGender<string> = { female: "여", male: "남" };

export function birthYearsLabel(range: readonly [number, number] | null): string {
  return range ? `${range[0]}~${range[1]}년생` : "연령 제한 없음";
}

/** For example "남 마감 · 여 2자리 남았어요". Null when there are plenty of seats. */
export function seatsLabel(lowSeats: ScheduleView["lowSeats"]): string | null {
  const parts = (["male", "female"] as Gender[]).flatMap((g) => {
    const left = lowSeats[g];
    if (left === null) return [];
    return [left === 0 ? `${SHORT[g]} 마감` : `${SHORT[g]} ${left}자리 남았어요`];
  });
  return parts.length ? parts.join(" · ") : null;
}

/** Birth decade shown instead of an exact age, for example "90년대 초반". */
export function birthBand(birthYear: number): string {
  const digit = birthYear % 10;
  const third = digit < 4 ? "초반" : digit < 7 ? "중반" : "후반";
  return `${String(Math.floor((birthYear % 100) / 10) * 10).padStart(2, "0")}년대 ${third}`;
}

/** Time left as minutes and seconds, for example "9:05". */
export function formatLeft(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The name of the bell for a screen reader, because the bell shows only a dot. */
export function notificationsLabel(unread: number): string {
  return unread > 0 ? `알림, 읽지 않은 알림 ${unread}개` : "알림";
}

/** Tells the member what cancelling now will cost, before they confirm. */
export function cancelWarning(
  kind: PenaltyKind | null,
  history: readonly Penalty[]
): string | null {
  if (!kind) return null;
  const days = penaltyDays(kind, history.filter((p) => p.kind === kind).length + 1);
  return days === 0
    ? "당일 취소라서 경고 1회가 기록돼요."
    : `지금 취소하면 ${days}일 동안 새로 신청할 수 없어요.`;
}
