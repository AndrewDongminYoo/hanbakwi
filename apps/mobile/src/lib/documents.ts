import { ApiError, SAMPLES, type Fact, type MyChecks } from "@hanbakwi/domain";
import { apiAddress, apiToken } from "./session";

export type Picked =
  | { kind: "canceled" }
  /** Not a sample. Nothing was sent, and no copy is left. */
  | { kind: "other" }
  | {
      /** Deletes the copy that the system made for the app. */
      discard: () => void;
      kind: "sample";
      /** Can run again after a failure. `part` goes from 0 to 1. */
      upload: (fact: Fact, onProgress: (part: number) => void) => Promise<MyChecks>;
    };

/** This check only stops mistakes. The server compares the file again. */
export const isSampleHash = (sha256: string) => SAMPLES.some((s) => s.sha256 === sha256);

export const uploadUrl = (fact: Fact) => `${apiAddress}/api/checks/${fact}/file`;
export const uploadHeaders = () => ({
  authorization: `Bearer ${apiToken() ?? ""}`,
  "content-type": "application/octet-stream",
});

export const networkError = () =>
  new ApiError(0, "network", "서류를 보내지 못했어요. 연결을 확인하고 다시 올려 주세요.");

/** The upload does not use the client of the API, because only it reports the progress. */
export function readAnswer(status: number, body: string): MyChecks {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw networkError();
  }
  if (status === 200) return data as MyChecks;
  const { code, message } = data as { code?: string; message?: string };
  throw new ApiError(status, code ?? "unknown", message ?? "서류를 보내지 못했어요.");
}

export const samplesUrl = `${apiAddress}/samples`;

/**
 * Reads an own document into memory. An image with an address would stay in the
 * disk cache of Android after the server deleted it.
 */
export async function loadDocument(id: string): Promise<string> {
  const response = await fetch(`${apiAddress}/api/checks/files/${id}`, {
    headers: { authorization: `Bearer ${apiToken() ?? ""}` },
  }).catch(() => null);
  if (!response) throw networkError();
  if (!response.ok) throw new ApiError(response.status, "notFound", "서류를 찾을 수 없어요.");
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(networkError());
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}
