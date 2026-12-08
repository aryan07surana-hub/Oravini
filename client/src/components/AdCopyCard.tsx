import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, ApiError } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Check, Copy, Sparkles } from "lucide-react";

interface AdCopyResult {
  primaryTexts: string[];
  headlines: string[];
  descriptions: string[];
  cta: string;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable: leave the text selectable */
    }
  }
  return (
    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1 shrink-0" onClick={copy} aria-label={`Copy ${label}`} data-testid={`copy-${label}`}>
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

function FieldGroup({ title, limit, items, keyPrefix }: { title: string; limit?: number; items: string[]; keyPrefix: string }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-foreground">{title}{limit ? <span className="ml-2 font-normal text-muted-foreground">up to {limit} characters</span> : null}</p>
      {items.map((t, i) => (
        <div key={i} className="flex items-start justify-between gap-3 rounded-lg border border-card-border p-3">
          <div className="min-w-0">
            <p className="text-sm text-foreground/90 break-words">{t}</p>
            <p className="text-[10px] text-muted-foreground mt-1">{t.length}{limit ? ` / ${limit}` : ""}</p>
          </div>
          <CopyButton text={t} label={`${keyPrefix}-${i + 1}`} />
        </div>
      ))}
    </div>
  );
}

/** AI Ad Copy: generates primary texts, headlines, descriptions and a CTA. No price or credit UI (charge is disabled server-side). */
export default function AdCopyCard() {
  const [product, setProduct] = useState("");
  const [audience, setAudience] = useState("");
  const [goal, setGoal] = useState("");
  const [error, setError] = useState<string | null>(null);

  const generate = useMutation<AdCopyResult>({
    mutationFn: () => apiRequest("POST", "/api/ads/generate-copy", { product, audience, goal }),
    onMutate: () => setError(null),
    onError: (e: any) =>
      setError(
        e instanceof ApiError && e.status === 429
          ? "You've reached today's ad copy limit. It resets at midnight UTC, so please try again tomorrow."
          : e?.message || "Could not generate ad copy."
      ),
  });

  const ready = product.trim() && audience.trim() && goal.trim();
  const result = generate.data;

  return (
    <Card className="border-card-border">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2"><Sparkles className="w-4 h-4 text-violet-400" />AI Ad Copy</CardTitle>
        <p className="text-xs text-muted-foreground">Draft primary texts, headlines, descriptions and a call to action. Review and edit before you use them.</p>
      </CardHeader>
      <CardContent className="space-y-5">
        <form
          className="grid gap-3 md:grid-cols-3"
          onSubmit={(e) => { e.preventDefault(); if (ready && !generate.isPending) generate.mutate(); }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="adcopy-product" className="text-xs">Product</Label>
            <Input id="adcopy-product" value={product} maxLength={300} onChange={(e) => setProduct(e.target.value)} placeholder="What you are advertising" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adcopy-audience" className="text-xs">Audience</Label>
            <Input id="adcopy-audience" value={audience} maxLength={300} onChange={(e) => setAudience(e.target.value)} placeholder="Who it is for" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adcopy-goal" className="text-xs">Goal</Label>
            <Input id="adcopy-goal" value={goal} maxLength={300} onChange={(e) => setGoal(e.target.value)} placeholder="What the ad should achieve" />
          </div>
          <div className="md:col-span-3 flex items-center gap-3">
            <Button type="submit" size="sm" disabled={!ready || generate.isPending} className="gap-1.5" data-testid="adcopy-generate">
              <Sparkles className="w-3.5 h-3.5" />{generate.isPending ? "Generating..." : "Generate ad copy"}
            </Button>
            {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
          </div>
        </form>

        {result && (
          <div className="space-y-5" data-testid="adcopy-results">
            <FieldGroup title="Primary text" limit={125} items={result.primaryTexts} keyPrefix="primary" />
            <FieldGroup title="Headlines" limit={40} items={result.headlines} keyPrefix="headline" />
            <FieldGroup title="Descriptions" limit={30} items={result.descriptions} keyPrefix="description" />
            <FieldGroup title="Call to action" items={[result.cta]} keyPrefix="cta" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
