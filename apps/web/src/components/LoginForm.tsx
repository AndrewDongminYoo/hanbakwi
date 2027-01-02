"use client";

import { JOB_EXAMPLES, JOB_GROUP_HINT, JOB_GROUPS, type Gender } from "@hanbakwi/domain";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "./client";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [step, setStep] = useState<"code" | "identity" | "phone">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      if (step === "phone") {
        setDemoCode((await api.requestCode(phone)).demoCode);
        setCode("");
        setStep("code");
      } else {
        const identity =
          step === "identity"
            ? {
                birthDate: String(form.get("birthDate")),
                gender: String(form.get("gender")) as Gender,
                jobGroup: String(form.get("jobGroup")),
                name: String(form.get("name")),
              }
            : undefined;
        const result = await api.verify(phone, code, identity);
        if (result.needsSignup) setStep("identity");
        else {
          router.replace(next);
          router.refresh();
        }
      }
    } catch (x) {
      setError(errorMessage(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <h1>{step === "identity" ? "처음 오셨네요" : "휴대폰 번호로 시작해요"}</h1>
      {step === "phone" && (
        <label>
          휴대폰 번호
          <input
            autoComplete="tel"
            className="input"
            inputMode="tel"
            onChange={(e) => setPhone(e.target.value)}
            placeholder="010-0000-0000"
            required
            value={phone}
          />
        </label>
      )}
      {step === "code" && (
        <>
          <p className="demo">
            데모라서 문자를 보내지 않아요. 인증번호는 <strong>{demoCode}</strong>이에요.
          </p>
          <label>
            인증번호 6자리
            <input
              autoComplete="one-time-code"
              autoFocus
              className="input"
              inputMode="numeric"
              maxLength={6}
              onChange={(e) => setCode(e.target.value)}
              required
              value={code}
            />
          </label>
        </>
      )}
      {step === "identity" && (
        <>
          <p className="demo">
            본인인증을 대신하는 데모 화면이에요. 실제 정보 대신 예시를 입력해 주세요. 가입한 뒤에는
            바꿀 수 없어요.
          </p>
          <label>
            이름
            <input autoFocus className="input" maxLength={20} name="name" required />
          </label>
          <label>
            생년월일
            <input className="input" name="birthDate" required type="date" />
          </label>
          <fieldset className="row">
            <legend>성별</legend>
            <label className="check">
              <input name="gender" required type="radio" value="female" /> 여성
            </label>
            <label className="check">
              <input name="gender" required type="radio" value="male" /> 남성
            </label>
          </fieldset>
          <label>
            직군
            <select className="input" defaultValue="" name="jobGroup" required>
              <option disabled value="">
                골라 주세요
              </option>
              {JOB_GROUPS.map((j) => (
                <option key={j} value={j}>
                  {j} ({JOB_EXAMPLES[j]})
                </option>
              ))}
            </select>
          </label>
          <p className="muted">{JOB_GROUP_HINT}</p>
        </>
      )}
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      <button className="button wide" disabled={busy} type="submit">
        {step === "phone" ? "인증번호 받기" : step === "code" ? "확인하기" : "가입하기"}
      </button>
      {step !== "phone" && (
        <button
          className="link"
          onClick={() => {
            setStep("phone");
            setError(null);
          }}
          type="button"
        >
          번호 다시 입력하기
        </button>
      )}
    </form>
  );
}
