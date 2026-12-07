import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_THANK_YOU_VIDEO, parseThankYouVideo, resolveThankYouVideo } from "../client/src/config/thankYou";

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

test("thank-you video: plays the bundled clip by default and honours a valid override", () => {
  assert.equal(resolveThankYouVideo(undefined), DEFAULT_THANK_YOU_VIDEO);
  assert.equal(resolveThankYouVideo("http://insecure.example/a.mp4"), DEFAULT_THANK_YOU_VIDEO);
  assert.deepEqual(resolveThankYouVideo("https://cdn.example.com/other.mp4"), { kind: "file", src: "https://cdn.example.com/other.mp4" });
  assert.deepEqual(DEFAULT_THANK_YOU_VIDEO, { kind: "file", src: "/oravini-thankyou.mp4", poster: "/oravini-thankyou-poster.jpg" });
});
