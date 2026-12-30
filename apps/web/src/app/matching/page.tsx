import { formatDateTime, type MatchSession } from "@hanbakwi/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/Empty";
import { listMatches } from "@/server/service";
import { memberContext } from "@/server/session";

export const metadata: Metadata = { title: "매칭" };

const TABS = [
  ["upcoming", "예정 모임"],
  ["ongoing", "진행 중 모임"],
  ["past", "지난 모임"],
] as const;

function resultText(s: MatchSession): string {
  if (s.result === "none") return "모임이 시작되지 않아서 결과가 없어요.";
  if (s.result === "picks") {
    if (s.submitted) return "선택을 보냈어요. 앱에서 결과를 확인해 주세요.";
    return s.phase === "open"
      ? `${formatDateTime(s.endsAt + 86_400_000)}까지 앱에서 고를 수 있어요.`
      : "선택 기간이 끝났어요.";
  }
  if (!s.checkedIn) return "참여한 대화가 없어서 결과가 없어요.";
  return s.result === "open"
    ? "결과가 공개됐어요. 앱에서 확인해 주세요."
    : "운영자가 퇴장을 확인하고 10분이 지나면 앱에서 결과를 볼 수 있어요. 확인이 없으면 마지막 라운드가 끝나고 1시간 뒤에 공개돼요.";
}

export default async function Page({ searchParams }: PageProps<"/matching">) {
  const raw = (await searchParams).tab;
  const tab = TABS.find(([id]) => id === raw)?.[0] ?? "upcoming";
  const { db, now, user } = await memberContext("/matching");
  const sessions = listMatches(db, user, now).filter(
    (s) => tab === (now < s.startsAt ? "upcoming" : now < s.endsAt ? "ongoing" : "past")
  );
  return (
    <div className="narrow">
      <h1>매칭</h1>
      <nav aria-label="매칭 구분" className="anchors">
        {TABS.map(([id, label]) => (
          <Link
            aria-current={tab === id ? "page" : undefined}
            href={`/matching?tab=${id}`}
            key={id}
          >
            {label}
          </Link>
        ))}
      </nav>
      {tab !== "past" && sessions.length > 0 && (
        <p className="demo">
          모임 시작 30분 전부터 앱에서 체크인해 주세요. 체크인하지 않으면 불참으로 기록될 수 있어요.
        </p>
      )}
      {tab === "past" && (
        <p className="demo">상대를 고르고 결과를 확인하는 일은 앱에서 할 수 있어요.</p>
      )}
      {sessions.length === 0 && (
        <Empty
          text={
            tab === "upcoming"
              ? "예정된 모임이 없어요."
              : tab === "ongoing"
                ? "진행 중인 모임이 없어요."
                : "참여한 모임이 없어요."
          }
        />
      )}
      {sessions.map((s) => (
        <article className="box" key={s.scheduleId}>
          <strong>{s.title}</strong>
          <p className="muted">{formatDateTime(s.startsAt)}</p>
          {tab === "past" && <p>{resultText(s)}</p>}
        </article>
      ))}
    </div>
  );
}
