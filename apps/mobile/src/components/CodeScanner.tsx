import { parseCheckInText } from "@hanbakwi/domain";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import { Button, T } from "./ui";

/** Mounted only while it is open, because it asks for the camera. */
export function CodeScanner({
  onCode,
  scheduleId,
}: {
  onCode: (code: string) => void;
  scheduleId: string;
}) {
  const [permission, request, refresh] = useCameraPermissions();
  const [broken, setBroken] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const last = useRef<string | null>(null);
  const undecided = permission !== null && !permission.granted && permission.canAskAgain;
  const asked = useRef(false);
  useEffect(() => {
    if (!undecided || asked.current) return;
    asked.current = true;
    request().catch(() => setBroken(true));
  }, [request, undecided]);

  // The member can allow the camera in the system settings and come back.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh().catch(() => setBroken(true));
    });
    return () => subscription.remove();
  }, [refresh]);

  function read(text: string) {
    // The camera reports the same code many times each second.
    if (text === last.current) return;
    last.current = text;
    const found = parseCheckInText(text);
    if (!found) setProblem("모임 체크인 코드가 아니에요.");
    else if (found.scheduleId !== scheduleId) setProblem("다른 모임의 코드예요.");
    else {
      setProblem(null);
      onCode(found.code);
    }
  }

  if (broken) return <T>카메라를 열지 못했어요. 창을 닫고 숫자를 입력해 주세요.</T>;
  if (!permission) return null;
  if (!permission.granted)
    return (
      <>
        <T>카메라를 쓸 수 없어요. 창을 닫고 숫자를 입력해도 체크인할 수 있어요.</T>
        {!permission.canAskAgain && Platform.OS !== "web" && (
          <Button label="설정에서 허용하기" light onPress={() => void Linking.openSettings()} />
        )}
      </>
    );
  return (
    <>
      <CameraView
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => read(data)}
        onMountError={() => setBroken(true)}
        style={{ borderRadius: 16, height: 320, overflow: "hidden" }}
      />
      <T tone="muted">현장 화면의 QR 코드를 비춰 주세요.</T>
      {problem && <T tone="warn">{problem}</T>}
    </>
  );
}
