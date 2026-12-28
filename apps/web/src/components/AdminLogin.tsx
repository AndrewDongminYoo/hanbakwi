"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, errorMessage } from "./client";

export function AdminLogin() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="login"
      onSubmit={async (e) => {
        e.preventDefault();
        const password = String(new FormData(e.currentTarget).get("password"));
        setBusy(true);
        setError(null);
        try {
          await api.adminLogin(password);
          router.refresh();
        } catch (x) {
          setError(errorMessage(x));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h1>운영자 로그인</h1>
      <label>
        비밀번호
        <input
          autoComplete="current-password"
          className="input"
          name="password"
          required
          type="password"
        />
      </label>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      <button className="button wide" disabled={busy} type="submit">
        로그인하기
      </button>
    </form>
  );
}

export function AdminLogout() {
  const router = useRouter();
  return (
    <button
      className="link"
      onClick={async () => {
        await api.adminLogout();
        router.refresh();
      }}
      type="button"
    >
      운영자 로그아웃
    </button>
  );
}
