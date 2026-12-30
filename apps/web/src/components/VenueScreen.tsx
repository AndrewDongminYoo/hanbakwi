"use client";

import {
  checkInText,
  elapsed,
  formatDateTime,
  formatLeft,
  GENDER_NAMES,
  GENDERS,
  type Moment,
  type VenueView,
} from "@hanbakwi/domain";
import { useCallback, useEffect, useRef, useState } from "react";
import { renderSVG } from "uqr";
import { api, errorMessage } from "./client";
import { Sheet } from "./Sheet";

const POLL_MS = 5000;

const moment = (): Moment => ({ steady: performance.now(), wall: Date.now() });

interface Answer {
  /** When the request was sent, so that a slow answer cannot lengthen a countdown. */
  sentAt: Moment;
  view: VenueView;
}

export function VenueScreen({ scheduleId }: { scheduleId: string }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [now, setNow] = useState(moment);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"exit" | "start" | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async (request: () => Promise<VenueView>): Promise<VenueView> => {
    const id = ++latest.current;
    const sentAt = moment();
    const view = await request();
    if (id === latest.current) {
      setAnswer({ sentAt, view });
      setNow(moment());
      setError(null);
    }
    return view;
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const poll = async () => {
      let wait = POLL_MS;
      const sentAt = moment();
      try {
        const view = await load(() => api.venue(scheduleId));
        // Asks again as soon as the code or the round changes.
        const change = Math.min(view.codeEndsInMs, view.round?.remainingMs ?? POLL_MS);
        const passed = elapsed(sentAt, moment());
        wait = Math.min(POLL_MS, Math.max(0, change - passed) + 100);
      } catch (e) {
        setError(errorMessage(e));
      }
      if (!stopped) timer = setTimeout(poll, wait);
    };
    void poll();
    const tick = () => setNow(moment());
    const clock = setInterval(tick, 500);
    // A sleeping computer can wake up with an old code on the screen.
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [load, scheduleId]);

  if (!answer)
    return error ? (
      <p className="warn" role="alert">
        {error}
      </p>
    ) : (
      <p className="muted">불러오는 중이에요.</p>
    );

  const { sentAt, view } = answer;
  const passed = elapsed(sentAt, now);
  const codeLeft = view.codeEndsInMs - passed;
  const code = codeLeft > 0 ? view.code : null;
  const roundLeft = (view.round?.remainingMs ?? 0) - passed;

  const ask = (what: "exit" | "start") => {
    setActionError(null);
    setConfirming(what);
  };

  async function send(request: () => Promise<VenueView>) {
    setBusy(true);
    setActionError(null);
    try {
      const sentAt = moment();
      const view = await request();
      // This is newer than every poll that was sent before it arrived.
      latest.current += 1;
      setAnswer({ sentAt, view });
      setNow(moment());
      setConfirming(null);
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="venue">
      <section className="box">
        {code ? (
          <>
            <div
              aria-label="체크인 QR 코드"
              className="qr"
              // The library builds this from our own text.
              dangerouslySetInnerHTML={{ __html: renderSVG(checkInText(scheduleId, code)) }}
              role="img"
            />
            <p className="code">
              {code.slice(0, 3)} {code.slice(3)}
            </p>
            <p className="muted">{Math.ceil(codeLeft / 1000)}초 뒤에 코드가 바뀌어요.</p>
            <p>앱의 매칭 탭에서 모임 화면을 열고, 코드를 찍거나 숫자를 입력해 주세요.</p>
          </>
        ) : (
          <p>
            {view.ended
              ? "모임이 끝나서 체크인을 마감했어요."
              : view.code
                ? "새 코드를 불러오고 있어요."
                : "모임 시작 30분 전부터 체크인할 수 있어요."}
          </p>
        )}
        {error && (
          <p className="warn" role="alert">
            연결이 끊겼어요. {error}
          </p>
        )}
      </section>
      <section className="box">
        <h2>체크인</h2>
        {GENDERS.map((g) => (
          <p key={g}>
            {GENDER_NAMES[g]}{" "}
            <strong>
              {view.present[g]} / {view.paid[g]}명
            </strong>
          </p>
        ))}
        {view.round && roundLeft <= 0 && <p>지금 라운드를 확인하고 있어요.</p>}
        {view.round && roundLeft > 0 && (
          <>
            <h2>
              {view.round.current} / {view.round.total} 라운드
            </h2>
            <p className="code">{formatLeft(roundLeft)}</p>
            <p className="muted">{formatDateTime(view.endsAt)}에 끝나요.</p>
          </>
        )}
        {view.plan && (
          <>
            <button
              className="button wide"
              disabled={!view.canStart}
              onClick={() => ask("start")}
              type="button"
            >
              첫 라운드 시작
            </button>
            {!view.canStart && (
              <p className="muted">
                시작 시각이 지나고 남녀가 한 명 이상씩 체크인하면 시작할 수 있어요.
              </p>
            )}
          </>
        )}
        {!view.hasRounds && !view.ended && (
          <p className="muted">이 모임은 라운드 없이 진행해요. 체크인 코드를 꼭 띄워 주세요.</p>
        )}
        {view.ended && <p>모임이 끝났어요.</p>}
        {view.exit && <Exit exit={view.exit} onConfirm={() => ask("exit")} />}
      </section>
      {confirming === "start" && view.plan && (
        <Sheet onClose={() => setConfirming(null)} title="첫 라운드를 시작할까요?">
          <p>
            지금 남성 {view.present.male}명, 여성 {view.present.female}명이 왔어요. 10분씩{" "}
            {view.plan.rounds}라운드를 진행하고 {formatDateTime(view.plan.endsAt)}에 끝나요.
          </p>
          <p className="muted">시작한 뒤에는 멈추거나 되돌릴 수 없어요.</p>
          {actionError && (
            <p className="warn" role="alert">
              {actionError}
            </p>
          )}
          <button
            className="button wide"
            disabled={busy}
            onClick={() => void send(() => api.startRounds(scheduleId))}
            type="button"
          >
            시작하기
          </button>
        </Sheet>
      )}
      {confirming === "exit" && view.exit?.canConfirm && (
        <Sheet onClose={() => setConfirming(null)} title="모두 퇴장했나요?">
          <p>
            10분 뒤에 결과와 서로 고른 분의 연락처가 공개되고, 답변도 마감돼요. 되돌릴 수 없어요.
          </p>
          {actionError && (
            <p className="warn" role="alert">
              {actionError}
            </p>
          )}
          <button
            className="button wide"
            disabled={busy}
            onClick={() => void send(() => api.confirmExit(scheduleId))}
            type="button"
          >
            퇴장 완료
          </button>
        </Sheet>
      )}
    </div>
  );
}

function Exit({
  exit,
  onConfirm,
}: {
  exit: NonNullable<VenueView["exit"]>;
  onConfirm: () => void;
}) {
  const at = formatDateTime(exit.releaseAt);
  if (exit.released) return <p>결과가 공개됐어요.</p>;
  if (exit.confirmed) return <p>퇴장을 확인했어요. {at}에 결과가 공개돼요.</p>;
  if (!exit.canConfirm) return <p>{at}에 결과가 공개돼요.</p>;
  return (
    <>
      <p>모두 나간 것을 확인하면 눌러 주세요. 누르지 않으면 {at}에 결과가 공개돼요.</p>
      <button className="button wide" onClick={onConfirm} type="button">
        모두 퇴장했어요
      </button>
    </>
  );
}
