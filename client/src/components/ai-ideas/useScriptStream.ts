import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/queryClient";

export type ScriptStatus = "idle" | "streaming" | "done" | "error";

/**
 * Streams POST /api/ai/full-script (SSE, `stream: true`) into component state.
 * Tokens are buffered and flushed once per animation frame so a fast model
 * can't force a React render per token.
 */
export function useScriptStream() {
  const [text, setText] = useState("");
  const [status, setStatus] = useState<ScriptStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const bufRef = useRef("");
  const rafRef = useRef<number | null>(null);

  const flush = useCallback(() => {
    rafRef.current = null;
    if (!bufRef.current) return;
    const chunk = bufRef.current;
    bufRef.current = "";
    setText((t) => t + chunk);
  }, []);

  useEffect(() => () => {
    abortRef.current?.abort();
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
  }, []);

  const start = useCallback(async (body: Record<string, unknown>) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    bufRef.current = "";
    setText("");
    setError(null);
    setStatus("streaming");
    try {
      const res = await fetch("/api/ai/full-script", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        credentials: "include",
        body: JSON.stringify({ ...body, stream: true }),
        signal: ac.signal,
      });
      if (!res.ok) {
        const raw = (await res.text()) || res.statusText;
        let data: any; let message = raw;
        try { data = JSON.parse(raw); message = data.message || raw; } catch { /* plain text */ }
        if (res.status === 402 && data?.insufficientCredits) {
          window.dispatchEvent(new CustomEvent("oravini:credits-exhausted", { detail: data }));
        }
        throw new ApiError(message, res.status, data);
      }
      const ctype = res.headers.get("content-type") || "";
      if (!ctype.includes("text/event-stream")) {
        // Older server build: plain JSON { script }
        const data: any = await res.json();
        setText(data?.script || "");
        setStatus("done");
        return;
      }
      if (!res.body) throw new Error("No stream");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let failed: string | null = null;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const ev = JSON.parse(line.slice(6));
            if (ev.t) {
              bufRef.current += ev.t;
              if (rafRef.current == null) rafRef.current = requestAnimationFrame(flush);
            } else if (ev.error) failed = ev.error;
          } catch { /* ignore malformed chunk */ }
        }
      }
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      flush();
      if (failed) { setError(failed); setStatus("error"); } else setStatus("done");
    } catch (e: any) {
      if (e?.name === "AbortError") return;
      setError(e?.message || "Script generation failed");
      setStatus("error");
      throw e;
    }
  }, [flush]);

  return { text, status, error, start };
}
