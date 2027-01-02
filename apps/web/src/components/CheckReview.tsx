"use client";

import {
  ApiError,
  EDUCATIONS,
  FACT_NAMES,
  formatDateTime,
  JOB_EXAMPLES,
  JOB_GROUP_HINT,
  JOB_GROUPS,
  JOB_TITLE_MAX,
  REJECT_TEXTS,
  submissionEnd,
  type AdminCheck,
  type Found,
  type RejectReason,
} from "@hanbakwi/domain";
import { useId, useState } from "react";
import { api, errorMessage } from "./client";
import { Sheet } from "./Sheet";

export function CheckReview({ initial }: { initial: AdminCheck[] }) {
  const [list, setList] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  /** One decision at a time, because each answer replaces the whole list. */
  const [busy, setBusy] = useState(false);

  /** Returns why the decision failed, or null. */
  async function decide(send: () => Promise<AdminCheck[]>): Promise<string | null> {
    setProblem(null);
    setBusy(true);
    try {
      setList(await send());
      return null;
    } catch (e) {
      // The card of a closed submission disappears, so its text goes above the list.
      if (e instanceof ApiError && e.code === "decided") {
        setProblem(e.message);
        await api.adminChecks().then(setList, () => undefined);
        return null;
      }
      return errorMessage(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {problem && (
        <p className="warn" role="alert">
          {problem}
        </p>
      )}
      {list.length === 0 && <p className="box">확인할 서류가 없어요.</p>}
      {list.map((check) => (
        <Card busy={busy} check={check} decide={decide} key={check.id} />
      ))}
    </>
  );
}

function Card({
  busy,
  check,
  decide,
}: {
  busy: boolean;
  check: AdminCheck;
  decide: (send: () => Promise<AdminCheck[]>) => Promise<string | null>;
}) {
  const [found, setFound] = useState<Found | null>(null);
  const [reason, setReason] = useState<RejectReason | "">("");
  const [asking, setAsking] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const name = FACT_NAMES[check.fact];
  const married = found?.fact === "marital" && found.married;
  const why = married ? "married" : reason;
  const complete =
    found !== null &&
    (found.fact !== "job" || (found.jobGroup !== "" && found.title.trim() !== ""));

  async function send() {
    const failed = await decide(() =>
      asking === "approve" && found
        ? api.approveCheck(check.id, found)
        : api.rejectCheck(check.id, why as RejectReason, complete ? found : null)
    );
    setAsking(null);
    setError(failed);
  }

  return (
    <section className="review-check">
      <a href={`/api/admin/checks/${check.id}/file`} rel="noreferrer" target="_blank">
        {/* The file needs the cookie of the operator and must not reach an image cache. */}
        <img alt={`${name} 서류`} src={`/api/admin/checks/${check.id}/file`} />
      </a>
      <div className="review-form">
        <h2>{name}</h2>
        <dl className="bill">
          <dt>회원이 입력한 내용</dt>
          <dd>{check.value ?? "없음"}</dd>
          <dt>제출</dt>
          <dd>{formatDateTime(check.sentAt)}</dd>
          <dt>자동으로 지워지는 시각</dt>
          <dd>{formatDateTime(submissionEnd(check))}</dd>
        </dl>
        {check.lastReason && (
          <p className="demo">
            같은 내용으로 {check.rejections}번 반려했어요. 마지막 사유:{" "}
            {REJECT_TEXTS[check.lastReason]}
          </p>
        )}
        <fieldset className="review-form">
          <legend>서류에서 확인한 내용</legend>
          <FoundInput fact={check.fact} found={found} onChange={setFound} />
        </fieldset>
        <label>
          반려 사유
          <select
            className="input"
            disabled={married}
            onChange={(e) => setReason(e.target.value as RejectReason | "")}
            value={why}
          >
            <option value="">골라 주세요</option>
            {(Object.entries(REJECT_TEXTS) as Array<[RejectReason, string]>)
              .filter(([r]) => r !== "married" || married)
              .map(([r, text]) => (
                <option key={r} value={r}>
                  {text}
                </option>
              ))}
          </select>
        </label>
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button
            className="button"
            disabled={!complete || married}
            onClick={() => setAsking("approve")}
            type="button"
          >
            승인하기
          </button>
          <button
            className="button light"
            disabled={why === ""}
            onClick={() => setAsking("reject")}
            type="button"
          >
            반려하기
          </button>
        </div>
      </div>
      {asking && (
        <Sheet
          onClose={() => !busy && setAsking(null)}
          title={asking === "approve" ? "승인할까요?" : "반려할까요?"}
        >
          <p>
            {asking === "approve"
              ? `회원의 ${name}에 인증 완료가 표시돼요.`
              : `회원에게 이렇게 알려요. “${why === "" ? "" : REJECT_TEXTS[why]}”`}
          </p>
          <p className="muted">서류는 바로 지워지고, 결정은 되돌릴 수 없어요.</p>
          <button className="button wide" disabled={busy} onClick={send} type="button">
            {asking === "approve" ? "승인하기" : "반려하기"}
          </button>
        </Sheet>
      )}
    </section>
  );
}

function FoundInput({
  fact,
  found,
  onChange,
}: {
  fact: AdminCheck["fact"];
  found: Found | null;
  onChange: (found: Found | null) => void;
}) {
  // Several documents about the marital status can be on the page.
  const group = useId();
  if (fact === "marital") {
    const married = found?.fact === "marital" ? found.married : null;
    return (
      <div className="row">
        {(
          [
            [false, "배우자 없음"],
            [true, "배우자 있음"],
          ] as const
        ).map(([value, label]) => (
          <label className="check" key={label}>
            <input
              checked={married === value}
              name={group}
              onChange={() => onChange({ fact, married: value })}
              type="radio"
            />
            {label}
          </label>
        ))}
      </div>
    );
  }
  if (fact === "education")
    return (
      <label>
        최종 학력
        <select
          className="input"
          onChange={(e) => {
            const level = EDUCATIONS.find((v) => v === e.target.value);
            onChange(level ? { fact, level } : null);
          }}
          value={found?.fact === "education" ? found.level : ""}
        >
          <option value="">골라 주세요</option>
          {EDUCATIONS.map((e) => (
            <option key={e}>{e}</option>
          ))}
        </select>
      </label>
    );
  const job = found?.fact === "job" ? found : { fact, jobGroup: "", title: "" };
  return (
    <>
      <label>
        직업
        <input
          className="input"
          maxLength={JOB_TITLE_MAX}
          onChange={(e) => onChange({ ...job, title: e.target.value })}
          value={job.title}
        />
      </label>
      <label>
        직군
        <select
          className="input"
          onChange={(e) => onChange({ ...job, jobGroup: e.target.value })}
          value={job.jobGroup}
        >
          <option value="">골라 주세요</option>
          {JOB_GROUPS.map((j) => (
            <option key={j} value={j}>
              {j} ({JOB_EXAMPLES[j]})
            </option>
          ))}
        </select>
      </label>
      <p className="muted">{JOB_GROUP_HINT}</p>
    </>
  );
}
