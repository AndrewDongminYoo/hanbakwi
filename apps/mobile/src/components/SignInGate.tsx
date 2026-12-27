import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useSession } from "@/lib/session";
import { Button, Screen, T } from "./ui";

/** Shows the children only to signed-in members. */
export function SignInGate({
  children,
  title,
  top = false,
}: {
  children: ReactNode;
  title: string;
  top?: boolean;
}) {
  const { me } = useSession();
  const router = useRouter();
  if (me) return children;
  return (
    <Screen top={top}>
      {top && <T tone="h1">{title}</T>}
      <T>로그인하면 볼 수 있어요.</T>
      <Button label="로그인하기" onPress={() => router.push("/login")} />
    </Screen>
  );
}
