import test from "node:test";
import assert from "node:assert/strict";
import { cameraErrorMessage, getCameraStream } from "../client/src/lib/cameraAccess";

const err = (name: string, message = "") => Object.assign(new Error(message), { name });
const setGum = (fn: (c: any) => Promise<any>) => { Object.defineProperty(globalThis, "navigator", { value: { mediaDevices: { getUserMedia: fn } }, configurable: true }); };

test("maps the raw Chrome timeout to a clear message", () => {
  assert.match(cameraErrorMessage(err("NotReadableError", "Timeout starting video source")), /busy or not responding/);
  assert.match(cameraErrorMessage(err("NotAllowedError")), /blocked/);
  assert.match(cameraErrorMessage(err("NotFoundError")), /No camera/);
});

test("retries once with plain constraints after NotReadableError", async () => {
  const calls: any[] = [];
  setGum(async (c) => { calls.push(c); if (calls.length === 1) throw err("NotReadableError", "Timeout starting video source"); return { id: "stream" }; });
  const s = await getCameraStream({ video: { width: { ideal: 1280 } }, audio: false });
  assert.equal((s as any).id, "stream");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], { video: true, audio: false });
});

test("does not retry when permission is denied", async () => {
  let n = 0;
  setGum(async () => { n++; throw err("NotAllowedError"); });
  await assert.rejects(getCameraStream({ video: true }), /./);
  assert.equal(n, 1);
});

test("throws after the retry also fails", async () => {
  let n = 0;
  setGum(async () => { n++; throw err("NotReadableError", "Timeout starting video source"); });
  await assert.rejects(getCameraStream({ video: true }));
  assert.equal(n, 2);
});
