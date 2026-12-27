"use client";

import {
  AREA_NAMES,
  EMPTY_FILTER,
  filterToQuery,
  parseFilter,
  PROGRAMS,
  regionLabel,
  REGIONS,
  type Area,
  type Filter,
  type Sort,
} from "@hanbakwi/domain";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Calendar } from "./Calendar";

type Panel = "date" | "more" | "party" | "region";
const YEARS = Array.from({ length: 31 }, (_, i) => 1975 + i);

export function FilterBar({
  filter,
  now,
  signedIn,
  total,
}: {
  filter: Filter;
  now: number;
  signedIn: boolean;
  total: number;
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [open, setOpen] = useState<Panel | null>(null);
  const [draft, setDraft] = useState(filter);
  const [area, setArea] = useState<Area>(filter.area ?? "metro");
  const root = useRef<HTMLDivElement>(null);
  const applied = filterToQuery(filter);

  // The address can change without this bar, for example with the back button or a menu link.
  useEffect(() => {
    if (busy) return;
    const next = parseFilter(new URLSearchParams(applied));
    setDraft(next);
    if (next.area) setArea(next.area);
  }, [applied, busy]);

  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  function apply(change: Partial<Filter>, close = false) {
    const next = { ...draft, ...change };
    setDraft(next);
    if (close) setOpen(null);
    const query = filterToQuery(next);
    start(() => router.replace(`/meetups${query ? `?${query}` : ""}`, { scroll: false }));
  }

  const region = draft.regionId
    ? regionLabel(draft.regionId)
    : draft.area
      ? `${AREA_NAMES[draft.area]} 전체`
      : "전국";
  const date =
    draft.dates.length === 0
      ? "날짜 전체"
      : `${draft.dates[0]?.from.slice(5).replace("-", "/")}${draft.dates[0]?.from === draft.dates[0]?.to ? "" : "~"}${draft.dates.length > 1 ? ` 외 ${draft.dates.length - 1}` : ""}`;
  const moreCount = [
    draft.query,
    draft.bornFrom || draft.bornTo,
    draft.promo,
    draft.closing,
    draft.myAge,
  ].filter(Boolean).length;
  const segments: Array<[Panel, string, string]> = [
    ["region", "지역", region],
    ["date", "날짜", date],
    ["party", "신청 인원", draft.party === 2 ? "친구와" : "혼자"],
    ["more", "추천 조건", moreCount ? `${moreCount}개 적용` : "전체"],
  ];
  const groups = [...new Set(REGIONS.filter((r) => r.area === area).map((r) => r.group))];

  return (
    <div aria-busy={busy}>
      <div className="filter" ref={root}>
        <div className="filter-bar">
          {segments.map(([id, label, value]) => (
            <button
              aria-expanded={open === id}
              key={id}
              onClick={() => setOpen(open === id ? null : id)}
              type="button"
            >
              <small>{label}</small>
              <span>{value}</span>
            </button>
          ))}
        </div>
        {open && (
          <div className="popover">
            {open === "region" && (
              <>
                <div className="segments">
                  {(["metro", "other"] as const).map((a) => (
                    <button
                      aria-pressed={area === a}
                      key={a}
                      onClick={() => setArea(a)}
                      type="button"
                    >
                      {AREA_NAMES[a]}
                    </button>
                  ))}
                </div>
                <div className="chips">
                  <button
                    aria-pressed={!draft.area && !draft.regionId}
                    className="chip"
                    onClick={() => apply({ area: null, regionId: null }, true)}
                    type="button"
                  >
                    전국
                  </button>
                  <button
                    aria-pressed={draft.area === area && !draft.regionId}
                    className="chip"
                    onClick={() => apply({ area, regionId: null }, true)}
                    type="button"
                  >
                    {AREA_NAMES[area]} 전체
                  </button>
                </div>
                {groups.map((g) => (
                  <div key={g}>
                    <p className="muted">{g}</p>
                    <div className="chips">
                      {REGIONS.filter((r) => r.area === area && r.group === g).map((r) => (
                        <button
                          aria-pressed={draft.regionId === r.id}
                          className="chip"
                          key={r.id}
                          onClick={() => apply({ area: null, regionId: r.id }, true)}
                          type="button"
                        >
                          {r.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </>
            )}
            {open === "date" && (
              <Calendar dates={draft.dates} now={now} onChange={(dates) => apply({ dates })} />
            )}
            {open === "party" && (
              <div className="chips">
                <button
                  aria-pressed={draft.party === 1}
                  className="chip"
                  onClick={() => apply({ party: 1 }, true)}
                  type="button"
                >
                  혼자 · 1자리 이상
                </button>
                <button
                  aria-pressed={draft.party === 2}
                  className="chip"
                  onClick={() => apply({ party: 2 }, true)}
                  type="button"
                >
                  친구와 · 같은 성별 2자리 이상
                </button>
              </div>
            )}
            {open === "more" && (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    apply(
                      { query: String(new FormData(e.currentTarget).get("q") ?? "").trim() },
                      true
                    );
                  }}
                >
                  <input
                    aria-label="검색어"
                    className="input"
                    defaultValue={draft.query}
                    name="q"
                    placeholder="모임 이름, 지역, 테마로 검색"
                  />
                </form>
                <p className="muted">남성 참여자 출생연도</p>
                <div className="row">
                  {(["bornFrom", "bornTo"] as const).map((key) => (
                    <select
                      aria-label={key === "bornFrom" ? "출생연도 시작" : "출생연도 끝"}
                      className="input"
                      key={key}
                      onChange={(e) =>
                        apply({ [key]: e.target.value ? Number(e.target.value) : null })
                      }
                      value={draft[key] ?? ""}
                    >
                      <option value="">전체</option>
                      {YEARS.map((y) => (
                        <option key={y} value={y}>
                          {y}년생
                        </option>
                      ))}
                    </select>
                  ))}
                </div>
                <div className="chips">
                  <button
                    aria-pressed={draft.promo}
                    className="chip"
                    onClick={() => apply({ promo: !draft.promo })}
                    type="button"
                  >
                    할인 중
                  </button>
                  <button
                    aria-pressed={draft.closing}
                    className="chip"
                    onClick={() => apply({ closing: !draft.closing })}
                    type="button"
                  >
                    마감 임박
                  </button>
                  {signedIn && (
                    <button
                      aria-pressed={draft.myAge}
                      className="chip"
                      onClick={() => apply({ myAge: !draft.myAge })}
                      type="button"
                    >
                      내 나이 신청 가능
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
      <div className="chips scroll">
        <button
          aria-pressed={!draft.programId}
          className="chip"
          onClick={() => apply({ programId: null })}
          type="button"
        >
          전체
        </button>
        {PROGRAMS.map((p) => (
          <button
            aria-pressed={draft.programId === p.id}
            className="chip"
            key={p.id}
            onClick={() => apply({ programId: p.id })}
            type="button"
          >
            {p.name}
          </button>
        ))}
      </div>
      <div className="result-row">
        <p aria-live="polite">
          모임 <strong>{total}개</strong>
        </p>
        <div className="row">
          {filterToQuery(draft) && (
            <button className="link" onClick={() => apply(EMPTY_FILTER, true)} type="button">
              조건 지우기
            </button>
          )}
          <select
            aria-label="정렬"
            onChange={(e) => apply({ sort: e.target.value as Sort })}
            value={draft.sort}
          >
            <option value="soon">날짜 빠른 순</option>
            <option value="price">가격 낮은 순</option>
            <option value="priceDesc">가격 높은 순</option>
          </select>
        </div>
      </div>
    </div>
  );
}
