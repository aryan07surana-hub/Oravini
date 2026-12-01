// Print/PDF export of an Instagram content analysis, including the mind map (same approach as the YouTube export).
import { buildMindMapSVGString } from "@/components/MindMap";

const esc = (s: unknown = "") => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const paras = (s: unknown) => String(s || "").split("\n").filter(Boolean).map(p => `<p>${esc(p)}</p>`).join("");
const COLORS = ["#4A7CF7", "#F7A94A", "#4AC88E", "#EF4F7A", "#A14AF7", "#4ADAF7"];

export function buildIgAnalysisHtml(result: any): string {
  const mm = result.mindmap?.branches?.length ? result.mindmap : null;
  const svg = mm ? buildMindMapSVGString(mm) : "";
  const posts = (result.postByPost || []).map((p: any, i: number) => `
    <div class="post"><h3>Post ${i + 1}: ${esc(p.title)} <span class="tag">${esc(p.contentType)}</span></h3>
      ${paras(p.captionAnalysis)}${paras(p.engagementInsight)}
      <ul>${(p.keyPoints || []).map((k: string) => `<li>${esc(k)}</li>`).join("")}</ul></div>`).join("");
  const mindmap = svg ? `
    <div style="page-break-before:always">
      <h2>Mind Map <span class="tag">${mm.branches.length} branches</span></h2>
      <div class="mm" style="background:#060d22;border-radius:14px;overflow:hidden">${svg}</div>
      <div class="grid">${mm.branches.map((b: any, i: number) => `
        <div class="branch" style="border-left:3px solid ${COLORS[i % COLORS.length]}"><b style="color:${COLORS[i % COLORS.length]}">${esc((b.emoji || "") + " " + (b.label || ""))}</b>
        <ul>${(b.nodes || []).map((n: string) => `<li>${esc(n)}</li>`).join("")}</ul></div>`).join("")}</div>
    </div>` : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><title>Instagram Content Analysis - Oravini</title>
<style>body{font-family:Georgia,serif;color:#1a1a2e;max-width:860px;margin:30px auto;padding:0 20px;line-height:1.65}h1{font-size:26px}h2{font-size:19px;border-bottom:2px solid #e1306c;padding-bottom:4px;margin-top:30px}h3{font-size:14.5px;margin:18px 0 6px}
.tag{font:700 10px Arial;background:#fde8f0;color:#e1306c;border-radius:99px;padding:2px 8px;margin-left:6px}.post{page-break-inside:avoid}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px;margin-top:18px}.branch{background:#f9f9fd;padding:12px 16px;page-break-inside:avoid;font-family:Arial,sans-serif;font-size:12px}li{font-size:12.5px}.mm svg{width:100%;height:auto;display:block}@media print{body{margin:0}}</style></head><body>
<h1>Instagram Content Analysis</h1>
<h2>Overview</h2>${paras(result.overallSummary)}
${result.hookAnalysis ? `<h2>Hook Analysis</h2>${paras(result.hookAnalysis)}` : ""}
${(result.keyTakeaways || []).length ? `<h2>Key Takeaways</h2><ol>${result.keyTakeaways.map((t: string) => `<li>${esc(t)}</li>`).join("")}</ol>` : ""}
${posts ? `<h2>Post by Post</h2>${posts}` : ""}
${result.contentStrategy ? `<h2>Content Strategy</h2>${paras(result.contentStrategy)}` : ""}
${mindmap}
<script>window.onload=function(){setTimeout(function(){window.print()},800)}</script></body></html>`;
}

export function exportIgAnalysisPDF(result: any) {
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.open();
  w.document.write(buildIgAnalysisHtml(result));
  w.document.close();
}
