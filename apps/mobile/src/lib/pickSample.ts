import { UPLOAD_LIMIT } from "@hanbakwi/domain";
import { File } from "expo-file-system";
import { Platform } from "react-native";
import {
  isSampleHash,
  networkError,
  readAnswer,
  uploadHeaders,
  uploadUrl,
  type Picked,
} from "./documents";

/** Opens the file chooser of the phone. */
export async function pickSample(): Promise<Picked> {
  const { canceled, result: file } = await File.pickFileAsync({ mimeTypes: "image/png" });
  if (canceled) return { kind: "canceled" };
  const discard = () => {
    // iOS gives a copy. Android gives the original file of the member, which must stay.
    if (Platform.OS !== "ios") return;
    try {
      file.delete();
    } catch {
      // The system removes its temporary files later.
    }
  };
  let sample = false;
  try {
    sample = file.size <= UPLOAD_LIMIT && isSampleHash(await file.digest("SHA-256"));
  } finally {
    if (!sample) discard();
  }
  if (!sample) return { kind: "other" };
  return {
    discard,
    kind: "sample",
    async upload(fact, onProgress) {
      const answer = await file
        .upload(uploadUrl(fact), {
          headers: uploadHeaders(),
          onProgress: ({ bytesSent, totalBytes }) => {
            // Android does not always know the size of a file.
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
