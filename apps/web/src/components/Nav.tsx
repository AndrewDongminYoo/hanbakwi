"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TOP = [
  ["/meetups", "모임"],
  ["/matching", "매칭"],
  ["/recommend", "추천"],
  ["/reviews", "모임 후기"],
  ["/faq", "자주 묻는 질문"],
] as const;
const BOTTOM = [
  ["/", "홈"],
  ["/meetups", "탐색"],
  ["/matching", "매칭"],
  ["/recommend", "추천"],
  ["/mypage", "마이"],
] as const;

function useCurrent() {
  const path = usePathname();
  return (href: string) =>
    (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`))
      ? "page"
      : undefined;
}

export function TopNav({ signedIn }: { signedIn: boolean }) {
  const current = useCurrent();
  return (
    <nav aria-label="주요 메뉴" className="top-nav">
      {TOP.map(([href, label]) => (
        <Link aria-current={current(href)} href={href} key={href}>
          {label}
        </Link>
      ))}
      <Link className="pill" href={signedIn ? "/mypage" : "/login"}>
        {signedIn ? "마이" : "로그인"}
      </Link>
    </nav>
  );
}

export function BottomNav() {
  const current = useCurrent();
  return (
    <nav aria-label="하단 메뉴" className="bottom-nav">
      {BOTTOM.map(([href, label]) => (
        <Link aria-current={current(href)} href={href} key={href}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
