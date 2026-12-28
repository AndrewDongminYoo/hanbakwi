"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "./client";

export function InviteForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await api.registerInvite(String(new FormData(e.currentTarget).get("code")));
          router.refresh();
        } catch (x) {
          setError(errorMessage(x));
        }
      }}
    >
      <div className="row">
        <input
          aria-label="친구의 초대 코드"
          className="input"
          name="code"
          placeholder="친구의 초대 코드"
          required
        />
        <button className="button" type="submit">
          등록하기
        </button>
      </div>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export function AdConsent({ on }: { on: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <label className="check">
        <input
          checked={on}
          disabled={busy}
          onChange={async (e) => {
            setBusy(true);
            setError(null);
            try {
              await api.setAdConsent(e.target.checked);
              router.refresh();
            } catch (x) {
              setError(errorMessage(x));
            } finally {
              setBusy(false);
            }
          }}
          type="checkbox"
        />
        <strong>혜택 알림 받기</strong>
      </label>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      className="link"
      onClick={async () => {
        await api.logout();
        router.push("/");
        router.refresh();
      }}
      type="button"
    >
      로그아웃
    </button>
  );
}
