import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hostedEmbedUrl, parseHostedVideoId, funnelVideoEmbedSrc, filterHostedVideos, formatVideoDuration,
} from "../shared/funnelVideo";

test("hostedEmbedUrl builds /embed/:id and trims trailing slashes", () => {
  assert.equal(hostedEmbedUrl("https://oravini.com", "abc-123"), "https://oravini.com/embed/abc-123");
  assert.equal(hostedEmbedUrl("https://oravini.com/", "abc"), "https://oravini.com/embed/abc");
});

test("parseHostedVideoId reads absolute and relative embed links, rejects others", () => {
  assert.equal(parseHostedVideoId("https://oravini.com/embed/abc-123"), "abc-123");
  assert.equal(parseHostedVideoId("/embed/abc_1?x=1"), "abc_1");
  assert.equal(parseHostedVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(parseHostedVideoId(""), null);
  assert.equal(parseHostedVideoId(undefined), null);
});

test("round trip: picked hosted video is recognised as selected", () => {
  assert.equal(parseHostedVideoId(hostedEmbedUrl("https://x.test", "id-9")), "id-9");
});

test("funnelVideoEmbedSrc handles YouTube, Vimeo, hosted and empty", () => {
  assert.equal(funnelVideoEmbedSrc("https://youtu.be/dQw4w9WgXcQ"), "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1");
  assert.equal(funnelVideoEmbedSrc("https://youtu.be/dQw4w9WgXcQ", { youtubeParams: "rel=0" }), "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0");
  assert.equal(funnelVideoEmbedSrc("https://vimeo.com/12345"), "https://player.vimeo.com/video/12345");
  assert.equal(funnelVideoEmbedSrc("https://oravini.com/embed/abc"), "https://oravini.com/embed/abc");
  assert.equal(funnelVideoEmbedSrc("  "), "");
});

test("filterHostedVideos and formatVideoDuration", () => {
  const v = [{ title: "Launch VSL" }, { title: "Webinar replay" }, { title: null }];
  assert.equal(filterHostedVideos(v, "vsl").length, 1);
  assert.equal(filterHostedVideos(v, "  ").length, 3);
  assert.equal(formatVideoDuration(125), "2:05");
  assert.equal(formatVideoDuration(null), "");
});
