import { factNames, type Fact } from "@hanbakwi/domain";
import { useRouter } from "expo-router";
import { api } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";
import { Button, T } from "./ui";

/** Stands in place of the application while a required check is missing. */
export function MissingChecks({ missing }: { missing: readonly Fact[] }) {
  const router = useRouter();
  // Without this answer the text about the missing checks is still right.
  const { data } = useLoad(api.checks);
  const inReview = (fact: Fact) =>
    data?.facts.some((f) => f.fact === fact && f.state === "review") ?? false;
  const waiting = missing.filter(inReview);
  const open = missing.filter((fact) => !inReview(fact));
  return (
    <>
      {waiting.length > 0 && (
        <T tone="muted">{factNames(waiting)} 서류를 확인하고 있어요. 승인되면 신청할 수 있어요.</T>
      )}
      {open.length > 0 && (
        <T tone="muted">
          {factNames(open)} 인증을 마치면 신청할 수 있어요. 제출한 서류는 확인한 뒤 바로 지워요.
        </T>
      )}
      <Button
        label={open.length > 0 ? "인증하러 가기" : "인증 상태 보기"}
        onPress={() => router.push("/checks")}
      />
    </>
  );
}
