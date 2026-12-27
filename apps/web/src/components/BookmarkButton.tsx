"use client";

import { ApiError } from "@hanbakwi/domain";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./client";

export function BookmarkButton({
  initial,
  meetupId,
  title,
}: {
  initial: boolean;
  meetupId: string;
  title: string;
}) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  async function toggle() {
    const next = !on;
    setOn(next);
    try {
      await api.bookmark(meetupId, next);
      router.refresh();
    } catch (error) {
      setOn(!next);
      if (error instanceof ApiError && error.status === 401)
        router.push(`/login?next=/meetups/${meetupId}`);
    }
  }
  return (
    <button
      aria-label={`${title} 찜하기`}
      aria-pressed={on}
      className="heart"
      onClick={toggle}
      type="button"
    >
      <svg aria-hidden height="20" viewBox="0 0 24 24" width="20">
        <path
          d="M12 20.5 4.2 12.9a5 5 0 0 1 7-7.1l.8.8.8-.8a5 5 0 0 1 7 7.1z"
          fill={on ? "currentColor" : "none"}
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
      </svg>
    </button>
  );
}
