import { UPLOAD_LIMIT } from "@hanbakwi/domain";
import {
  isSampleHash,
  networkError,
  readAnswer,
  uploadHeaders,
  uploadUrl,
  type Picked,
} from "./documents";

function chooseFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** For the browser preview. */
export async function pickSample(): Promise<Picked> {
  const file = await chooseFile();
  if (!file) return { kind: "canceled" };
  if (file.size > UPLOAD_LIMIT || !isSampleHash(await sha256(file))) return { kind: "other" };
  return {
    discard: () => undefined,
    kind: "sample",
    upload: (fact, onProgress) =>
      new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("POST", uploadUrl(fact));
        for (const [name, value] of Object.entries(uploadHeaders()))
          request.setRequestHeader(name, value);
        request.upload.onprogress = (e) => onProgress(e.loaded / e.total);
        request.onerror = () => reject(networkError());
        request.onload = () => {
          try {
            resolve(readAnswer(request.status, request.responseText));
          } catch (error) {
            reject(error);
          }
        };
        request.send(file);
      }),
  };
}
