import test from "node:test";
import assert from "node:assert/strict";
import { parseThankYouVideo } from "../client/src/config/thankYou";

test("thank-you video: unset or unsafe values give the empty state", () => {
  assert.equal(parseThankYouVideo(undefined), null);
  assert.equal(parseThankYouVideo(""), null);
  assert.equal(parseThankYouVideo("http://example.com/a.mp4"), null);
  assert.equal(parseThankYouVideo("javascript:alert(1)"), null);
  assert.equal(parseThankYouVideo("https://example.com/page"), null);
});

test("thank-you video: files, YouTube and Vimeo links are recognised", () => {
  assert.deepEqual(parseThankYouVideo("https://cdn.example.com/thanks.mp4"), { kind: "file", src: "https://cdn.example.com/thanks.mp4" });
  assert.deepEqual(parseThankYouVideo("https://youtu.be/abc123"), { kind: "embed", src: "https://www.youtube-nocookie.com/embed/abc123" });
  assert.deepEqual(parseThankYouVideo("https://www.youtube.com/watch?v=abc123"), { kind: "embed", src: "https://www.youtube-nocookie.com/embed/abc123" });
  assert.deepEqual(parseThankYouVideo("https://vimeo.com/123456"), { kind: "embed", src: "https://player.vimeo.com/video/123456" });
});
