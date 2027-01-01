import { UPLOAD_LIMIT } from "@hanbakwi/domain";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import {
  isSampleHash,
  networkError,
  readAnswer,
  uploadHeaders,
  uploadUrl,
  type Picked,
} from "./documents";

function remove(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // The system empties the cache later.
  }
}

/** Opens the file chooser of the phone. */
export async function pickSample(): Promise<Picked> {
  const { canceled, result: picked } = await File.pickFileAsync({ mimeTypes: "image/png" });
  if (canceled) return { kind: "canceled" };
  // The own copy is checked and uploaded, because the picked file can change before a second try.
  const copy = new File(Paths.cache, `document-${Date.now()}.png`);
  const discard = () => remove(copy);
  let sample = false;
  try {
    if (picked.size <= UPLOAD_LIMIT) {
      await picked.copy(copy);
      sample = isSampleHash(await copy.digest("SHA-256"));
    }
  } finally {
    // iOS gives a copy. Android gives the original file of the member, which must stay.
    if (Platform.OS === "ios") remove(picked);
    if (!sample) discard();
  }
  if (!sample) return { kind: "other" };
  return {
    discard,
    kind: "sample",
    async upload(fact, onProgress) {
      const answer = await copy
        .upload(uploadUrl(fact), {
          headers: uploadHeaders(),
          onProgress: ({ bytesSent, totalBytes }) => {
            if (totalBytes > 0) onProgress(Math.min(1, bytesSent / totalBytes));
          },
          sessionType: "foreground",
        })
        .catch(() => {
          throw networkError();
        });
      return readAnswer(answer.status, answer.body);
    },
  };
}
