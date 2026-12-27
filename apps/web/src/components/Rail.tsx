"use client";

import { useRef, type ReactNode } from "react";

export function Rail({
  children,
  note,
  title,
}: {
  children: ReactNode;
  note: string;
  title: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const move = (direction: number) => {
    const el = track.current;
    el?.scrollBy({ behavior: "smooth", left: direction * el.clientWidth * 0.9 });
  };
  return (
    <section className="rail">
      <header>
        <div>
          <h2>{title}</h2>
          <p className="muted">{note}</p>
        </div>
        <div className="rail-buttons">
          <button aria-label={`${title} 이전`} onClick={() => move(-1)} type="button">
            ‹
          </button>
          <button aria-label={`${title} 다음`} onClick={() => move(1)} type="button">
            ›
          </button>
        </div>
      </header>
      <div className="track" ref={track}>
        {children}
      </div>
    </section>
  );
}
