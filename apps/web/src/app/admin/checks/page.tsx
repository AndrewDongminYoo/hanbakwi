import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckReview } from "@/components/CheckReview";
import { listSubmissions } from "@/server/checks";
import { adminContext } from "@/server/session";

export const metadata: Metadata = { robots: { index: false }, title: "서류 심사" };

export default async function Page() {
  const { db, now, signedIn } = await adminContext();
  if (!signedIn) redirect("/admin");
  return (
    <>
      <Link href="/admin">← 운영</Link>
      <h1>서류 심사</h1>
      <p className="muted">
        서류를 읽고, 회원이 입력한 내용과 같은지 확인해요. 승인하거나 반려하면 서류는 바로 지워져요.
        7일 안에 처리하지 않아도 지워져요.
      </p>
      <CheckReview initial={listSubmissions(db, now)} />
    </>
  );
}
