import { useEffect, useMemo, useRef, useState } from "react";
import { COUNTRIES, guessCountry, joinPhone, splitPhone } from "@/lib/countries";

/** Flag image (emoji flags do not render on Windows). Falls back to the ISO code if the image cannot load. */
function Flag({ iso }: { iso: string }) {
  const [bad, setBad] = useState(false);
  const code = iso.toLowerCase();
  if (bad) return <span aria-hidden style={{ width: 20, fontSize: 10, fontWeight: 600, color: "#667085", textAlign: "center" }}>{iso}</span>;
  return <img aria-hidden alt="" loading="lazy" width={20} height={15} src={`https://flagcdn.com/w40/${code}.png`} srcSet={`https://flagcdn.com/w40/${code}.png 2x`} onError={() => setBad(true)} style={{ width: 20, height: 15, objectFit: "cover", borderRadius: 2, flexShrink: 0 }} />;
}

type Props = { value: string; onChange: (full: string) => void; id?: string; testid?: string; className?: string; style?: React.CSSProperties; autoComplete?: string };

/** Country picker (flag, name, dial code, searchable) + national number. Emits "+<dial><digits>", so existing validation is unchanged. */
export default function PhoneInput({ value, onChange, id, testid = "phone", className, style, autoComplete = "tel-national" }: Props) {
  const parsed = useMemo(() => splitPhone(value), [value]);
  const [iso, setIso] = useState<string>(() => parsed?.iso || guessCountry());
  const [national, setNational] = useState<string>(() => parsed?.national || "");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);

  // A value set from outside (prefill, autofill, saved phone) updates the fields; our own emits are ignored.
  useEffect(() => {
    if (!value) return;
    if (value === joinPhone(iso, national)) return;
    const p = splitPhone(value);
    if (p) { setIso(p.iso); setNational(p.national); }
  }, [value]);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const cur = COUNTRIES.find(c => c[0] === iso) || COUNTRIES[0];
  const list = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^\+/, "");
    if (!s) return COUNTRIES;
    const hits = COUNTRIES.filter(c => c[1].toLowerCase().includes(s) || c[0].toLowerCase() === s || c[2].startsWith(s));
    const rank = (c: [string, string, string]) => (c[1].toLowerCase().startsWith(s) || c[0].toLowerCase() === s ? 0 : c[2].startsWith(s) ? 1 : 2);
    return hits.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map(x => x.c);
  }, [q]);
  const field: React.CSSProperties = { border: "1px solid #d0d9e8", background: "#fff", color: "#101828", borderRadius: 8, fontSize: 14, ...style };

  function pick(code: string) { setIso(code); setOpen(false); setQ(""); onChange(joinPhone(code, national)); }
  function typed(raw: string) {
    // Pasting a full international number (+44 ...) switches the country instead of doubling the code.
    if (raw.trim().startsWith("+")) {
      const p = splitPhone(raw);
      if (p) { setIso(p.iso); setNational(p.national); onChange(joinPhone(p.iso, p.national)); }
      else { setNational(raw); onChange(""); } // still typing the code, e.g. "+9"
      return;
    }
    const digits = raw.replace(/[^\d\s()-]/g, "");
    setNational(digits); onChange(joinPhone(iso, digits));
  }

  return (
    <div ref={box} className={className} style={{ position: "relative", display: "flex", gap: 8 }} data-testid={testid + "-wrap"}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={`Country code, ${cur[1]} +${cur[2]}`} data-testid={testid + "-country"}
        style={{ ...field, padding: "0 10px", height: 46, whiteSpace: "nowrap", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
        <Flag iso={cur[0]} /><span>+{cur[2]}</span><span aria-hidden style={{ color: "#667085", fontSize: 10 }}>▾</span>
      </button>
      <input id={id} data-testid={testid} type="tel" inputMode="tel" autoComplete={autoComplete} placeholder="Phone number" value={national} onChange={e => typed(e.target.value)}
        style={{ ...field, flex: 1, minWidth: 0, padding: "0 12px", height: 46 }} />
      {open && (
        <div style={{ position: "absolute", top: 52, left: 0, zIndex: 50, width: 300, maxWidth: "90vw", background: "#fff", border: "1px solid #d0d9e8", borderRadius: 10, boxShadow: "0 12px 32px rgba(16,24,40,.14)" }} data-testid={testid + "-menu"}>
          <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search country or code" aria-label="Search country" data-testid={testid + "-search"}
            style={{ width: "100%", padding: "10px 12px", border: 0, borderBottom: "1px solid #e3e9f3", borderRadius: "10px 10px 0 0", outline: "none", fontSize: 14, color: "#101828", background: "#fff" }} />
          <ul role="listbox" style={{ maxHeight: 240, overflowY: "auto", margin: 0, padding: 4, listStyle: "none" }}>
            {list.length === 0 && <li style={{ padding: 10, fontSize: 13, color: "#667085" }}>No match</li>}
            {list.map(c => (
              <li key={c[0]} role="option" aria-selected={c[0] === iso} data-testid={`${testid}-opt-${c[0]}`} onMouseDown={e => { e.preventDefault(); pick(c[0]); }}
                style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 10px", fontSize: 14, cursor: "pointer", borderRadius: 6, color: "#101828", background: c[0] === iso ? "#eff5fd" : "transparent" }}>
                <Flag iso={c[0]} /><span style={{ flex: 1 }}>{c[1]}</span><span style={{ color: "#667085" }}>+{c[2]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
