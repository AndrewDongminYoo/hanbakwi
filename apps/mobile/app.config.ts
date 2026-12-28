import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Adds the push settings to `app.json`. Every value is optional: without them
 * the app builds and runs, and only push is missing. iOS needs a paid team to
 * sign the push entitlement, so that one is on only when `IOS_PUSH` is 1.
 */
export default function config({ config: base }: ConfigContext): ExpoConfig {
  const {
    EAS_PROJECT_ID: projectId,
    GOOGLE_SERVICES_FILE: googleServicesFile,
    IOS_PUSH,
  } = process.env;
  return {
    ...base,
    android: { ...base.android, ...(googleServicesFile && { googleServicesFile }) },
    extra: { ...base.extra, ...(projectId && { eas: { projectId } }) },
    name: base.name ?? "",
    plugins: [
      ...(base.plugins ?? []),
      ["expo-notifications", { enableRemoteNotifications: IOS_PUSH === "1" }],
    ],
    slug: base.slug ?? "",
  };
}
