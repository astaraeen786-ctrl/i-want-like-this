import type { OwnerContactView } from "@/backend";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useRequestEmailVerification,
  useVerifyOwnerEmail,
} from "@/hooks/useOwnerContact";
import { cn } from "@/lib/utils";
import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";
import { type FormEvent, useState } from "react";

/** Send-a-code + enter-code flow that marks the sign-in email verified. */
export function VerifyEmailPanel({ contact }: { contact: OwnerContactView }) {
  const [code, setCode] = useState("");
  const request = useRequestEmailVerification();
  const verify = useVerifyOwnerEmail();

  const hasEmail = contact.hasSignInEmail && contact.email.trim().length > 0;
  const verified = contact.emailVerified;
  // The pending code lives only in this panel's local state, so a successful
  // verify or a fresh "Send code" clears it instead of leaving a stale line.
  const sentCode = request.data?.code;
  const sentEmail = request.data?.contact.email ?? contact.email;

  const onSendCode = () => {
    setCode("");
    request.mutate();
  };

  const onVerify = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return;
    verify.mutate(trimmed, {
      onSuccess: () => {
        setCode("");
        request.reset();
      },
    });
  };

  return (
    <div
      data-ocid="contact.verify_panel"
      className="glass-rim space-y-4 rounded-2xl border border-border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-foreground">
            Email verification
          </p>
          <p className="text-xs text-muted-foreground">
            {hasEmail
              ? "We’ll send a code to your sign-in email."
              : "No email is linked to your sign-in to verify."}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          data-ocid="contact.send_code_button"
          disabled={!hasEmail || request.isPending}
          onClick={onSendCode}
          className="rounded-full border bg-card text-foreground hover:bg-muted"
        >
          {request.isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="size-4" aria-hidden="true" />
          )}
          Send code
        </Button>
      </div>

      {sentCode && !verified && (
        <div
          data-ocid="contact.code_sent"
          className="space-y-1 rounded-xl border border-border bg-card/60 px-3 py-2"
        >
          <p className="text-xs text-muted-foreground">
            Code sent to{" "}
            <span className="font-medium text-foreground">{sentEmail}</span>.
          </p>
          <p
            data-ocid="contact.code_display"
            className="text-sm text-foreground"
          >
            Your verification code is{" "}
            <span className="amount font-semibold tracking-widest">
              {sentCode}
            </span>
          </p>
        </div>
      )}

      {request.isError && (
        <p
          data-ocid="contact.send_error"
          role="alert"
          className="flex items-center gap-2 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          {request.error.message}
        </p>
      )}

      {verified ? (
        <p
          data-ocid="contact.verified_success"
          className="flex items-center gap-2 text-sm text-success"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          Email verified
        </p>
      ) : (
        <form onSubmit={onVerify} className="space-y-3" noValidate>
          <div className="space-y-2">
            <Label
              htmlFor="owner-code"
              className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
            >
              Verification code
            </Label>
            <Input
              id="owner-code"
              data-ocid="contact.code_input"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className={cn(
                "amount h-11 rounded-xl glass-rim border-input bg-card/60 px-4 text-sm tracking-widest",
              )}
            />
          </div>

          {verify.isError && (
            <p
              data-ocid="contact.verify_error"
              role="alert"
              className="flex items-center gap-2 text-sm text-destructive"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              {verify.error.message}
            </p>
          )}

          <Button
            type="submit"
            data-ocid="contact.verify_button"
            disabled={verify.isPending || code.trim().length === 0}
            className="h-11 w-full rounded-full bg-primary-gradient text-primary-foreground shadow-subtle hover:shadow-lift press sm:w-auto sm:px-6"
          >
            {verify.isPending && (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            )}
            Verify email
          </Button>
        </form>
      )}
    </div>
  );
}
