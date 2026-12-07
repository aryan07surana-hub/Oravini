// Single place for the "Get the Oravini recorder" (Chrome extension) install panel.
// It is a Chrome extension that works on Mac and Windows - NOT a native desktop app.

// Set to the Chrome Web Store listing once published, e.g.
// "https://chromewebstore.google.com/detail/oravini-screen-recorder/<id>".
// While empty the panel offers the manual download and shows "Web Store: coming soon".
export const RECORDER_STORE_URL = "";

// Current build, served from client/public/downloads. Refresh with `npm run build:web` in /extension.
export const RECORDER_ZIP_URL = "/downloads/oravini-recorder.zip";
export const RECORDER_VERSION = "1.0.0";

export type DesktopOS = "mac" | "windows" | "other";

export function detectOS(ua: string = typeof navigator !== "undefined" ? navigator.userAgent : ""): DesktopOS {
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return "other";
  if (/Windows/i.test(ua)) return "windows";
  if (/Macintosh|Mac OS X/i.test(ua)) return "mac";
  return "other";
}

// Chrome and other Chromium browsers (Edge, Brave) can load the extension; Firefox/Safari cannot.
export function isChromium(ua: string = typeof navigator !== "undefined" ? navigator.userAgent : ""): boolean {
  return /Chrome\//.test(ua) && !/Mobile|Android/i.test(ua);
}

export const OS_LABEL: Record<DesktopOS, string> = { mac: "Mac", windows: "Windows", other: "desktop" };

// OS-specific wording for the unzip step and any gotchas.
export const OS_NOTES: Record<DesktopOS, { unzip: string; note: string }> = {
  mac: {
    unzip: "Double-click the downloaded zip in Finder to unzip it. Move the unzipped “oravini-recorder” folder somewhere permanent, such as Documents.",
    note: "On Mac, Chrome keeps loading the extension from that folder, so don't delete it or leave it in Downloads.",
  },
  windows: {
    unzip: "Right-click the downloaded zip, choose “Extract All…”, and extract it to a permanent folder such as Documents.",
    note: "On Windows, Chrome keeps loading the extension from that folder, so don't delete it. Extract first: Chrome can't load straight from the zip.",
  },
  other: {
    unzip: "Unzip the downloaded file into a permanent folder.",
    note: "The recorder is a Chrome extension for Chrome on Mac and Windows; other systems aren't officially supported yet.",
  },
};
