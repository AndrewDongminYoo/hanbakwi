import { BRAND } from "@hanbakwi/domain";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BottomNav, TopNav } from "@/components/Nav";
import { pageContext } from "@/server/session";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

export const metadata: Metadata = {
  description: "한 테이블에서 모두와 한 번씩 이야기하는 로테이션 모임",
  title: { default: BRAND, template: `%s — ${BRAND}` },
};

export default async function Layout({ children }: { children: ReactNode }) {
  const { user } = await pageContext();
  return (
    <html lang="ko">
      <body>
        <header className="top">
          <Link aria-label={`${BRAND} 홈`} className="logo" href="/">
            <i aria-hidden />
            {BRAND}
          </Link>
          <TopNav signedIn={user !== null} />
        </header>
        <main>{children}</main>
        <footer>
          <p>
            {BRAND}는 학습용 데모예요. 모임, 참여자, 후기는 모두 가상이고 실제 결제나 문자 발송은
            없어요.
          </p>
        </footer>
        <BottomNav />
      </body>
    </html>
  );
}
