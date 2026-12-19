import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveOwnerContact } from "@/hooks/useOwnerContact";
import { cn } from "@/lib/utils";
import { AlertCircle, Loader2, MailX } from "lucide-react";
import { type FormEvent, useState } from "react";

const FIELD_CLASS =
  "h-11 rounded-xl glass-rim border-input bg-card/60 px-4 text-sm";

/**
 * Phone form that saves the caller's own phone number. The email is read from
 * the signed-in user's Internet Identity and shown read-only.
 */
export function ContactForm({
  initialPhone,
  signInEmail,
  hasSignInEmail,
}: {
  initialPhone: string;
  signInEmail: string;
  hasSignInEmail: boolean;
}) {
  const [phone, setPhone] = useState(initialPhone);
  const save = useSaveOwnerContact();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(phone.trim());
  };

  return (
    <form
      data-ocid="contact.form"
      onSubmit={onSubmit}
      className="space-y-4"
      noValidate
    >
      <div className="space-y-2">
        <Label
          htmlFor="owner-phone"
          className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
        >
          Phone number
        </Label>
        <Input
          id="owner-phone"
          data-ocid="contact.phone_input"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="+977 98•• ••• •••"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          className={FIELD_CLASS}
        />
      </div>

      <div className="space-y-2">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Email from your sign-in
        </span>
        {hasSignInEmail && signInEmail ? (
          <div
            data-ocid="contact.signin_email"
            className="flex h-11 items-center rounded-xl border border-input bg-muted/40 px-4 text-sm text-foreground"
          >
            <span className="min-w-0 truncate">{signInEmail}</span>
          </div>
        ) : (
          <div
            data-ocid="contact.no_signin_email"
            className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning-foreground"
          >
            <MailX className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              No email is linked to your sign-in. You can still save your phone
              number.
            </span>
          </div>
        )}
      </div>

      {save.isError && (
        <p
          data-ocid="contact.save_error"
          role="alert"
          className="flex items-center gap-2 text-sm text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          {save.error.message}
        </p>
      )}

      <Button
        type="submit"
        data-ocid="contact.save_button"
        disabled={save.isPending}
        className={cn(
          "h-11 w-full rounded-full bg-primary-gradient text-primary-foreground shadow-subtle hover:shadow-lift press sm:w-auto sm:px-6",
        )}
      >
        {save.isPending && (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        )}
        Save details
      </Button>
    </form>
  );
}
