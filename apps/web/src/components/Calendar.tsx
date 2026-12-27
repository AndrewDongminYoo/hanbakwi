"use client";

import {
  DAY,
  dayKey,
  kstDayNumber,
  kstParts,
  kstTime,
  MAX_DATE_PICKS,
  tapDate,
  type DatePick,
} from "@hanbakwi/domain";
import { useState } from "react";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function monthDays(now: number, offset: number) {
  const today = kstParts(now);
  const first = new Date(Date.UTC(today.year, today.month - 1 + offset, 1));
  const firstDay = first.getTime() / DAY;
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return {
    days: Array.from({ length: count }, (_, i) => firstDay + i),
    lead: first.getUTCDay(),
    title: `${first.getUTCFullYear()}년 ${first.getUTCMonth() + 1}월`,
  };
}

export function Calendar({
  dates,
  now,
  onChange,
}: {
  dates: DatePick[];
  now: number;
  onChange: (dates: DatePick[]) => void;
}) {
  const [mode, setMode] = useState<"day" | "range">("day");
  const [pending, setPending] = useState<string | null>(null);
  const today = kstDayNumber(now);
  function tap(key: string) {
    const next = tapDate(dates, key, mode, pending);
    setPending(next.pendingFrom);
    onChange(next.dates);
  }
  return (
    <div>
      <div className="segments">
        {(["day", "range"] as const).map((m) => (
          <button
            aria-pressed={mode === m}
            key={m}
            onClick={() => {
              setMode(m);
              setPending(null);
            }}
            type="button"
          >
            {m === "day" ? "하루씩" : "기간으로"}
          </button>
        ))}
      </div>
      <div className="months">
        {[0, 1].map((offset) => {
          const month = monthDays(now, offset);
          return (
            <div key={offset}>
              <h3>{month.title}</h3>
              <div className="days">
                {WEEKDAYS.map((w) => (
                  <span className="muted" key={w}>
                    {w}
                  </span>
                ))}
                {Array.from({ length: month.lead }, (_, i) => (
                  <span key={`lead-${i}`} />
                ))}
                {month.days.map((n) => {
                  const key = dayKey(kstTime(n));
                  const on = pending === key || dates.some((d) => d.from <= key && key <= d.to);
                  return (
                    <button
                      aria-label={key}
                      aria-pressed={on}
                      disabled={n < today}
                      key={key}
                      onClick={() => tap(key)}
                      type="button"
                    >
                      {kstParts(kstTime(n)).day}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="hint">
        {pending
          ? "끝나는 날을 골라 주세요."
          : `하루 또는 기간을 최대 ${MAX_DATE_PICKS}개까지 고를 수 있어요.`}
      </p>
    </div>
  );
}
