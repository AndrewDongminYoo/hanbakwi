import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { TableArt } from "@/components/TableArt";
import { pageContext } from "@/server/session";

export const metadata: Metadata = { title: "로그인" };

/** Only paths on this site are allowed as the page to return to. */
function safeNext(value: unknown): string {
  return typeof value === "string" && /^\/(?![/\\])[\w\-/]*$/.test(value) ? value : "/";
}

export default async function Page({ searchParams }: PageProps<"/login">) {
  const next = safeNext((await searchParams).next);
  if ((await pageContext()).user) redirect(next);
  return (
    <div className="split">
      <LoginForm next={next} />
      <TableArt id="login-2" />
    </div>
  );
}
