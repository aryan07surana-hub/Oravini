import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, Send, ShieldAlert } from "lucide-react";

export type SmtpStatus = {
  configured: boolean; verified: boolean; provider?: string; host?: string; port?: number; secure?: boolean;
  username?: string; hasPassword?: boolean; fromName?: string | null; fromEmail?: string | null; replyTo?: string | null;
  dailySendLimit?: number; warmingEnabled?: boolean;
};

// Presets only fill host/port/secure; the user can change them. "ses" needs a regional host so it has none.
const PRESETS: Record<string, { host: string; port: number; secure: boolean; hint?: string }> = {
  gmail: { host: "smtp.gmail.com", port: 587, secure: false, hint: "Use a Google app password, not your normal password." },
  outlook: { host: "smtp.office365.com", port: 587, secure: false },
  sendgrid: { host: "smtp.sendgrid.net", port: 587, secure: false, hint: "Username is the word apikey; the password is your API key." },
  mailgun: { host: "smtp.mailgun.org", port: 587, secure: false },
  ses: { host: "", port: 587, secure: false, hint: "Use your region's endpoint, e.g. email-smtp.us-east-1.amazonaws.com." },
  smtp2go: { host: "mail.smtp2go.com", port: 2525, secure: false },
  custom: { host: "", port: 587, secure: false },
};
const PROVIDER_LABEL: Record<string, string> = { gmail: "Gmail", outlook: "Outlook / Microsoft 365", sendgrid: "SendGrid", mailgun: "Mailgun", ses: "Amazon SES", smtp2go: "SMTP2GO", custom: "Other (custom SMTP)" };

export const DELIVERABILITY_NOTE =
  "Emails are sent through your own SMTP account. Deliverability depends on your own SMTP provider and sending-domain reputation (SPF, DKIM, DMARC, list quality). Oravini does not promise inbox placement.";

export function SmtpForm({ status, onDone }: { status?: SmtpStatus; onDone?: () => void }) {
  const { toast } = useToast();
  const [f, setF] = useState({
    provider: "gmail", host: "smtp.gmail.com", port: 587, secure: false, username: "", password: "",
    fromName: "", fromEmail: "", replyTo: "", dailySendLimit: 500, warmingEnabled: false,
  });
  const [testTo, setTestTo] = useState("");
  useEffect(() => {
    if (status?.configured) setF({
      provider: status.provider || "custom", host: status.host || "", port: status.port || 587, secure: !!status.secure, username: status.username || "",
      password: "", fromName: status.fromName || "", fromEmail: status.fromEmail || "", replyTo: status.replyTo || "",
      dailySendLimit: status.dailySendLimit || 500, warmingEnabled: !!status.warmingEnabled,
    });
  }, [status?.configured, status?.host, status?.username]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/email-sequences/smtp"] });
  const save = useMutation({
    mutationFn: () => apiRequest("PUT", "/api/email-sequences/smtp", { ...f, password: f.password || undefined, port: Number(f.port), dailySendLimit: Number(f.dailySendLimit) }),
    onSuccess: () => { refresh(); toast({ title: "SMTP settings saved", description: "Send a test email to verify them." }); },
    onError: (e: any) => toast({ title: "Couldn't save", description: e.message, variant: "destructive" }),
  });
  const test = useMutation({
    mutationFn: () => apiRequest("POST", "/api/email-sequences/smtp/test", { to: testTo }),
    onSuccess: () => { refresh(); toast({ title: "Test email sent", description: "SMTP verified. You can now activate sequences." }); onDone?.(); },
    onError: (e: any) => { refresh(); toast({ title: "Test send failed", description: e.message, variant: "destructive" }); },
  });
  const set = (k: string, v: any) => setF((s) => ({ ...s, [k]: v }));
  const preset = PRESETS[f.provider];
  const canTest = !!status?.configured && !!testTo.trim();

  return (
    <div className="space-y-5" data-testid="smtp-form">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label className="text-xs text-muted-foreground">Provider</Label>
          <Select value={f.provider} onValueChange={(v) => { const p = PRESETS[v]; setF((s) => ({ ...s, provider: v, host: p.host, port: p.port, secure: p.secure })); }}>
            <SelectTrigger className="mt-1" data-testid="smtp-provider"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.keys(PRESETS).map((k) => <SelectItem key={k} value={k}>{PROVIDER_LABEL[k]}</SelectItem>)}</SelectContent>
          </Select>
          {preset?.hint && <p className="text-[11px] text-muted-foreground mt-1">{preset.hint}</p>}
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">SMTP host</Label>
          <Input className="mt-1" value={f.host} onChange={(e) => set("host", e.target.value)} placeholder="smtp.yourprovider.com" data-testid="smtp-host" />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Port</Label>
          <Input className="mt-1" type="number" value={f.port} onChange={(e) => set("port", e.target.value)} data-testid="smtp-port" />
        </div>
        <div className="flex items-end gap-3 pb-2">
          <Switch checked={f.secure} onCheckedChange={(v) => set("secure", v)} id="smtp-secure" />
          <Label htmlFor="smtp-secure" className="text-sm">Use SSL/TLS from the start (usually port 465)</Label>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Username</Label>
          <Input className="mt-1" value={f.username} onChange={(e) => set("username", e.target.value)} autoComplete="off" data-testid="smtp-username" />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Password / API key</Label>
          <Input className="mt-1" type="password" value={f.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password"
            placeholder={status?.hasPassword ? "Saved. Leave blank to keep it" : ""} data-testid="smtp-password" />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">From name</Label>
          <Input className="mt-1" value={f.fromName} onChange={(e) => set("fromName", e.target.value)} data-testid="smtp-from-name" />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">From email</Label>
          <Input className="mt-1" type="email" value={f.fromEmail} onChange={(e) => set("fromEmail", e.target.value)} placeholder="Must be allowed by your SMTP provider" data-testid="smtp-from-email" />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Reply-to (optional)</Label>
          <Input className="mt-1" type="email" value={f.replyTo} onChange={(e) => set("replyTo", e.target.value)} />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">Daily send limit</Label>
          <Input className="mt-1" type="number" value={f.dailySendLimit} onChange={(e) => set("dailySendLimit", e.target.value)} />
        </div>
        <div className="sm:col-span-2 flex items-start gap-3">
          <Switch checked={f.warmingEnabled} onCheckedChange={(v) => set("warmingEnabled", v)} id="smtp-warm" />
          <Label htmlFor="smtp-warm" className="text-sm leading-snug">Warm-up: start at 20 emails a day and add 20 each day until your daily limit.</Label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => save.mutate()} disabled={save.isPending || !f.host.trim() || !f.username.trim() || (!status?.configured && !f.password)} data-testid="smtp-save">
          {save.isPending ? "Saving..." : "Save SMTP settings"}
        </Button>
        {status?.configured && (
          <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${status.verified ? "text-emerald-500" : "text-amber-500"}`} data-testid="smtp-verified-state">
            {status.verified ? <><CheckCircle2 className="w-4 h-4" /> Verified</> : <><ShieldAlert className="w-4 h-4" /> Not verified yet</>}
          </span>
        )}
      </div>

      <div className="rounded-xl border border-border p-4 space-y-3">
        <p className="text-sm font-medium">Send a test email</p>
        <p className="text-xs text-muted-foreground">
          {status?.configured ? "Sends one real message through your SMTP to the address below. Sequences can only be activated after a test succeeds." : "Save your settings first, then send a test."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-xs" type="email" placeholder="you@yourdomain.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} disabled={!status?.configured} data-testid="smtp-test-to" />
          <Button variant="outline" className="gap-2" onClick={() => test.mutate()} disabled={!canTest || test.isPending} data-testid="smtp-test-send">
            <Send className="w-4 h-4" /> {test.isPending ? "Sending..." : "Send test"}
          </Button>
        </div>
      </div>
    </div>
  );
}
