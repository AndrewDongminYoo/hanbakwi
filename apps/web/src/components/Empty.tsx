import Link from "next/link";

export function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <p>{text}</p>
      <Link className="button" href="/meetups">
        모임 둘러보기
      </Link>
    </div>
  );
}
