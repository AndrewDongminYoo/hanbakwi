import { JOB_GROUPS, type Gender } from "@hanbakwi/domain";
import { useRouter } from "expo-router";
import { useState } from "react";
import { TextInput, View } from "react-native";
import { Button, Chip, colors, Screen, styles, T } from "@/components/ui";
import { api, errorMessage, useSession } from "@/lib/session";

export default function Login() {
  const router = useRouter();
  const { signIn } = useSession();
  const [step, setStep] = useState<"code" | "identity" | "phone">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState("");
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState<Gender | null>(null);
  const [jobGroup, setJobGroup] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function next() {
    setBusy(true);
    setError(null);
    try {
      if (step === "phone") {
        setDemoCode((await api.requestCode(phone)).demoCode);
        setCode("");
        setStep("code");
        return;
      }
      const digits = birthDate.replace(/\D/g, "");
      const identity =
        step === "identity" && gender && jobGroup
          ? {
              birthDate: `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`,
              gender,
              jobGroup,
              name,
            }
          : undefined;
      const result = await api.verify(phone, code, identity);
      if (result.token) {
        await signIn(result.token);
        if (router.canGoBack()) router.back();
        else router.replace("/");
      } else setStep("identity");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const ready =
    step === "phone"
      ? phone.length > 0
      : step === "code"
        ? code.length === 6
        : !!(name.trim() && birthDate && gender && jobGroup);
  return (
    <Screen>
      <T tone="h1">{step === "identity" ? "처음 오셨네요" : "휴대폰 번호로 시작해요"}</T>
      {step === "phone" && (
        <TextInput
          accessibilityLabel="휴대폰 번호"
          autoComplete="tel"
          keyboardType="phone-pad"
          onChangeText={setPhone}
          placeholder="010-0000-0000"
          placeholderTextColor={colors.muted}
          style={styles.input}
          value={phone}
        />
      )}
      {step === "code" && (
        <>
          <T>
            데모라서 문자를 보내지 않아요. 인증번호는 <T tone="strong">{demoCode}</T>이에요.
          </T>
          <TextInput
            accessibilityLabel="인증번호 6자리"
            autoFocus
            keyboardType="number-pad"
            maxLength={6}
            onChangeText={setCode}
            placeholder="인증번호 6자리"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={code}
          />
        </>
      )}
      {step === "identity" && (
        <>
          <T tone="muted">
            본인인증을 대신하는 데모 화면이에요. 실제 정보 대신 예시를 입력해 주세요. 가입한 뒤에는
            바꿀 수 없어요.
          </T>
          <TextInput
            accessibilityLabel="이름"
            maxLength={20}
            onChangeText={setName}
            placeholder="이름"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={name}
          />
          <TextInput
            accessibilityLabel="생년월일 8자리"
            keyboardType="number-pad"
            maxLength={10}
            onChangeText={setBirthDate}
            placeholder="생년월일 8자리 (19950505)"
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={birthDate}
          />
          <View style={styles.wrap}>
            <Chip label="여성" on={gender === "female"} onPress={() => setGender("female")} />
            <Chip label="남성" on={gender === "male"} onPress={() => setGender("male")} />
          </View>
          <T tone="strong">직군</T>
          <View style={styles.wrap}>
            {JOB_GROUPS.map((j) => (
              <Chip key={j} label={j} on={jobGroup === j} onPress={() => setJobGroup(j)} />
            ))}
          </View>
        </>
      )}
      {error && <T tone="warn">{error}</T>}
      <Button
        disabled={!ready || busy}
        label={step === "phone" ? "인증번호 받기" : step === "code" ? "확인하기" : "가입하기"}
        onPress={next}
      />
      {step !== "phone" && (
        <Button
          label="번호 다시 입력하기"
          light
          onPress={() => {
            setStep("phone");
            setError(null);
          }}
        />
      )}
    </Screen>
  );
}
