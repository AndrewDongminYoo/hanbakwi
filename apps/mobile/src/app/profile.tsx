import {
  cleanProfile,
  PROFILE_LIMITS,
  profileError,
  profileLength,
  toProfileCard,
  type Me,
  type Profile,
} from "@hanbakwi/domain";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { ProfileCard } from "@/components/ProfileCard";
import { SignInGate } from "@/components/SignInGate";
import { Button, colors, Screen, Sheet, Status, styles, T } from "@/components/ui";
import { api, errorMessage, useSession } from "@/lib/session";
import { useLoad } from "@/lib/useLoad";

export default function ProfileScreen() {
  const { me } = useSession();
  return (
    <SignInGate title="내 프로필">
      {/* Another member can sign in while this screen is open, and must not get this text. */}
      <Loader key={me?.id} />
    </SignInGate>
  );
}

function Loader() {
  const { me } = useSession();
  const { data, error, reload } = useLoad(api.profile);
  if (!me) return null;
  // The form keeps its own text, so a later reload cannot replace what the member typed.
  if (data) return <Form initial={data} me={me} />;
  return (
    <Screen>
      <Status error={error} loading onRetry={reload} />
    </Screen>
  );
}

function Form({ initial, me }: { initial: Profile; me: Me }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const problem = profileError(draft, me.name);
  const next = cleanProfile(draft);
  const changed = next.introduction !== saved.introduction || next.idealType !== saved.idealType;

  function edit(part: keyof Profile, text: string) {
    setDraft((d) => ({ ...d, [part]: text }));
    setError(null);
    setDone(false);
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      setSaved(await api.saveProfile(next));
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <>
          {(problem ?? error) && (
            <T accessibilityLiveRegion="polite" tone="warn">
              {problem ?? error}
            </T>
          )}
          {done && !changed && (
            <T accessibilityLiveRegion="polite" tone="accent">
              저장했어요.
            </T>
          )}
          <Button label="미리보기" light onPress={() => setPreview(true)} />
          <Button disabled={busy || !changed || !!problem} label="저장하기" onPress={save} />
        </>
      }
    >
      <T>
        모임에서 마주 앉은 분에게 보여 줄 내용이에요. 이름과 연락처는 쓰지 말아 주세요. 모두 지우고
        저장하면 프로필이 삭제돼요.
      </T>
      <Field
        label="자기소개"
        limit={PROFILE_LIMITS.introduction}
        onChange={(text) => edit("introduction", text)}
        placeholder="요즘 즐겨 하는 일이나 좋아하는 것을 적어 주세요."
        value={draft.introduction}
      />
      <Field
        label="이상형"
        limit={PROFILE_LIMITS.idealType}
        onChange={(text) => edit("idealType", text)}
        placeholder="어떤 분과 잘 맞는지 적어 주세요."
        value={draft.idealType}
      />
      <Sheet onClose={() => setPreview(false)} open={preview} title="상대에게는 이렇게 보여요">
        <ProfileCard card={toProfileCard(me, next)} />
      </Sheet>
    </Screen>
  );
}

function Field({
  label,
  limit,
  onChange,
  placeholder,
  value,
}: {
  label: string;
  limit: number;
  onChange: (text: string) => void;
  placeholder: string;
  value: string;
}) {
  const length = profileLength(value);
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.between}>
        <T tone="strong">{label}</T>
        <T style={length > limit && { color: colors.warn }} tone="muted">
          {length}/{limit}
        </T>
      </View>
      <TextInput
        accessibilityLabel={label}
        multiline
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.input, { minHeight: 120, paddingVertical: 12, textAlignVertical: "top" }]}
        value={value}
      />
    </View>
  );
}
