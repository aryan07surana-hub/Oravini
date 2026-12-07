import { useEffect, useState } from "react";
import { Chrome, X } from "lucide-react";
import { EXTENSION_STORE_URL, EXTENSION_DETECT_ATTR } from "@/lib/extensionConfig";

const DISMISS_KEY = "oravini-ext-prompt-dismissed";

// Asks desktop Chrome/Edge users who open the recorder to install the extension. Hidden once the extension is detected.
export default function InstallExtensionBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    const chromium = /Chrome\//.test(ua) && !/Mobile|Android/.test(ua);
    if (!chromium || localStorage.getItem(DISMISS_KEY)) return;
    // The extension's content script sets the attribute at document_idle, so give it a moment.
    const t = setTimeout(() => { if (!document.documentElement.hasAttribute(EXTENSION_DETECT_ATTR)) setShow(true); }, 1500);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  const dismiss = () => { localStorage.setItem(DISMISS_KEY, "1"); setShow(false); };
  return (
    <div className="mx-auto max-w-5xl px-4 pt-4" data-testid="install-extension-banner">
      <div className="flex items-center gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm text-white">
        <Chrome className="h-5 w-5 shrink-0 text-blue-400" />
        <div className="flex-1">
          <p className="font-semibold">Record from any tab with the Oravini Chrome extension</p>
          <p className="text-white/60">One click from any page, link copied the second you stop.</p>
        </div>
        {EXTENSION_STORE_URL ? (
          <a href={EXTENSION_STORE_URL} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-blue-600 px-3 py-1.5 font-semibold hover:bg-blue-500" data-testid="install-extension-link">Add to Chrome</a>
        ) : (
          <span className="rounded-lg bg-white/10 px-3 py-1.5 text-white/70" data-testid="install-extension-soon">Coming soon</span>
        )}
        <button onClick={dismiss} aria-label="Dismiss" className="text-white/50 hover:text-white"><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
