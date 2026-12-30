import { Link, type Href } from "expo-router";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type TextProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export const colors = {
  accent: "#1F6B4F",
  ink: "#16181A",
  line: "#E4E4DE",
  muted: "#66696C",
  soft: "#F5F5F1",
  warn: "#B0324A",
};

type Tone = "accent" | "body" | "h1" | "h2" | "muted" | "strong" | "warn";

export function T({ style, tone = "body", ...props }: TextProps & { tone?: Tone }) {
  return (
    <Text
      accessibilityRole={tone === "h1" || tone === "h2" ? "header" : undefined}
      {...props}
      style={[styles.body, styles[tone], style]}
    />
  );
}

export function Button({
  disabled,
  label,
  light,
  onPress,
}: {
  disabled?: boolean;
  label: string;
  light?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      aria-disabled={!!disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        light && styles.buttonLight,
        disabled && styles.buttonDisabled,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          light && { color: colors.ink },
          disabled && { color: "#55585A" },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Chip({
  disabled,
  label,
  on,
  onPress,
}: {
  disabled?: boolean;
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      aria-disabled={!!disabled}
      aria-selected={on}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, on && styles.chipOn, disabled && { opacity: 0.5 }]}
    >
      <Text style={[styles.body, on && { color: "#FFF" }]}>{label}</Text>
    </Pressable>
  );
}

export function Check({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={on}
      onPress={onPress}
      style={styles.check}
    >
      <View
        style={[
          styles.checkBox,
          on && { backgroundColor: colors.accent, borderColor: colors.accent },
        ]}
      >
        {on && <Text style={{ color: "#FFF", fontWeight: "800" }}>✓</Text>}
      </View>
      <T style={{ flex: 1 }} tone="strong">
        {label}
      </T>
    </Pressable>
  );
}

export function Box({ children }: { children: ReactNode }) {
  return <View style={styles.box}>{children}</View>;
}

export function Bill({ rows }: { rows: Array<[string, string] | false> }) {
  return rows.map(
    (row) =>
      row && (
        <View key={row[0]} style={styles.between}>
          <T tone="muted">{row[0]}</T>
          <T style={{ fontVariant: ["tabular-nums"] }} tone="strong">
            {row[1]}
          </T>
        </View>
      )
  );
}

export function NavRow({ href, label, note }: { href: Href; label: string; note?: string }) {
  return (
    <Link asChild href={href}>
      <Pressable accessibilityRole="link" style={styles.navRow}>
        <View style={{ flex: 1 }}>
          <T tone="strong">{label}</T>
          {note && <T tone="muted">{note}</T>}
        </View>
        <T tone="muted">›</T>
      </Pressable>
    </Link>
  );
}

export function Screen({
  children,
  footer,
  onRefresh,
  refreshing = false,
  top = false,
}: {
  children: ReactNode;
  footer?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  top?: boolean;
}) {
  return (
    <SafeAreaView
      edges={[...(top ? (["top"] as const) : []), ...(footer ? (["bottom"] as const) : [])]}
      style={styles.screen}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh && <RefreshControl onRefresh={onRefresh} refreshing={refreshing} />
        }
      >
        {children}
      </ScrollView>
      {footer && <View style={styles.footer}>{footer}</View>}
    </SafeAreaView>
  );
}

/** Loading, error and empty states in one place. */
export function Status({
  empty,
  error,
  loading,
  onRetry,
}: {
  empty?: string | false;
  error: string | null;
  loading: boolean;
  onRetry: () => void;
}) {
  if (error)
    return (
      <View style={styles.status}>
        <T tone="warn">{error}</T>
        <Button label="다시 시도하기" light onPress={onRetry} />
      </View>
    );
  if (loading)
    return (
      <View style={styles.status}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  if (empty)
    return (
      <View style={styles.status}>
        <T tone="muted">{empty}</T>
      </View>
    );
  return null;
}

export function Sheet({
  children,
  onClose,
  open,
  title,
}: {
  children: ReactNode;
  onClose: () => void;
  open: boolean;
  title: string;
}) {
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={open}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel="닫기" onPress={onClose} style={StyleSheet.absoluteFill} />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.between}>
            <T tone="h2">{title}</T>
            <Pressable
              accessibilityLabel="닫기"
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={styles.close}
            >
              <T>✕</T>
            </Pressable>
          </View>
          <ScrollView
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={{ gap: 14, paddingVertical: 12 }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export const styles = StyleSheet.create({
  accent: { color: colors.accent, fontSize: 14, fontWeight: "700", lineHeight: 20 },
  backdrop: { backgroundColor: "rgba(22,24,26,0.48)", flex: 1, justifyContent: "flex-end" },
  between: { alignItems: "center", flexDirection: "row", gap: 12, justifyContent: "space-between" },
  body: { color: colors.ink, fontSize: 16, lineHeight: 24 },
  box: { borderColor: colors.line, borderRadius: 16, borderWidth: 1, gap: 8, padding: 16 },
  button: {
    alignItems: "center",
    backgroundColor: colors.ink,
    borderColor: colors.ink,
    borderRadius: 99,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 20,
  },
  buttonDisabled: { backgroundColor: "#D5D5CF", borderColor: "#D5D5CF" },
  buttonLight: { backgroundColor: "#FFF", borderColor: colors.line },
  buttonText: { color: "#FFF", fontSize: 16, fontWeight: "700" },
  check: { alignItems: "center", flexDirection: "row", gap: 10, minHeight: 44 },
  checkBox: {
    alignItems: "center",
    borderColor: "#A9ABA8",
    borderRadius: 6,
    borderWidth: 1.5,
    height: 24,
    justifyContent: "center",
    width: 24,
  },
  chip: {
    borderColor: colors.line,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  close: { alignItems: "center", height: 44, justifyContent: "center", width: 44 },
  content: { gap: 20, padding: 16, paddingBottom: 40 },
  footer: { borderTopColor: colors.line, borderTopWidth: 1, gap: 8, padding: 12 },
  h1: { fontSize: 28, fontWeight: "800", letterSpacing: -0.6, lineHeight: 36 },
  h2: { fontSize: 20, fontWeight: "800", letterSpacing: -0.4, lineHeight: 28 },
  input: {
    borderColor: colors.line,
    borderRadius: 12,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 16,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  navRow: {
    alignItems: "center",
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    flexDirection: "row",
    minHeight: 60,
    paddingVertical: 10,
  },
  screen: { backgroundColor: "#FFF", flex: 1 },
  sheet: {
    backgroundColor: "#FFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "86%",
    padding: 20,
  },
  status: { alignItems: "center", gap: 14, paddingVertical: 48 },
  strong: { fontWeight: "700" },
  warn: { color: colors.warn },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
