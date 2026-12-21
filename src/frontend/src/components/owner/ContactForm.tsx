import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSaveOwnerContact } from "@/hooks/useOwnerContact";
import { cn } from "@/lib/utils";
import { AlertCircle, Loader2 } from "lucide-react";
import { type FormEvent, useState } from "react";

const FIELD_CLASS =
  "h-11 rounded-xl glass-rim border-input bg-card/60 px-4 text-sm";

/**
 * Contact details are entered and saved only in the encrypted local vault.
 */
export function ContactForm({
  initialPhone,
  initialEmail,
}: {
  initialPhone: string;
  initialEmail: string;
}) {
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState(initialEmail);
  const save = useSaveOwnerContact();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate({ phone, email });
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
        <Label
          htmlFor="owner-email"
          className="text-xs font-medium uppercase tracking-wider text-muted-foreground"
        >
          Email address
        </Label>
        <Input
          id="owner-email"
          data-ocid="contact.email_input"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={FIELD_CLASS}
        />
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
