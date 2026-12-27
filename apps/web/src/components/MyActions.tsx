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
