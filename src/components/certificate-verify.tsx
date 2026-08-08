import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, XCircle, ShieldCheck, Loader2, AlertTriangle } from "lucide-react";

export type CertResult = {
  full_name: string | null;
  title: string | null;
  total_hours: number | null;
  academic_year: string | null;
  issued_at: string | null;
};

/** Verification codes are hex tokens; treat input as untrusted and validate strictly. */
const CODE_RE = /^[A-Za-z0-9-]{6,64}$/;
export const normalizeCode = (v: string) => v.trim().toLowerCase();

type Status = "idle" | "loading" | "valid" | "invalid" | "error";

export function CertificateVerify({ initialCode }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode ?? "");
  const [status, setStatus] = useState<Status>("idle");
  const [validation, setValidation] = useState<string | null>(null);
  const [result, setResult] = useState<CertResult | null>(null);
  const [checked, setChecked] = useState<string>("");

  const run = async (raw: string) => {
    const value = normalizeCode(raw);
    if (!value) {
      setValidation("Please enter a certificate verification code.");
      setStatus("idle");
      return;
    }
    if (!CODE_RE.test(value)) {
      setValidation("That code doesn't look valid. Codes are 6–64 letters, numbers or dashes.");
      setStatus("idle");
      return;
    }
    setValidation(null);
    setStatus("loading");
    setChecked(value);
    try {
      const { data, error } = await supabase.rpc("verify_certificate", { _code: value });
      if (error) throw error;
      const row = Array.isArray(data) && data.length ? (data[0] as CertResult) : null;
      if (row) {
        setResult(row);
        setStatus("valid");
      } else {
        setResult(null);
        setStatus("invalid");
      }
    } catch {
      setResult(null);
      setStatus("error");
    }
  };

  useEffect(() => {
    if (initialCode) void run(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/10 via-background to-accent/20 px-4 py-10">
      <div className="mx-auto w-full max-w-lg space-y-4">
        <Card className="shadow-xl">
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <CardTitle className="text-2xl">Certificate Verification</CardTitle>
            <CardDescription>
              Enter the verification code printed on an NSS certificate to confirm it was genuinely issued by our unit.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void run(code);
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="cert-code">Certificate verification code</Label>
                <Input
                  id="cert-code"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={64}
                  placeholder="e.g. 6b7fb37f3242ed3d"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    setValidation(null);
                  }}
                  className="font-mono"
                  aria-invalid={!!validation}
                />
                {validation && <p className="text-xs text-destructive">{validation}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={status === "loading"}>
                {status === "loading" ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verifying…
                  </>
                ) : (
                  "Verify certificate"
                )}
              </Button>
            </form>

            {status === "valid" && result && (
              <div className="rounded-lg border border-green-600/30 bg-green-600/5 p-4 text-center space-y-3">
                <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" />
                <div className="space-y-1">
                  <p className="text-lg font-semibold">Authentic certificate</p>
                  <Badge variant="secondary">Verified</Badge>
                </div>
                <dl className="grid gap-1 text-left text-sm sm:grid-cols-2">
                  <div><dt className="text-muted-foreground">Recipient</dt><dd className="font-medium">{result.full_name ?? "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Certificate</dt><dd className="font-medium">{result.title ?? "—"}</dd></div>
                  <div><dt className="text-muted-foreground">NSS hours</dt><dd className="font-medium">{result.total_hours ?? 0}</dd></div>
                  <div><dt className="text-muted-foreground">Academic year</dt><dd className="font-medium">{result.academic_year || "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Issued on</dt><dd className="font-medium">{result.issued_at ? new Date(result.issued_at).toLocaleDateString() : "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Code</dt><dd className="font-mono text-xs break-all">{checked}</dd></div>
                </dl>
              </div>
            )}

            {status === "invalid" && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-center space-y-2">
                <XCircle className="mx-auto h-12 w-12 text-destructive" />
                <p className="font-medium">Certificate not found</p>
                <p className="text-sm text-muted-foreground">Please check the verification code and try again.</p>
              </div>
            )}

            {status === "error" && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-center space-y-2">
                <AlertTriangle className="mx-auto h-12 w-12 text-amber-500" />
                <p className="font-medium">We couldn't complete the check</p>
                <p className="text-sm text-muted-foreground">Something went wrong on our side. Please try again in a moment.</p>
              </div>
            )}

            <p className="text-center text-xs text-muted-foreground">
              <Link to="/auth" search={{ next: undefined }} className="text-primary underline">← Back to portal</Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}