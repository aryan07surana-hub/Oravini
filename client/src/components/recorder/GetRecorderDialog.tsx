import { useMemo, useState } from "react";
import { Download, Globe } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { RECORDER_STORE_URL, RECORDER_ZIP_URL, RECORDER_VERSION, OS_LABEL, OS_NOTES, detectOS, isChromium, type DesktopOS } from "@/lib/recorderExtension";

// "Get the Oravini recorder": OS-aware download + install guide for the Chrome extension (Mac and Windows, one build).
export default function GetRecorderDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  // Both OS options are always shown; the user agent only picks the default (Mac if it can't tell).
  const detected = useMemo(() => detectOS(), []);
  const [os, setOs] = useState<DesktopOS>(detected === "windows" ? "windows" : "mac");
  const chromium = useMemo(() => isChromium(), []);
  const notes = OS_NOTES[os];
  const steps = [
    "Download the zip with the button above.",
    notes.unzip,
    "In Chrome, open chrome://extensions (paste it into the address bar).",
    "Turn on Developer mode (top-right switch).",
    "Click Load unpacked and choose the unzipped folder. Pin the Oravini icon, then sign in from its popup.",
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white text-zinc-900 border-zinc-200" data-testid="get-recorder-dialog">
        <DialogHeader>
          <DialogTitle className="text-zinc-900">Get the Oravini recorder</DialogTitle>
          <DialogDescription className="text-zinc-600">
            A Chrome extension for Mac and Windows: record any tab, window or screen from one click and get your share link the moment you stop. It's a browser extension, not a desktop app.
          </DialogDescription>
        </DialogHeader>

        {!chromium && (
          <p className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800" data-testid="get-recorder-browser-note">
            You're not in Chrome. Open this page in Chrome (or Edge/Brave) on your computer to install it.
          </p>
        )}

        <div role="tablist" aria-label="Operating system" className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1">
          {(["mac", "windows"] as const).map((o) => (
            <button key={o} role="tab" aria-selected={os === o} data-testid={`get-recorder-tab-${o}`} onClick={() => setOs(o)}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${os === o ? "bg-white text-blue-700 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}>
              {OS_LABEL[o]}{detected === o && <span className="ml-1 text-[10px] font-medium text-zinc-400">(your computer)</span>}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {RECORDER_STORE_URL && (
            <a href={RECORDER_STORE_URL} target="_blank" rel="noopener noreferrer" data-testid="get-recorder-store"
              className="flex items-center justify-center gap-2 w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700">
              <Globe className="h-4 w-4" /> Add to Chrome (Web Store)
            </a>
          )}
          <a href={RECORDER_ZIP_URL} download data-testid="get-recorder-download"
            className={`flex items-center justify-center gap-2 w-full rounded-lg px-4 py-2.5 text-sm font-bold ${RECORDER_STORE_URL ? "border border-blue-600 text-blue-700 hover:bg-blue-50" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
            <Download className="h-4 w-4" /> Download for {OS_LABEL[os]} <span className="font-normal opacity-80">(v{RECORDER_VERSION}, .zip)</span>
          </a>
          {!RECORDER_STORE_URL && <p className="text-center text-[11px] text-zinc-500" data-testid="get-recorder-store-soon">Chrome Web Store listing: coming soon.</p>}
        </div>

        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-700" data-testid="get-recorder-steps">
          {steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        <p className="text-xs text-zinc-500">{notes.note}</p>
      </DialogContent>
    </Dialog>
  );
}
