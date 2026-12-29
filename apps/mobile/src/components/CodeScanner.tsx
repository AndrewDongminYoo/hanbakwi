import { CameraView, useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import { Button, T } from "./ui";

/** Mounted only while it is open, because it asks for the camera. */
export function CodeScanner({
  fallback,
  hint,
  read,
}: {
  /** What to do without a camera. */
  fallback: string;
  hint: string;
  /** Returns why the code is refused, or null when it is accepted. */
  read: (text: string) => string | null;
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

  function scanned(text: string) {
    // The camera reports the same code many times each second.
    if (text === last.current) return;
    last.current = text;
    setProblem(read(text));
  }

  if (broken) return <T>카메라를 열지 못했어요. {fallback}</T>;
  if (!permission) return null;
  if (!permission.granted)
    return (
      <>
        <T>카메라를 쓸 수 없어요. {fallback}</T>
        {!permission.canAskAgain && Platform.OS !== "web" && (
          <Button label="설정에서 허용하기" light onPress={() => void Linking.openSettings()} />
        )}
      </>
    );
  return (
    <>
      <CameraView
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => scanned(data)}
        onMountError={() => setBroken(true)}
        style={{ borderRadius: 16, height: 320, overflow: "hidden" }}
      />
      <T tone="muted">{hint}</T>
      {problem && <T tone="warn">{problem}</T>}
    </>
  );
}
