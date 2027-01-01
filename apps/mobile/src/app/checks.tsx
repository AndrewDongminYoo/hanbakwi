import {
  checkMark,
  CHECKED,
  EDUCATIONS,
  FACT_NAMES,
  formatDate,
  formatDateTime,
  JOB_GROUPS,
  NOT_A_SAMPLE,
  NOT_MARRIED,
  REJECT_TEXTS,
  sampleOfCode,
  type Education,
  type Fact,
  type MyChecks,
} from "@hanbakwi/domain";
import { useEffect, useRef, useState } from "react";
import { Image, Linking, View } from "react-native";
import { CodeScanner } from "@/components/CodeScanner";
import { SignInGate } from "@/components/SignInGate";
import { Box, Button, Chip, Screen, Sheet, Status, styles, T } from "@/components/ui";
import { loadDocument, samplesUrl, type Picked } from "@/lib/documents";
import { pickSample } from "@/lib/pickSample";
import { api, errorMessage, useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

type Item = MyChecks["facts"][number];
type Chosen = Extract<Picked, { kind: "sample" }>;

export default function ChecksScreen() {
  const { me } = useSession();
  return (
    <SignInGate title="인증">
      {/* Another member can sign in while this screen is open, and must not get this state. */}
      <Checks key={me?.id} />
    </SignInGate>
  );
}

function Checks() {
  const { refresh } = useSession();
  const { data, error, onRefresh, refreshing, reload, replace } = useLoad(api.checks);
  const [editing, setEditing] = useState(false);
  /** One change at a time, because each answer replaces the state of all facts. */
  const [busy, setBusy] = useState(false);
  if (!data)
    return (
      <Screen>
        <Status error={error} loading onRetry={reload} />
      </Screen>
    );
  /** The marks are also in the member, which other screens show. */
  const change = (next: MyChecks) => {
    replace(next);
    refresh().catch(() => undefined);
  };
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      <Box>
        <T tone="strong">데모라서 견본 서류만 낼 수 있어요</T>
        <T>
          실제 서류는 올리지 마세요. 견본은 나와 운영자만 볼 수 있고, 승인하거나 반려하면 바로
          지워요. 7일 안에 확인하지 못해도 지워요.
        </T>
        <Button label="견본 서류 받기" light onPress={() => void Linking.openURL(samplesUrl)} />
      </Box>
      {error && <T tone="warn">{error}</T>}
      {data.facts.map((item) => (
        <FactBox
          busy={busy}
          checks={data}
          item={item}
          // A file that was chosen for an old value must not be sent for a new one.
          key={`${item.fact} ${valueOf(data, item.fact)}`}
          onBusy={setBusy}
          onChange={change}
          onEdit={() => setEditing(true)}
          onStale={reload}
        />
      ))}
      <Editor
        busy={busy}
        checks={data}
        key={`${data.jobGroup}${data.education}${editing}`}
        onBusy={setBusy}
        onChange={(next) => {
          change(next);
          setEditing(false);
        }}
        onClose={() => setEditing(false)}
        open={editing}
      />
    </Screen>
  );
}

const valueOf = (checks: MyChecks, fact: Fact) =>
  ({ education: checks.education, job: checks.jobGroup, marital: NOT_MARRIED })[fact];

const INTRO: Record<Fact, string> = {
  education: "선택 인증이에요. 학교 이름은 공개하지 않아요.",
  job: "선택 인증이에요. 회사와 직업 이름은 공개하지 않고, 직군만 보여요.",
  marital: "대부분의 모임은 이 인증을 마쳐야 신청할 수 있어요. 가족관계증명서 견본을 내 주세요.",
};

function stateText(item: Item): string {
  switch (item.state) {
    case "checked":
      return `${CHECKED} · ${item.checkedAt === null ? "" : formatDate(item.checkedAt)}`;
    case "empty":
      return item.fact === "marital"
        ? "아직 확인하지 않았어요."
        : "입력하지 않았어요. 먼저 내용을 입력해 주세요.";
    case "ended":
      return "7일 안에 확인하지 못해 서류를 지웠어요. 다시 제출해 주세요.";
    case "entered":
      return checkMark(false);
    case "rejected":
      return item.reason ? REJECT_TEXTS[item.reason] : "";
    case "review":
      return `확인하고 있어요. ${item.endsAt === null ? "7일 안에" : `${formatDateTime(item.endsAt)}까지`} 결과를 알려드려요.`;
  }
}

function FactBox({
  busy,
  checks,
  item,
  onBusy,
  onChange,
  onEdit,
  onStale,
}: {
  busy: boolean;
  checks: MyChecks;
  item: Item;
  onBusy: (busy: boolean) => void;
  onChange: (next: MyChecks) => void;
  onEdit: () => void;
  onStale: () => void;
}) {
  const { fact, state, submissionId } = item;
  const [scanning, setScanning] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  /** The submission that the member was asked about. Another phone can send a newer one. */
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Kept after a failed upload, so that the member does not choose the file again. */
  const [failed, setFailed] = useState<Chosen | null>(null);
  const kept = useRef<Chosen | null>(null);
  useEffect(() => () => kept.current?.discard(), []);
  const keep = (file: Chosen | null) => {
    if (kept.current !== file) kept.current?.discard();
    kept.current = file;
    setFailed(file);
  };

  // The response of an upload can be lost although the server has the document.
  useEffect(() => {
    if (!submissionId) return;
    kept.current?.discard();
    kept.current = null;
    setFailed(null);
    setError(null);
  }, [submissionId]);

  const value = valueOf(checks, fact);
  const canSubmit = state === "entered" || state === "rejected" || state === "ended";
  const open = canSubmit || (fact === "marital" && state === "empty");

  async function act(run: () => Promise<void>) {
    onBusy(true);
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(errorMessage(e));
      // The operator can decide at any time, so the shown state can be old.
      onStale();
    } finally {
      onBusy(false);
      setProgress(null);
    }
  }
  async function send(file: Chosen) {
    setProgress(0);
    kept.current = file;
    try {
      const next = await file.upload(fact, setProgress);
      keep(null);
      onChange(next);
    } catch (e) {
      setFailed(file);
      throw e;
    }
  }
  const choose = () =>
    act(async () => {
      keep(null);
      const picked = await pickSample();
      if (picked.kind === "other") setError(NOT_A_SAMPLE);
      if (picked.kind === "sample") await send(picked);
    });

  return (
    <Box>
      <View style={styles.between}>
        <T tone="h2">{FACT_NAMES[fact]}</T>
        {state === "checked" && <T tone="accent">{CHECKED}</T>}
      </View>
      {(fact !== "marital" || state === "checked") && value && <T tone="strong">{value}</T>}
      {fact === "job" && checks.jobTitle && (
        <T tone="muted">서류에서 확인한 직업은 {checks.jobTitle}이고, 나만 볼 수 있어요.</T>
      )}
      <T tone="muted">{INTRO[fact]}</T>
      <T accessibilityLiveRegion="polite" tone={state === "rejected" ? "warn" : "body"}>
        {stateText(item)}
      </T>
      {progress !== null && (
        <T accessibilityLiveRegion="polite">올리고 있어요. {Math.round(progress * 100)}%</T>
      )}
      {error && (
        <T accessibilityLiveRegion="polite" tone="warn">
          {error}
        </T>
      )}
      {open && failed && (
        <Button disabled={busy} label="다시 올리기" onPress={() => act(() => send(failed))} />
      )}
      {open && (
        <>
          <Button
            disabled={busy}
            label={state === "rejected" ? "파일 골라 다시 제출하기" : "파일 고르기"}
            light={failed !== null}
            onPress={choose}
          />
          <Button
            disabled={busy}
            label="견본 QR 찍기"
            light
            onPress={() => {
              setError(null);
              setScanning(true);
            }}
          />
        </>
      )}
      {submissionId && (
        <>
          <Button
            disabled={busy}
            label="제출한 서류 보기"
            light
            onPress={() => act(async () => setViewing(await loadDocument(submissionId)))}
          />
          <Button
            disabled={busy}
            label="제출 취소하기"
            light
            onPress={() => setWithdrawing(submissionId)}
          />
        </>
      )}
      {fact !== "marital" && (
        <Button
          disabled={busy}
          label={value ? "내용 바꾸기" : "내용 입력하기"}
          light
          onPress={onEdit}
        />
      )}
      <Sheet onClose={() => setScanning(false)} open={scanning} title="견본 QR 찍기">
        {scanning && (
          <CodeScanner
            fallback="창을 닫고 견본 파일을 골라 주세요."
            hint="견본 아래에 있는 QR 코드를 비춰 주세요. 사진은 찍거나 보내지 않아요."
            read={(text) => {
              if (!sampleOfCode(text)) return NOT_A_SAMPLE;
              setScanning(false);
              void act(async () => onChange(await api.submitCode(fact, text)));
              return null;
            }}
          />
        )}
      </Sheet>
      <Sheet onClose={() => setViewing(null)} open={viewing !== null} title="제출한 서류">
        {viewing && (
          <Image
            accessibilityLabel={`${FACT_NAMES[fact]} 서류`}
            resizeMode="contain"
            source={{ uri: viewing }}
            style={{ aspectRatio: 800 / 1120, width: "100%" }}
          />
        )}
      </Sheet>
      <Sheet
        onClose={() => setWithdrawing(null)}
        open={withdrawing !== null && withdrawing === submissionId}
        title="제출을 취소할까요?"
      >
        <T>제출한 서류를 바로 지워요. 다시 제출할 수 있어요.</T>
        <Button
          disabled={busy}
          label="제출 취소하기"
          onPress={() =>
            act(async () => {
              setWithdrawing(null);
              if (withdrawing) onChange(await api.withdrawCheck(withdrawing));
            })
          }
        />
      </Sheet>
    </Box>
  );
}

function Editor({
  busy,
  checks,
  onBusy,
  onChange,
  onClose,
  open,
}: {
  busy: boolean;
  checks: MyChecks;
  onBusy: (busy: boolean) => void;
  onChange: (next: MyChecks) => void;
  onClose: () => void;
  open: boolean;
}) {
  const [jobGroup, setJobGroup] = useState(checks.jobGroup);
  const [education, setEducation] = useState<Education | null>(checks.education);
  const [error, setError] = useState<string | null>(null);
  const loses = (fact: Fact, changed: boolean) =>
    changed &&
    checks.facts.some((f) => f.fact === fact && (f.state === "checked" || f.state === "review"));
  const jobChanged = jobGroup !== checks.jobGroup;
  const educationChanged = education !== checks.education;
  const lost = [
    loses("job", jobChanged) && FACT_NAMES.job,
    loses("education", educationChanged) && FACT_NAMES.education,
  ].filter(Boolean);

  async function save() {
    onBusy(true);
    setError(null);
    try {
      onChange(
        await api.saveFacts({
          ...(educationChanged && { education }),
          ...(jobChanged && { jobGroup }),
        })
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      onBusy(false);
    }
  }

  return (
    <Sheet onClose={() => !busy && onClose()} open={open} title="내용 바꾸기">
      <T tone="strong">직군</T>
      <View style={styles.wrap}>
        {JOB_GROUPS.map((j) => (
          <Chip key={j} label={j} on={jobGroup === j} onPress={() => setJobGroup(j)} />
        ))}
      </View>
      <T tone="strong">학력</T>
      <View style={styles.wrap}>
        {EDUCATIONS.map((e) => (
          <Chip key={e} label={e} on={education === e} onPress={() => setEducation(e)} />
        ))}
        <Chip label="입력하지 않음" on={education === null} onPress={() => setEducation(null)} />
      </View>
      <T tone="muted">학력은 대화하는 상대에게만 보여요. 입력하지 않으면 보이지 않아요.</T>
      {lost.length > 0 && (
        <T tone="warn">저장하면 {lost.join(", ")} 인증이나 제출한 서류가 사라져요.</T>
      )}
      {error && <T tone="warn">{error}</T>}
      <Button
        disabled={busy || (!jobChanged && !educationChanged)}
        label="저장하기"
        onPress={save}
      />
    </Sheet>
  );
}
