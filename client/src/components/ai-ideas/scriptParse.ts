// Pure helpers that turn the markdown a script writer streams back into
// Hook / Body / Call-to-action groups. Safe to call on a half-finished stream.

export type ScriptGroupKey = "hook" | "body" | "cta" | "extras";

export interface ScriptSection {
  heading: string;
  time?: string;
  lines: string[];
}

export type ParsedScript = Record<ScriptGroupKey, ScriptSection[]>;

export const GROUP_LABEL: Record<ScriptGroupKey, string> = {
  hook: "Hook",
  body: "Body",
  cta: "Call to action",
  extras: "Extras",
};

export function classifyHeading(heading: string): ScriptGroupKey {
  const h = heading.toLowerCase();
  if (/caption|audio|hashtag|music|sound/.test(h)) return "extras";
  if (/call to action|\bcta\b|conclusion|end screen|last slide|final/.test(h)) return "cta";
  if (/hook|cover|opener|frame 1\b|slide 1\b/.test(h)) return "hook";
  return "body";
}

const TIME_RE = /\(([^)]*(?:\d:\d\d|\d\s*s\b)[^)]*)\)/i;

function splitHeading(raw: string): { heading: string; time?: string } {
  const m = raw.match(TIME_RE);
  if (!m) return { heading: raw.trim() };
  return { heading: raw.replace(TIME_RE, "").replace(/\s+[-–—:]\s*$/, "").trim(), time: m[1].trim() };
}

export function parseScript(text: string): ParsedScript {
  const out: ParsedScript = { hook: [], body: [], cta: [], extras: [] };
  let group: ScriptGroupKey = "hook";
  let cur: ScriptSection | null = null;
  let started = false;

  const push = (key: ScriptGroupKey, s: ScriptSection) => { out[key].push(s); cur = s; };

  for (const line of text.replace(/\r/g, "").split("\n")) {
    const m = line.match(/^(#{2,3})\s+(.*)$/);
    if (m) {
      started = true;
      const { heading, time } = splitHeading(m[2]);
      const isH2 = m[1].length === 2;
      if (isH2) group = classifyHeading(heading);
      // H2s that just name the group ("HOOK", "BODY", "CALL TO ACTION") are the group label; H3 beats inherit the group.
      const generic = isH2 && /^(hook|body|call to action|cta)\s*$/i.test(heading);
      push(group, { heading: generic ? "" : heading, time, lines: [] });
      continue;
    }
    if (!started) {
      if (!line.trim()) continue;
      started = true;
      push("hook", { heading: "", lines: [] });
    }
    (cur as ScriptSection | null)?.lines.push(line);
  }

  for (const k of Object.keys(out) as ScriptGroupKey[]) {
    out[k] = out[k]
      .map((s) => ({ ...s, lines: trimBlank(s.lines) }))
      .filter((s) => s.lines.length > 0);
  }
  return out;
}

function trimBlank(lines: string[]): string[] {
  let a = 0, b = lines.length;
  while (a < b && !lines[a].trim()) a++;
  while (b > a && !lines[b - 1].trim()) b--;
  return lines.slice(a, b);
}

const LABEL_RE = /^(on-?screen text|text on screen|say|spoken words|shot|visual notes?|visual suggestion|visual|b-?roll|delivery|interactive element|main text|supporting line|headline text[^:]*|subheading[^:]*|sub text)\s*:\s*(.*)$/i;

export function parseLabeledLine(line: string): { label: string; value: string } | null {
  const m = line.replace(/^\s*[-*]\s+/, "").replace(/\*\*/g, "").match(LABEL_RE);
  return m ? { label: m[1].replace(/\s+/g, " "), value: m[2].trim() } : null;
}

/** Group lines into tweets: "1/ text", "2. text", with unnumbered lines joined to the previous tweet. */
export function parseTweets(lines: string[]): { n: number | null; text: string }[] {
  const tweets: { n: number | null; text: string }[] = [];
  for (const line of lines) {
    const m = line.match(/^\s*(\d+)\s*(?:\/|\.|\))\s*(.*)$/);
    if (m) tweets.push({ n: Number(m[1]), text: m[2].trim() });
    else if (!line.trim()) continue;
    else if (tweets.length) tweets[tweets.length - 1].text += "\n" + line.trim();
    else tweets.push({ n: null, text: line.trim() });
  }
  return tweets;
}

export function sectionsText(sections: ScriptSection[]): string {
  return sections.map((s) => s.lines.join("\n").trim()).filter(Boolean).join("\n\n");
}

/** Clean text for "Copy full …": LinkedIn = ready-to-post, Twitter = tweets separated by blank lines. */
export function fullCopyText(raw: string, platform: string): string {
  const p = parseScript(raw);
  if (platform === "linkedin") {
    return [p.hook, p.body, p.cta, p.extras].map(sectionsText).filter(Boolean).join("\n\n");
  }
  if (platform === "twitter") {
    const lines = [...p.hook, ...p.body, ...p.cta].flatMap((s) => s.lines);
    return parseTweets(lines).map((t) => t.text).join("\n\n");
  }
  return raw.trim();
}
