/**
 * Clip render step: cut [start,end] from an uploaded source, center-crop to 9:16, burn captions.
 * Heavy work, so renders run strictly one at a time per process (runExclusive) to protect the web server.
 */
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

export type Word = { word: string; start: number; end: number };

const srtTime = (t: number) => {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/** SRT for the words inside [start,end], times shifted so the clip starts at 0. Short 3-4 word lines read well on vertical video. */
export function buildSrt(words: Word[], start: number, end: number, perLine = 4): string {
  const inside = words.filter(w => w.end > start && w.start < end && String(w.word || "").trim());
  const lines: string[] = [];
  for (let i = 0; i < inside.length; i += perLine) {
    const g = inside.slice(i, i + perLine);
    const s = Math.max(0, g[0].start - start), e = Math.min(end - start, g[g.length - 1].end - start);
    if (e <= s) continue;
    lines.push(`${lines.length + 1}\n${srtTime(s)} --> ${srtTime(e)}\n${g.map(w => String(w.word).trim()).join(" ").replace(/[\r\n]+/g, " ")}\n`);
  }
  return lines.join("\n");
}

export function buildFfmpegArgs(o: { src: string; out: string; start: number; end: number; vertical?: boolean; srtName?: string }): string[] {
  const vf: string[] = [];
  if (o.vertical !== false) vf.push("crop=trunc(ih*9/16/2)*2:ih", "scale=1080:1920");
  if (o.srtName) vf.push(`subtitles=${o.srtName}:force_style='Alignment=2,MarginV=180,FontSize=14,Outline=2,Bold=1'`);
  return ["-ss", String(o.start), "-i", o.src, "-t", String(o.end - o.start), ...(vf.length ? ["-vf", vf.join(",")] : []),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "-y", o.out];
}

function run(bin: string, args: string[], cwd?: string, timeoutMs = 10 * 60_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd });
    let err = ""; p.stderr.on("data", d => { err = (err + d).slice(-400); });
    const t = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("render timed out")); }, timeoutMs);
    p.on("error", e => { clearTimeout(t); reject(new Error(`ffmpeg could not start: ${e.message}`)); });
    p.on("close", code => { clearTimeout(t); code === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${err}`)); });
  });
}

let tail: Promise<unknown> = Promise.resolve();
export function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const next = tail.then(fn, fn);
  tail = next.catch(() => undefined);
  return next;
}

/** Renders one clip. Tries with burned-in captions; if this ffmpeg build can't (no libass), retries without and reports captions:false. */
export async function renderClip(o: { ffmpeg: string; src: string; outPath: string; start: number; end: number; words?: Word[]; vertical?: boolean }): Promise<{ captions: boolean }> {
  return runExclusive(async () => {
    fs.mkdirSync(path.dirname(o.outPath), { recursive: true });
    const srt = o.words?.length ? buildSrt(o.words, o.start, o.end) : "";
    if (srt) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clip-"));
      try {
        fs.writeFileSync(path.join(dir, "c.srt"), srt);
        await run(o.ffmpeg, buildFfmpegArgs({ ...o, out: o.outPath, srtName: "c.srt" }), dir);
        return { captions: true };
      } catch { /* fall through to a caption-less render */ }
      finally { fs.rmSync(dir, { recursive: true, force: true }); }
    }
    await run(o.ffmpeg, buildFfmpegArgs({ ...o, out: o.outPath }));
    return { captions: false };
  });
}
