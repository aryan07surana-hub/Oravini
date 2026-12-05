// Camera access with a clear error message, one automatic retry, and a simple-constraints fallback.
// Chrome reports a camera that another app/tab holds, or that hangs while opening, as
// NotReadableError / "Timeout starting video source". That raw text means nothing to users.

export function cameraErrorMessage(err: any): string {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Camera access is blocked. Allow the camera in your browser's address bar, then try again.";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No camera found. Plug one in or choose Screen only.";
  if (name === "NotReadableError" || name === "AbortError" || /timeout starting video source/i.test(err?.message || "")) {
    return "Your camera is busy or not responding. Close other apps or tabs using it (Zoom, Meet, Teams, Photo Booth), or unplug and replug it, then try again.";
  }
  if (name === "OverconstrainedError") return "Your camera doesn't support the requested quality. Try again.";
  return err?.message || "Could not start the camera.";
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Tries the requested constraints, then once more after a short pause with plain `{ video: true }`. Throws the last error. */
export async function getCameraStream(constraints: MediaStreamConstraints): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(constraints);
  } catch (first: any) {
    const retryable = ["NotReadableError", "AbortError", "OverconstrainedError"].includes(first?.name) || /timeout starting video source/i.test(first?.message || "");
    if (!retryable) throw first;
    await wait(600);
    return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }
}
