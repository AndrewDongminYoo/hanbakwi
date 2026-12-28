import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Adds the push settings to `app.json`. Both values are optional: without them
 * the app builds and runs, and only push is missing.
 */
export default function config({ config: base }: ConfigContext): ExpoConfig {
  const { EAS_PROJECT_ID: projectId, GOOGLE_SERVICES_FILE: googleServicesFile } = process.env;
  return {
    ...base,
    android: { ...base.android, ...(googleServicesFile && { googleServicesFile }) },
    extra: { ...base.extra, ...(projectId && { eas: { projectId } }) },
    name: base.name ?? "",
    plugins: [...(base.plugins ?? []), "expo-notifications"],
    slug: base.slug ?? "",
  };
}
