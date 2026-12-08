// Small, dependency-free Markdown renderer for coach answers. Builds React nodes only (never raw HTML),
// so model output cannot inject markup. Links are limited to http(s). Safe to call on partial (streaming) text.
import React, { Fragment, useState, type ReactNode } from "react"; // React in scope: tests render with the classic JSX runtime
import { Check, Copy } from "lucide-react";

const SAFE_URL = /^https?:\/\/[^\s<>"']+$/i;

export function renderInline(text: string, key = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)|(?<![*\w])\*[^*\n]+\*(?![*\w]))/g;
  let last = 0, n = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0], k = `${key}-${n++}`;
    if (t.startsWith("**")) out.push(<strong key={k} className="font-semibold text-slate-900">{renderInline(t.slice(2, -2), k)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-slate-800">{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) {
      const lm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t)!;
      out.push(SAFE_URL.test(lm[2])
        ? <a key={k} href={lm[2]} target="_blank" rel="noopener noreferrer nofollow" className="text-[#2e78ef] underline underline-offset-2">{lm[1]}</a>
        : <Fragment key={k}>{lm[1]}</Fragment>);
    } else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="my-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-1 text-[11px] text-slate-500">
        <span>{lang || "text"}</span>
        <button type="button" data-testid="button-copy-code" aria-label={done ? "Copied" : "Copy code"} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white hover:text-slate-800"
          onClick={async () => { try { await navigator.clipboard.writeText(code); setDone(true); setTimeout(() => setDone(false), 1600); } catch { /* clipboard blocked */ } }}>
          {done ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}{done ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[13px] leading-relaxed text-slate-800"><code>{code}</code></pre>
    </div>
  );
}

export function renderMarkdown(src: string): ReactNode[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const nodes: ReactNode[] = [];
  let i = 0, k = 0;
  const isBlockStart = (l: string) => /^(#{1,4}\s|```|>\s?|\s*[-*•]\s+|\s*\d+[.)]\s+|---+\s*$)/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const fence = /^```(\w*)\s*$/.exec(line);
    if (fence) {
      const buf: string[] = []; i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) buf.push(lines[i++]);
      i++; // closing fence; if streaming and not closed yet, the open block simply renders as-is
      nodes.push(<CodeBlock key={k++} code={buf.join("\n")} lang={fence[1]} />);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const cls = h[1].length <= 2 ? "mt-3 mb-1 text-base font-semibold text-slate-900" : "mt-2 mb-1 text-sm font-semibold text-slate-900";
      nodes.push(<div key={k++} role="heading" aria-level={h[1].length + 1} className={cls}>{renderInline(h[2], `h${k}`)}</div>);
      i++; continue;
    }
    if (/^---+\s*$/.test(line)) { nodes.push(<hr key={k++} className="my-3 border-slate-200" />); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      nodes.push(<blockquote key={k++} className="my-2 border-l-4 border-[#2e78ef]/40 pl-3 text-slate-600">{renderInline(buf.join(" "), `q${k}`)}</blockquote>);
      continue;
    }
    const ul = /^\s*[-*•]\s+/.test(line), ol = /^\s*\d+[.)]\s+/.test(line);
    if (ul || ol) {
      const re = ul ? /^\s*[-*•]\s+/ : /^\s*\d+[.)]\s+/;
      const items: string[] = [];
      while (i < lines.length && re.test(lines[i])) {
        let t = lines[i++].replace(re, "");
        while (i < lines.length && lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && !re.test(lines[i])) t += " " + lines[i++].trim();
        items.push(t);
      }
      const Tag = ul ? "ul" : "ol";
      nodes.push(<Tag key={k++} className={`my-2 space-y-1 pl-5 ${ul ? "list-disc" : "list-decimal"} marker:text-slate-400`}>{items.map((t, j) => <li key={j}>{renderInline(t, `l${k}-${j}`)}</li>)}</Tag>);
      continue;
    }
    const buf: string[] = [line]; i++;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) buf.push(lines[i++]);
    nodes.push(<p key={k++} className="my-1.5 whitespace-pre-wrap break-words">{renderInline(buf.join("\n"), `p${k}`)}</p>);
  }
  return nodes;
}
